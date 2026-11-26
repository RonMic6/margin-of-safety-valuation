import { describe, expect, it } from 'vitest';
import { type ColoBox, type DealModel, type GpuBox, annuity, valueBox, valueDeals, valueLayer } from './deals';

// שתי הדוגמאות שבמסמך המתודולוגיה. אם הקוד לא מגיע למספרים שלהן, ההבנה של המתודולוגיה שגויה.

/** סעיף 2: 100 MW IT ביחסי חוזה IREN–Microsoft. */
const gpu: GpuBox = {
  kind: 'gpu', id: 'g', name: 'GPU 100MW', customer: 'Microsoft', status: 'signedFunded', investmentGrade: true,
  mwIT: 100, pue: 1.3, termYears: 5, startInYears: 0, delivered: true,
  capexTotal: 2900, capexSpent: 0, taxRate: 0.21, discountRate: null, ownership: 1,
  revPerMwIT: 9.7, prepayPct: 0.2, prepayReceived: false, prepayCreditAfterYears: 2,
  opexPct: 0.15, hostingPerMwIT: 1.75, residualPct: 0,
  debt: { amount: 1740, drawn: 0, rate: 0.07, amortYears: 5, nonRecourse: true },
};

/** סעיף 3: 100 MW IT בעלות $12M למגוואט IT. */
const colo: ColoBox = {
  kind: 'colo', id: 'c', name: 'Colo 100MW', customer: 'Tenant', status: 'signedFunded', investmentGrade: true,
  mwIT: 100, pue: 1.3, termYears: 15, startInYears: 0, delivered: true,
  capexTotal: 1200, capexSpent: 0, taxRate: 0.21, discountRate: 0.08, ownership: 1,
  rentPerMwIT: 1.75, noiMargin: 0.85, escalator: 0.025, maintCapexPct: 0.03,
  debt: { amount: 840, drawn: 0, rate: 0.075, amortYears: 15, nonRecourse: true },
};

describe('קופסת GPU: הדוגמה שבמסמך', () => {
  const r = valueBox(gpu, 'floor');

  it('הכנסה, EBITDA, חוב והון עצמי', () => {
    expect(r.rows[0].revenue).toBeCloseTo(970, 0);
    expect(r.rows[0].ebitda).toBeCloseTo(650, -1); // 970 פחות 146 תפעול פחות 175 שכירות פנימית
    expect(annuity(1740, 0.07, 5)).toBeCloseTo(424, 0);
    expect(r.equityRequired).toBeCloseTo(190, 0); // 2,900 פחות 1,740 חוב פחות 970 מקדמה
    expect(r.revPerMwGross).toBeCloseTo(7.5, 1); // $9.7M למגוואט IT הם $7.5M למגוואט גרוס ב‑PUE 1.3
  });

  it('המזומן לבעלי המניות לפי שנה: 225, 225, מינוס 98, מינוס 102, מינוס 107', () => {
    const cash = r.rows.map((x) => x.toEquity);
    expect(cash[0]).toBeCloseTo(225, -1);
    expect(cash[1]).toBeCloseTo(225, -1);
    expect(cash[2]).toBeCloseTo(-98, -1);
    expect(cash[3]).toBeCloseTo(-102, -1);
    expect(cash[4]).toBeCloseTo(-107, -1);
    expect(r.cumulativeToEquity).toBeGreaterThan(135);
    expect(r.cumulativeToEquity).toBeLessThan(152); // במסמך: 143
    expect(r.signFlips).toBe(true); // התזרים מחליף סימן, ולכן אין IRR על ההון
    expect(r.equityIrr).toBeNull();
  });

  it('לפני מימון: IRR של כ‑3% ותקופת החזר של כ‑4.6 שנים', () => {
    expect(r.projectIrr!).toBeGreaterThan(0.025);
    expect(r.projectIrr!).toBeLessThan(0.04);
    expect(r.paybackYears!).toBeGreaterThan(4.4);
    expect(r.paybackYears!).toBeLessThan(4.7);
    expect(r.coverage!).toBeCloseTo(1.12, 1); // 3,250 חלקי 2,900: בין 1.0 ל‑1.3, כל הערך אחרי החוזה
  });

  it('ערך שייר של 15% מעלה את ה‑IRR לכ‑7%, ושל 30% לכ‑10.6%', () => {
    expect(valueBox({ ...gpu, residualPct: 0.15 }, 'floor').projectIrr!).toBeCloseTo(0.07, 2);
    expect(valueBox({ ...gpu, residualPct: 0.3 }, 'floor').projectIrr!).toBeCloseTo(0.106, 2);
  });

  it('בהכנסה של $12M למגוואט IT, ה‑IRR עולה לכ‑11% גם בלי שייר', () => {
    expect(valueBox({ ...gpu, revPerMwIT: 12 }, 'floor').projectIrr!).toBeCloseTo(0.11, 2);
  });

  it('מחיר משתמע של כ‑$2 לשעת GPU', () => {
    expect(r.gpuHourPrice!).toBeCloseTo(2.1, 1);
  });
});

describe('קופסת קולוקיישן: הדוגמה שבמסמך', () => {
  const floor = valueBox(colo, 'floor');
  const base = valueBox({ ...colo, maintCapexPct: 0.03 }, 'base');

  it('שכירות, NOI ותשואה על העלות', () => {
    expect(floor.rentPerKwMonthIT!).toBeCloseTo(146, 0);
    expect(floor.rows[0].revenue).toBeCloseTo(149, 0);
    expect(floor.yieldOnCost!).toBeCloseTo(0.124, 3);
    expect(floor.capexPerMwGross).toBeCloseTo(9.2, 1);
  });

  it('רצפה: IRR של 8.9%, החזר של 8.5 שנים, NPV של $69M ב‑8%', () => {
    expect(floor.projectIrr!).toBeCloseTo(0.089, 2);
    expect(floor.paybackYears!).toBeCloseTo(8.5, 0);
    expect(floor.projectNpv).toBeGreaterThan(40);
    expect(floor.projectNpv).toBeLessThan(100);
  });

  it('מבט בעלי המניות: הון של $360M, מזומן של $48M בשנה 1, DSCR של 1.56', () => {
    expect(floor.equityRequired).toBeCloseTo(360, 0);
    expect(floor.rows[0].toEquity).toBeCloseTo(48, 0);
    expect(floor.rows[0].dscr!).toBeCloseTo(1.56, 2);
    expect(floor.signFlips).toBe(false);
    expect(floor.equityIrr!).toBeCloseTo(0.145, 1);
  });

  it('שווי לבעלי המניות אחרי הקמה: כ‑$429M ברצפה, ויותר בבסיס עם חידוש', () => {
    // אחרי הקמה: שום קאפקס לא נותר והחוב נמשך במלואו
    const built = valueBox({ ...colo, capexSpent: 1200, debt: { ...colo.debt!, drawn: 840 } }, 'floor');
    expect(built.equityValue).toBeGreaterThan(400);
    expect(built.equityValue).toBeLessThan(460);
    expect(base.projectIrr!).toBeGreaterThan(floor.projectIrr! + 0.01); // 10.6% מול 8.9%
    expect(base.projectNpv).toBeGreaterThan(floor.projectNpv + 120);
  });

  it('שכירות של $1.5M או עלות של $14M מורידות את התשואה על העלות ל‑10.6%', () => {
    expect(valueBox({ ...colo, rentPerMwIT: 1.5 }, 'floor').yieldOnCost!).toBeCloseTo(0.106, 3);
    expect(valueBox({ ...colo, capexTotal: 1400 }, 'floor').yieldOnCost!).toBeCloseTo(0.106, 3);
    expect(valueBox({ ...colo, rentPerMwIT: 1.5 }, 'floor').projectNpv).toBeLessThan(-60);
  });
});

describe('הגשר וכלל המזומן', () => {
  // הדוגמה מסעיף 4: פרויקט ששווה $429M אחרי הקמה, דורש עוד $360M הון, ולחברה $400M מזומן. התשובה: $469M
  const model: DealModel = {
    asOf: '2026-09-30', boxes: [colo], cash: 400, unassignedDebt: [], overheadAnnual: 0, otherAssets: [], otherLiabilities: [],
    sharesDiluted: 100, buildYears: 2, debtMaturitiesInBuild: 0, sites: [{ name: 'Site', approvedMwGross: 130 }], totalDebtOnBalanceSheet: 0,
  };

  it('קופסה מהיום והלאה ועוד כל המזומן: כ‑$469M, ולא $829M', () => {
    const f = valueLayer(model, 'floor', 10);
    expect(f.equity).toBeGreaterThan(440);
    expect(f.equity).toBeLessThan(500);
    expect(f.gap.gap).toBe(0); // 1,200 קאפקס מול 400 מזומן ועוד 840 חוב שנחתם
  });

  it('בדיקות השפיות עוברות, והרצפה יורדת בכל תרחיש רגישות', () => {
    const v = valueDeals(model, 10);
    expect(v.checks.find((c) => c.key === 'cash')!.ok).toBe(true);
    expect(v.checks.find((c) => c.key === 'mw')!.ok).toBe(true);
    // הפרויקט בדוגמה כבר נמסר, ולכן איחור נוסף לא משנה אותו; שאר התרחישים מורידים את הרצפה
    for (const s of v.sensitivity) expect(s.floorPerShare).toBeLessThanOrEqual(v.floor.perShare);
    expect(v.sensitivity.filter((s) => s.floorPerShare < v.floor.perShare)).toHaveLength(3);
    const late = valueDeals({ ...model, boxes: [{ ...colo, delivered: false }] }, 10);
    expect(late.floor.perShare).toBeLessThan(v.floor.perShare); // טרנץ' שטרם נמסר מקבל איחור של חצי שנה ברצפה
    expect(v.base.perShare).toBeGreaterThan(v.floor.perShare);
  });

  it('פער מימון נסגר בהנפקה במחיר השוק פחות 10%, והמניות מתווספות', () => {
    const short = valueLayer({ ...model, cash: 100 }, 'floor', 10);
    // שימושים 1,200. מקורות: 100 מזומן, 840 חוב שנחתם, וכ‑48 תזרים תפעולי חוזי של השנה הראשונה
    expect(short.gap.gap).toBeCloseTo(212, 0);
    expect(short.newShares).toBeCloseTo(short.gap.gap / 9, 1);
    expect(short.perShare).toBeLessThan(valueLayer(model, 'floor', 10).perShare);
  });

  it('חוזה שאינו ממומן נכנס רק לבסיס, ופייפליין לא נכנס בכלל', () => {
    const two: DealModel = { ...model, boxes: [colo, { ...gpu, id: 'u', status: 'signedUnfunded' }, { ...gpu, id: 'p', status: 'pipeline' }] };
    expect(valueLayer(two, 'floor', 10).boxes).toHaveLength(1);
    expect(valueLayer(two, 'base', 10).boxes).toHaveLength(2);
  });
});

describe('תרחיש הצמיחה: שחזור מודל הקופסאות של CoreWeave', () => {
  // ברירות המחדל של המודל המקורי נותנות 44.7 דולר למניה. כאן אותם קלטים במנוע של האתר
  const layer = (id: string, gw: number, rev: number, term: number, capex: number, ry: number, rp: number): GpuBox => ({
    kind: 'gpu', id, name: id, customer: '', status: capex ? 'signedUnfunded' : 'signedFunded', investmentGrade: false,
    mwIT: gw * 1000, pue: 1.3, termYears: term, startInYears: 0, delivered: true, capexTotal: capex * gw * 1000, capexSpent: 0,
    taxRate: 0, discountRate: null, ownership: 1, debt: null, revPerMwIT: rev, prepayPct: 0, prepayReceived: false, prepayCreditAfterYears: 0,
    opexPct: 3.2 / rev, hostingPerMwIT: 0, residualPct: null, renewYears: ry, renewPricePct: rp / 100,
  });
  const crwv: DealModel = {
    asOf: '2026-12-31', cash: 0, unassignedDebt: [{ name: 'net debt', value: 49000 }], overheadAnnual: 0, otherAssets: [], otherLiabilities: [],
    sharesDiluted: 552, buildYears: 2, debtMaturitiesInBuild: 0, sites: [{ name: 'all', approvedMwGross: 5460 }], totalDebtOnBalanceSheet: 49000,
    boxes: [layer('A1', 0.45, 9.6, 1.6, 0, 3, 90), layer('A2', 0.92, 11, 4, 0, 2, 60), layer('A3', 0.48, 12, 5.5, 0, 2, 50), layer('B', 0.82, 12, 5.5, 28, 2, 50)],
    growth: {
      discountRate: 0.1025, colo: null, overheadPctOfRevenue: 0.1,
      future: { mwPerYear: 1000, firstYear: 2, years: 5, revPerMwIT: 12, capexPerMwIT: 34, termYears: 6, renewYears: 2, renewPricePct: 0.5, opexPerMwIT: 3.2 },
      software: { arr: 400, growth: 0.5, years: 5, margin: 0.3, terminalGrowth: 0.03 },
    },
  };

  it('שווי למניה של כ‑44.7 דולר, כמו במודל המקורי', () => {
    const v = valueDeals(crwv, 54);
    expect(v.growth.perShare).toBeGreaterThan(43.5);
    expect(v.growth.perShare).toBeLessThan(46);
    expect(v.growth.softwarePv / 1000).toBeCloseTo(9.7, 1);
    expect(v.growth.futureValue / 1000).toBeCloseTo(33.1, 0);
    expect(v.growth.overheadPv / 1000).toBeCloseTo(35.9, 0);
  });

  it('קופסה עתידית שה‑IRR שלה שווה לשיעור ההיוון לא מוסיפה ערך, לא משנה כמה בונים', () => {
    const v = valueDeals(crwv, 54);
    const atIrr = (mw: number) => valueLayer({ ...crwv, growth: { ...crwv.growth!, discountRate: v.futureIrr!, overheadPctOfRevenue: null, future: { ...crwv.growth!.future!, mwPerYear: mw } } }, 'growth', 54).futureValue;
    expect(Math.abs(atIrr(1000))).toBeLessThan(60);
    expect(Math.abs(atIrr(3000))).toBeLessThan(180);
    expect(v.impliedGwPerYear!).toBeGreaterThan(1); // במחיר של 54 המודל נותן 44.7, ולכן המחיר מגלם יותר מגיגוואט בשנה
  });

  it('הצנרת נכנסת רק לתרחיש הצמיחה, ובהסתברות שלה', () => {
    const pipe: ColoBox = { ...colo, id: 'p', status: 'pipeline', probability: 0.3, startInYears: 2, capexInYears: 0.5, debt: null };
    const m: DealModel = { ...crwv, growth: { ...crwv.growth!, future: null, software: null, colo: { exitCap: 0.075, reletPct: 0.8, retrofitPerMwIT: 3.5, extProb: 0.5, extYears: 5 } }, boxes: [...crwv.boxes, pipe] };
    const half: DealModel = { ...m, boxes: [...crwv.boxes, { ...pipe, probability: 0.6 }] };
    expect(valueLayer(m, 'base', 54).boxes.some((b) => b.id === 'p')).toBe(false);
    const a = valueLayer(m, 'growth', 54).futureValue, b = valueLayer(half, 'growth', 54).futureValue;
    expect(a).toBeGreaterThan(0);
    expect(b).toBeCloseTo(a * 2, 0);
  });
});

describe('IRR ממונף ותרחישי cap rate', () => {
  it('עם החוב של הקופסה, זהה ל‑IRR על ההון שבמסמך (כ‑14.5%)', () => {
    const r = valueBox(colo, 'floor');
    expect(r.leveredBasis).toBe('own');
    expect(r.leveredIrr!).toBeCloseTo(r.equityIrr!, 4);
  });
  it('בלי חוב משויך: מימון מונח, והמינוף מגדיל את התשואה רק כשה‑IRR לפני מימון גבוה מעלות החוב', () => {
    const r = valueBox({ ...colo, debt: null }, 'floor', {}, undefined, { debtShare: 0.7, debtCost: 0.06 });
    expect(r.leveredBasis).toBe('assumed');
    expect(r.leveredIrr!).toBeGreaterThan(r.projectIrr!);
    const weak = valueBox({ ...colo, debt: null, taxRate: 0 }, 'floor', {}, undefined, { debtShare: 0.7, debtCost: 0.12 });
    expect(weak.leveredIrr!).toBeLessThan(weak.projectIrr!);
  });
  it('תזרים שמחליף סימן יותר מפעם אחת: אין IRR ממונף', () => {
    expect(valueBox(gpu, 'floor').leveredIrr).toBeNull();
  });
  it('cap rate של 9% נותן שווי נמוך מ‑7.5%, והמימון המונח לא משנה את השווי', () => {
    const m: DealModel = { asOf: '2026-09-30', boxes: [{ ...colo, capexSpent: 1200, debt: null }], cash: 0, unassignedDebt: [], overheadAnnual: 0, otherAssets: [], otherLiabilities: [], sharesDiluted: 100, buildYears: 2, debtMaturitiesInBuild: 0, sites: [], totalDebtOnBalanceSheet: 0, growth: { discountRate: null, future: null, software: null, overheadPctOfRevenue: null, colo: { exitCap: 0.075, reletPct: 0.8, retrofitPerMwIT: 3.5, extProb: 0.5, extYears: 5 } } };
    const v = valueDeals(m, 10);
    const at = (c: number) => v.capScenarios!.find((s) => s.cap === c)!.perShare;
    expect(at(0.09)).toBeLessThan(at(0.075));
    expect(at(0.075)).toBeCloseTo(v.growth.perShare, 6);
    expect(valueDeals(m, 10, { debtShare: 0.5, debtCost: 0.1 }).growth.perShare).toBeCloseTo(v.growth.perShare, 6);
  });
});

describe('רצפה לפי cap rate', () => {
  it('NOI חלקי 9%, פחות קאפקס שנותר וחוב; הצנרת בנפרד; הגיוס מתחלק לחוב והון', async () => {
    const { capRateFloor } = await import('./deals');
    const pipe: ColoBox = { ...colo, id: 'p', status: 'pipeline', debt: null, capexSpent: 0 };
    const m: DealModel = { asOf: '2026-09-30', boxes: [{ ...colo, capexSpent: 1200, debt: { ...colo.debt!, drawn: 840 } }, pipe], cash: 100, unassignedDebt: [], overheadAnnual: 0, otherAssets: [], otherLiabilities: [], sharesDiluted: 100, buildYears: 2, debtMaturitiesInBuild: 0, sites: [], totalDebtOnBalanceSheet: 840 };
    const f = capRateFloor(m, 10, 0.09, { debtShare: 0.75, debtCost: 0.08 });
    expect(f.signed.noi).toBeCloseTo(148.75, 1); // 100 MW כפול 1.75 כפול 85%
    expect(f.signed.noiPerMwIT!).toBeCloseTo(1.4875, 3);
    expect(f.signed.assetValue).toBeCloseTo(148.75 / 0.09, 1);
    expect(f.cases.signed.equity).toBeCloseTo(148.75 / 0.09 + 100 - 840, 1);
    expect(f.cases.signed.need).toBe(0);
    expect(f.cases.all.need).toBeCloseTo(1052, 0); // 1,200 קאפקס פחות 100 מזומן ופחות 48 תזרים מהאתר הבנוי
    expect(f.cases.all.debtRaise).toBeCloseTo(900, 0); // 75% מהקאפקס
    expect(f.cases.all.equityRaise).toBeCloseTo(152, 0);
    expect(f.gpuExcluded.length).toBe(0);
  });
});

describe('המודל הפשוט: שווי לפי מגוואט', () => {
  const U = { revPerMw: 25, opexPerMw: 10, capexPerMw: 40, termYears: 5, prepayPerMw: 30, rate: 0.1, cap: 0.09, unsignedGpuMw: 1000, residualPct: 0 };
  it('משחזר את הטבלה: 25 הכנסה, 10 תפעול, 40 קאפקס, מקדמה 30, חמש שנים, 10%', async () => {
    const { simpleUnit } = await import('./deals');
    const r = simpleUnit(U);
    expect(r.flows).toEqual([-10, -10, 10, 15, 15, 15]);
    expect(r.pv[1]).toBeCloseTo(-9.091, 3);
    expect(r.pv[5]).toBeCloseTo(9.314, 3);
    expect(r.npv).toBeCloseTo(20.0, 1); // 20 מיליארד דולר לגיגוואט
    const withResidual = simpleUnit({ ...U, residualPct: 0.15 });
    expect(withResidual.npv - r.npv).toBeCloseTo((0.15 * 40) / Math.pow(1.1, 5), 6); // שייר של 6 בשנה 5
  });
  it('חוזה חתום לפי המספרים שלו עצמו; מה שלא נחתם לפי מחירי הצמיחה', async () => {
    const { simpleValuation } = await import('./deals');
    const built: GpuBox = { ...gpu, id: 'b', mwIT: 100, capexTotal: 2900, capexSpent: 2900, debt: null }; // 9.7 הכנסה, EBITDA של 6.495 למגוואט
    const m: DealModel = { asOf: '2026-09-30', boxes: [built], cash: 500, unassignedDebt: [{ name: 'd', value: 1500 }], overheadAnnual: 0, otherAssets: [], otherLiabilities: [], sharesDiluted: 100, buildYears: 2, debtMaturitiesInBuild: 0, sites: [], totalDebtOnBalanceSheet: 1500 };
    const v = simpleValuation(m, 10, { ...U, residualPct: 0.15 });
    const ops = 6.495 * (1 - Math.pow(1.1, -5)) / 0.1, res = (0.15 * 29) / Math.pow(1.1, 5);
    expect(v.gpu.signedValue).toBeCloseTo(100 * (ops + res), 0);
    expect(v.cases.signed.equity).toBeCloseTo(100 * (ops + res) + 500 - 1500, 0);
    expect(v.cases.all.equity - v.cases.signed.equity).toBeCloseTo(1000 * v.unit.npv, 0);
    const todo = simpleValuation({ ...m, boxes: [{ ...built, capexSpent: 0 }] }, 10, U);
    expect(todo.cases.signed.capexToFund).toBeCloseTo(2900, 0);
  });
});
