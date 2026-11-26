import { describe, expect, it } from 'vitest';
import { newCompany } from './defaults';
import { impliedGrowth, labResult, type LabInputs } from './compound';
import { applyStatements, buildCashWaterfall, buildEbitdaBridge, buildIncomeFlow, cashMetrics, historicalDrivers, seedFromHistory } from './statements';
import type { IncomeData, Statements } from './types';

const inc = (over: Partial<IncomeData> = {}): IncomeData => ({
  revenue: 2507.4, costOfRevenue: 1349.7, opex: [], interest: 247.75, taxes: 105.62, netIncome: 477.49, profit: null,
  da: 225.8, equityMethodIncome: null, segments: [], ...over,
});

const balanced = (i: IncomeData) => {
  const f = buildIncomeFlow(i)!;
  for (const n of f.nodes) {
    const inflow = f.links.filter((l) => l.target === n.id).reduce((s, l) => s + l.value, 0);
    const outflow = f.links.filter((l) => l.source === n.id).reduce((s, l) => s + l.value, 0);
    if (inflow > 0 && outflow > 0) expect(inflow).toBeCloseTo(outflow, 1);
  }
  return f;
};

describe('זרימת דוח רווח והפסד', () => {
  it('מתאזן לרווח הנקי המדווח ומנקז את היתרה ל"אחר, נטו"', () => {
    const f = balanced(inc());
    const toNI = f.links.filter((l) => l.target === 'ni').reduce((s, l) => s + l.value, 0);
    expect(toNI).toBeCloseTo(477.49, 2);
    expect(f.nodes.some((n) => n.label === 'הוצאות אחרות, נטו')).toBe(true);
  });

  it('מתאזן גם בהפסד, בהטבת מס, בלי עלות מכר ועם מגזרים', () => {
    balanced(inc({ netIncome: -120, taxes: -30 }));
    balanced(inc({ costOfRevenue: null }));
    balanced(inc({ netIncome: 1500 })); // הכנסות אחרות גדולות
    const f = balanced(inc({ segments: [{ label: 'A', value: 1936.2 }, { label: 'B', value: 571.2 }] }));
    expect(f.nodes.filter((n) => n.id.startsWith('seg'))).toHaveLength(2);
    expect(buildIncomeFlow(inc({ costOfRevenue: 3000 }))).toBeNull();
  });
});

describe('הזנת דוחות מאומתים להערכה', () => {
  it('ממלא בסיס ומפת ערך בלי לדרוס מפה קיימת', () => {
    const st: Statements = {
      source: { cik: 1, entityName: 'X', fiscalYearEnd: '2025-12-31', fy: 2025, form: '10-K', filed: '2026-02-01', accession: 'a' },
      income: inc(),
      balance: {
        totalAssets: 4000,
        assets: [{ key: 'cash', label: 'c', value: 300 }, { key: 'equityMethod', label: 'e', value: 314 }],
        claims: [{ tier: 'debt', label: 'd', value: 3449 }, { tier: 'equity', label: 'q', value: 334 }],
      },
      dilution: { basic: 102.6, diluted: 103.8, outstanding: 102.6, instruments: [] },
    };
    const c = applyStatements(newCompany('X', '', 'dcf'), st);
    expect(c.base.ebitda).toBeCloseTo(477.49 + 105.62 + 247.75 + 225.8, 6);
    expect(c.market.dilutedShares).toBe(103.8);
    expect(c.valueMap.map((i) => i.category).sort()).toEqual(['equityMethod', 'liability', 'nonOperating']);
    const again = applyStatements({ ...c, valueMap: c.valueMap.slice(0, 1) }, st);
    expect(again.valueMap).toHaveLength(1);
  });
});

describe('תזרים', () => {
  // נתוני Playtika לתשעה חודשים 2026 מהודעת התוצאות: תזרים חופשי 177.5
  const cf = {
    label: '9M', end: '2026-09-30', months: 9, cfo: 224.4, capex: 46.9, acquisitions: 0, dividends: 37.7, buybacks: 0,
    debtIssued: 0, debtRepaid: 14.3, sbc: 32.7, netChange: -110.6, netIncome: 30.9, revenue: 2149.6,
  };

  it('המפל נסגר על השינוי המדווח במזומן', () => {
    const steps = buildCashWaterfall(cf);
    expect(steps.find((s) => s.label === 'תזרים חופשי')!.value).toBeCloseTo(177.5, 6);
    const deltasAfterFcf = steps.slice(steps.findIndex((s) => s.label === 'תזרים חופשי') + 1).filter((s) => s.kind === 'delta');
    expect(177.5 + deltasAfterFcf.reduce((a, s) => a + s.value, 0)).toBeCloseTo(-110.6, 6);
    expect(steps.some((s) => s.label === 'רכישה עצמית')).toBe(false); // שורות אפס מושמטות
    expect(steps.at(-1)).toMatchObject({ label: 'שינוי במזומן', value: -110.6, kind: 'total' });
  });

  it('מדדי תזרים', () => {
    const m = cashMetrics(cf, 1045);
    expect(m.fcf).toBeCloseTo(177.5, 6);
    expect(m.annualized).toBeCloseTo(236.67, 2);
    expect(m.fcfYield).toBeCloseTo(236.67 / 1045, 4);
    expect(m.fcfAfterSbc).toBeCloseTo(144.8, 6);
    expect(m.conversion).toBeCloseTo(177.5 / 30.9, 6);
    expect(cashMetrics({ ...cf, netIncome: -5 }, 0).conversion).toBeNull();
  });
});

describe('EBITDA ומעבדת הריבית דריבית', () => {
  it('הגשר מסתיים ב‑EBITDA, דרך הרווח התפעולי כשהוא מדווח', () => {
    const viaOp = buildEbitdaBridge(inc({ operatingIncome: 900, da: 225.8 }))!;
    expect(viaOp.at(-1)).toMatchObject({ label: 'EBITDA', value: 1125.8 });
    const deltas = viaOp.slice(1, viaOp.findIndex((x) => x.label === 'רווח תפעולי')).reduce((a, x) => a + x.value, 0);
    expect(477.49 + deltas).toBeCloseTo(900, 6);
    const bottomUp = buildEbitdaBridge(inc())!;
    expect(bottomUp.at(-1)!.value).toBeCloseTo(477.49 + 105.62 + 247.75 + 225.8, 6);
    expect(buildEbitdaBridge(inc({ da: null }))).toBeNull();
  });

  const lab = (over: Partial<LabInputs> = {}): LabInputs => ({
    revenue0: 1000, grossMargin0: 0.5, opMargin0: 0.2, daPct: 0, interest: 0, taxRate: 0, years: 2, growth: 0.1,
    grossMarginEnd: 0.5, opMarginEnd: 0.2, requiredReturn: 0.1, exitMultiple: 10, metric: 'ebit', ...over,
  });

  it('מכפיל מוצדק ותשואה מול חישוב ידני', () => {
    // רווח תפעולי 200 → 242; שווי יציאה 2,420; מהוון ב‑10% לשנתיים: 2,000 → מכפיל מוצדק 10
    const r = labResult(lab(), 2000);
    expect(r.exitValue).toBeCloseTo(2420, 6);
    expect(r.presentValue).toBeCloseTo(2000, 6);
    expect(r.justifiedMultiple).toBeCloseTo(10, 6);
    expect(r.expectedReturn).toBeCloseTo(0.1, 9);
    expect(impliedGrowth(lab({ growth: 0 }), 2000)).toBeCloseTo(0.1, 6);
  });

  it('פירוק התשואה: צמיחה × מרווח × מכפיל שווה לתשואה הכוללת', () => {
    const r = labResult(lab({ opMarginEnd: 0.3, exitMultiple: 12, years: 7 }), 2600);
    expect(r.marginFactor).toBeCloseTo(1.5, 9);
    const combined = (1 + r.parts.growth) * (1 + r.parts.margin!) * (1 + r.parts.multiple!) - 1;
    expect(combined).toBeCloseTo(r.expectedReturn!, 9);
  });

  it('רווח שלילי היום: אין מכפיל, אבל יש שווי', () => {
    const r = labResult(lab({ metric: 'pe', interest: 300 }), 500);
    expect(r.todayMultiple).toBeNull();
    expect(r.justifiedMultiple).toBeNull();
    expect(Number.isFinite(r.presentValue)).toBe(true);
  });
});

describe('הנחות מבוססות דוחות', () => {
  const st = (): Statements => ({
    source: { cik: 1, entityName: 'X', fiscalYearEnd: '2025-12-31', fy: 2025, form: '10-K', filed: '2026-02-01', accession: 'a' },
    income: inc({ revenue: 1210, netIncome: 150, profit: 150, taxes: 50, da: 60.5 }),
    balance: { totalAssets: 1, assets: [], claims: [] },
    dilution: { basic: 100, diluted: 100, outstanding: 100, instruments: [] },
    cashflow: { label: 'FY2025', end: '2025-12-31', months: 12, cfo: 200, capex: 48.4, acquisitions: 0, dividends: 0, buybacks: 0, debtIssued: 0, debtRepaid: 0, sbc: null, netChange: null, netIncome: 150, revenue: 1210 },
    history: [
      { period: 'FY2023', end: '2023-12-31', revenue: 1000, netIncome: 100, cfo: 150, fcf: 100, ebitda: 200 },
      { period: 'FY2024', end: '2024-12-31', revenue: 1100, netIncome: 120, cfo: 170, fcf: 120, ebitda: 242 },
      { period: 'FY2025', end: '2025-12-31', revenue: 1210, netIncome: 150, cfo: 200, fcf: 150, ebitda: 290.4 },
    ],
  });

  it('מחשב צמיחה, מרווח, השקעות, פחת ומס מהדוחות', () => {
    const h = historicalDrivers(st());
    expect(h.revenueGrowth).toBeCloseTo(0.1, 6);
    expect(h.ebitdaGrowth).toBeCloseTo(0.205, 3);
    expect(h.targetEbitdaMargin).toBeCloseTo((0.2 + 0.22 + 0.24) / 3, 3);
    expect(h.capexPct).toBeCloseTo(0.04, 6);
    expect(h.daPct).toBeCloseTo(0.05, 6);
    expect(h.taxRate).toBeCloseTo(0.25, 6);
    expect(h.multiple).toBeUndefined(); // למכפיל אין בסיס בדוחות
  });

  it('זורע תרחיש שלא נגעו בו, ולא דורס תרחיש שהמשתמש שינה', () => {
    const fresh = applyStatements(newCompany('X', '', 'dcf'), st());
    const g = fresh.drivers.find((d) => d.key === 'revenueGrowth')!;
    expect(g.historical).toBeCloseTo(0.1, 6);
    expect(g.scenarios.base).toBeCloseTo(0.1, 6);
    expect(g.scenarios.bear).toBeCloseTo(0.07, 6);

    const edited = newCompany('X', '', 'dcf');
    edited.drivers = edited.drivers.map((d) => (d.key === 'revenueGrowth' ? { ...d, scenarios: { ...d.scenarios, base: 0.02 } } : d));
    const kept = applyStatements(edited, st()).drivers.find((d) => d.key === 'revenueGrowth')!;
    expect(kept.scenarios.base).toBe(0.02);
    expect(kept.historical).toBeCloseTo(0.1, 6);
  });

  it('צמיחה חריגה בעבר מרוסנת בזריעה, אבל נשמרת כראיה', () => {
    expect(seedFromHistory('revenueGrowth', 0.67)).toBe(0.15);
    expect(seedFromHistory('ebitdaGrowth', -0.4)).toBe(-0.1);
    expect(seedFromHistory('targetEbitdaMargin', 0.61)).toBe(0.61);
    const hot = st();
    hot.history = [hot.history![0], { ...hot.history![2], revenue: 5000 }];
    const g = applyStatements(newCompany('X', '', 'dcf'), hot).drivers.find((d) => d.key === 'revenueGrowth')!;
    expect(g.historical).toBeGreaterThan(1);
    expect(g.scenarios.base).toBe(0.15);
    // ייבוא חוזר מזהה ערך שנזרע קודם ומעדכן אותו, ולא מתייחס אליו כאל עריכה של המשתמש
    const again = applyStatements({ ...newCompany('X', '', 'dcf'), drivers: applyStatements(newCompany('X', '', 'dcf'), hot).drivers }, st());
    expect(again.drivers.find((d) => d.key === 'revenueGrowth')!.scenarios.base).toBeCloseTo(0.1, 6);
  });
});
