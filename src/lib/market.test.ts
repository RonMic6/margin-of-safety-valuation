import { describe, expect, it } from 'vitest';
import { newCompany } from './defaults';
import { type MarketModel, activeModel, evAt, frontier, impliedGrowthAt, impliedMarginAt, marginLadder, multipleCurve, seedMultiple, solveGrowth } from './market';
import type { CompanyData, Statements } from './types';
import { threeValuations } from './three';
import { valueCompany } from './valuation';

const m: MarketModel = { revenue: 1000, ebitda: 200, daPct: 0.04, capexPct: 0.04, maintenancePct: 0.04, taxRate: 0.21, years: 10, requiredReturn: 0.1, terminalGrowth: 0.025 };

describe('מה השוק מתמחר', () => {
  it('הצמיחה והמרווח המגולמים מחזירים את ההנחות שיצרו את השווי', () => {
    const ev = evAt(m, 0.08, 0.25);
    expect(impliedGrowthAt(m, ev, 0.25)).toBeCloseTo(0.08, 5);
    expect(impliedMarginAt(m, ev, 0.08)).toBeCloseTo(0.25, 5);
  });

  it('מחיר גבוה יותר מגלם צמיחה גבוהה יותר, ותשואה נדרשת גבוהה יותר דורשת צמיחה גבוהה יותר', () => {
    const ev = evAt(m, 0.05, 0.2);
    expect(impliedGrowthAt(m, ev * 1.5, 0.2)!).toBeGreaterThan(0.05);
    expect(impliedGrowthAt({ ...m, requiredReturn: 0.12 }, ev, 0.2)!).toBeGreaterThan(0.05);
  });

  it('קו המחיר יורד: יותר צמיחה מצדיקה את אותו מחיר במרווח נמוך יותר', () => {
    const line = frontier(m, evAt(m, 0.06, 0.22), 0, 0.2, 20);
    expect(line.length).toBeGreaterThan(10);
    for (let i = 1; i < line.length; i++) expect(line[i].margin).toBeLessThan(line[i - 1].margin);
    const mid = line.find((p) => Math.abs(p.growth - 0.06) < 1e-9)!;
    expect(mid.margin).toBeCloseTo(0.22, 5);
  });

  it('חברה מפסידה בשלב בנייה: יש צירוף שמצדיק את המחיר, כי ההשקעות יורדות לרמה של עסק בשל', () => {
    // הפסד תפעולי, והשקעות גדולות מההכנסות
    const build: MarketModel = { ...m, revenue: 700, ebitda: -600, daPct: 0.4, capexPct: 1.3, maintenancePct: 0.15 };
    const g = impliedGrowthAt(build, 9000, 0.4);
    expect(g).not.toBeNull();
    expect(g!).toBeGreaterThan(0.1);
    expect(impliedGrowthAt(build, 9000, -0.1)).toBeNull(); // בלי מעבר לרווחיות אין מה שיצדיק
    expect(marginLadder(-0.12)).toEqual([0.15, 0.25, 0.35, 0.45]);
    expect(marginLadder(0.3)[1]).toBeCloseTo(0.3, 9);
  });

  it('מחיר שאי אפשר להצדיק מחזיר null', () => {
    expect(impliedGrowthAt(m, 1e9, 0.2)).toBeNull();
  });
});

describe('המכפיל כפונקציה של הצמיחה', () => {
  const fn = (g: number, x: number) => evAt(m, g, x);

  it('העקומה עולה וקמורה: כל נקודת צמיחה נוספת שווה יותר מקודמתה', () => {
    const c = multipleCurve(fn, m.ebitda, 0.2, 0, 0.2, 4); // 0%, 5%, 10%, 15%, 20%
    const steps = c.slice(1).map((p, i) => p.multiple - c[i].multiple);
    for (const d of steps) expect(d).toBeGreaterThan(0);
    for (let i = 1; i < steps.length; i++) expect(steps[i]).toBeGreaterThan(steps[i - 1]);
  });

  it('המכפיל של השוק חוצה את העקומה בצמיחה שהשוק מגלם', () => {
    const c = multipleCurve(fn, m.ebitda, 0.2, 0, 0.2, 4);
    const marketEv = c[2].multiple * m.ebitda; // המכפיל שמתאים ל‑10% צמיחה
    expect(solveGrowth(fn, marketEv, 0.2)).toBeCloseTo(0.1, 5);
  });

  const st = (): Statements => ({
    source: { cik: 1, entityName: 'X', fiscalYearEnd: '2025-12-31', fy: 2025, form: '10-K', filed: '2026-02-01', accession: 'a' },
    income: { revenue: 1210, costOfRevenue: 600, opex: [], interest: 20, taxes: 50, netIncome: 150, profit: 150, da: 60, ebitda: 290, equityMethodIncome: null, segments: [] },
    balance: { totalAssets: 1, assets: [], claims: [] },
    dilution: { basic: 100, diluted: 100, outstanding: 100, instruments: [] },
    cashflow: { label: 'FY2025', end: '2025-12-31', months: 12, cfo: 220, capex: 48, acquisitions: 0, dividends: 0, buybacks: 0, debtIssued: 0, debtRepaid: 0, sbc: null, netChange: null, netIncome: 150, revenue: 1210 },
    history: [
      { period: 'FY2023', end: '2023-12-31', revenue: 1000, netIncome: 100, cfo: 150, fcf: 100, ebitda: 230 },
      { period: 'FY2025', end: '2025-12-31', revenue: 1210, netIncome: 150, cfo: 220, fcf: 172, ebitda: 290 },
    ],
  });
  const company = (engine: CompanyData['engine']): CompanyData => {
    const c = newCompany('X', 'X', engine);
    c.statements = st();
    c.base = { revenue: 1210, ebitda: 290, period: 'FY2025' };
    c.market = { price: 20, dilutedShares: 100, asOf: '' };
    return c;
  };

  it('בחברת DCF, הערך והשוק נמדדים על אותה משוואה בדיוק', () => {
    const c = company('dcf');
    const am = activeModel(c, 10, 0.1, 0.025)!;
    expect(am.own).toBe(true);
    expect(am.fn(am.myGrowth!, am.myMargin!)).toBeCloseTo(valueCompany(c).ev, 6);
    // מחיר ששווה בדיוק לערך מגלם בדיוק את הצמיחה שהנחתי
    expect(solveGrowth(am.fn, valueCompany(c).ev, am.myMargin!)).toBeCloseTo(am.myGrowth!, 5);
  });

  it('במנוע המכפיל, המכפיל נזרע מהצמיחה ומהמרווח ולא מברירת מחדל', () => {
    const seeded = seedMultiple(company('ebitdaMultiple'));
    const d = seeded.drivers.find((x) => x.key === 'multiple')!;
    expect(d.historical).not.toBeNull();
    expect(d.scenarios.base).toBe(d.historical);
    expect(d.scenarios.base).not.toBe(10);
    expect(d.scenarios.bull).toBeGreaterThan(d.scenarios.base);
    expect(d.scenarios.bear).toBeLessThan(d.scenarios.base);
    // מכפיל שהמשתמש שינה לא נדרס
    const edited = company('ebitdaMultiple');
    edited.drivers = edited.drivers.map((x) => (x.key === 'multiple' ? { ...x, scenarios: { bear: 5, base: 7, bull: 9 } } : x));
    expect(seedMultiple(edited).drivers.find((x) => x.key === 'multiple')!.scenarios.base).toBe(7);
  });

  it('סכום מגזרים: מגזר שצומח מהר יותר מקבל מכפיל גבוה יותר', () => {
    const c = company('sotp');
    c.horizonYears = 10;
    c.segmentModels = [
      { id: 'a', name: 'מהיר', revenue: 600, ebitda: 150, growth: 0.15, margin: 0.25, capexPct: 0.04, source: '' },
      { id: 'b', name: 'איטי', revenue: 600, ebitda: 150, growth: 0.02, margin: 0.25, capexPct: 0.04, source: '' },
    ];
    const v = valueCompany(c);
    expect(v.segments).toHaveLength(2);
    expect(v.segments![0].multiple!).toBeGreaterThan(v.segments![1].multiple! * 1.5);
    expect(v.ev).toBeCloseTo(v.segments![0].ev + v.segments![1].ev, 6);
  });
});

describe('שלוש ההערכות', () => {
  const st = (): Statements => ({
    source: { cik: 1, entityName: 'X', fiscalYearEnd: '2025-12-31', fy: 2025, form: '10-K', filed: '2026-02-01', accession: 'a' },
    income: { revenue: 1210, costOfRevenue: 600, opex: [], interest: 20, taxes: 50, netIncome: 150, profit: 150, da: 60, ebitda: 290, equityMethodIncome: null, segments: [] },
    balance: { totalAssets: 1, assets: [], claims: [] },
    dilution: { basic: 100, diluted: 100, outstanding: 100, instruments: [] },
    cashflow: { label: 'FY2025', end: '2025-12-31', months: 12, cfo: 220, capex: 48, acquisitions: 0, dividends: 0, buybacks: 0, debtIssued: 0, debtRepaid: 0, sbc: null, netChange: null, netIncome: 150, revenue: 1210 },
    history: [
      { period: 'FY2023', end: '2023-12-31', revenue: 1000, netIncome: 100, cfo: 150, fcf: 100, ebitda: 230 },
      { period: 'FY2025', end: '2025-12-31', revenue: 1210, netIncome: 150, cfo: 220, fcf: 172, ebitda: 290 },
    ],
  });
  const company = (): CompanyData => {
    const c = newCompany('X', 'X', 'dcf');
    c.statements = st();
    c.base = { revenue: 1210, ebitda: 290, period: 'FY2025' };
    c.market = { price: 0, dilutedShares: 100, asOf: '' };
    return c;
  };

  it('כשהמחיר שווה לערך לפי הדוחות, השוק מגלם בדיוק את הצמיחה שמהדוחות', () => {
    const c = company();
    c.market.price = threeValuations(c)!.financials.perShare!;
    const t = threeValuations(c)!;
    expect(t.market.growth).toBeCloseTo(t.financials.growth!, 4);
    expect(t.market.multiple).toBeCloseTo(t.financials.multiple!, 4);
    expect(t.management.status).toBe('missing');
  });

  it('תחזית הנהלה גבוהה מהעבר נותנת ערך גבוה יותר, ויעד בדולרים מתורגם למרווח', () => {
    const c = company();
    const base = threeValuations(c)!.financials;
    c.managementCase = { measure: 'Adjusted EBITDA', baseEbitda: 300, revenueGrowth: 0.12, targetMargin: 0.3, targetEbitda: null, targetYear: 2028, focus: [], summary: '', sources: [], updatedAt: '' };
    const up = threeValuations(c)!.management;
    expect(up.status).toBe('ok');
    expect(up.perShare!).toBeGreaterThan(base.perShare!);
    c.managementCase = { ...c.managementCase, revenueGrowth: null, targetMargin: null, targetEbitda: 400, targetYear: 2027 };
    const byTarget = threeValuations(c)!.management;
    // בדוחות יש שתי שנים במרחק צעד אחד (1,000 → 1,210), כלומר 21% צמיחה, שמרוסנת ל‑15%
    expect(byTarget.growth).toBeCloseTo(0.15, 6);
    // היעד מתורגם למרווח: 400 חלקי ההכנסות הצפויות ב‑2027, שנתיים קדימה
    expect(byTarget.margin).toBeCloseTo(400 / (1210 * 1.15 * 1.15), 6);
  });

  it('יעד שמושג מוקדם שווה יותר מאותו יעד שמושג בסוף התקופה', () => {
    const m2: MarketModel = { ...m };
    expect(evAt({ ...m2, marginRampYears: 2 }, 0.05, 0.35)).toBeGreaterThan(evAt(m2, 0.05, 0.35));
  });
});
