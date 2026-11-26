// הערכת שווי בשיטת סכום הדילים, לחברות נאו‑קלאוד וקולוקיישן (כולל כורות ביטקוין שעברו הסבה).
// כל חוזה הוא "קופסה" עם תזרים משלו; החברה היא סכום הקופסאות ועוד מה שנשאר במאזן.
// הקובץ הוא חישוב טהור: אין בו רשת, מודל שפה או מסד נתונים. כל הסכומים במיליוני דולר, כל ההספקים ב‑MW.
// העקרונות: הערך נקבע לפני מימון; הקופסה מתומחרת מהיום והלאה אחרי הקאפקס שנותר, ולכן כל המזומן נכנס לגשר פעם אחת;
// כל חוב מנוכה פעם אחת, בקופסה שלו או בגשר.

export type Layer = 'floor' | 'base' | 'growth';

/**
 * הנחות תרחיש הצמיחה, השכבה השלישית: מה קורה אחרי החוזים, מה שווה הצנרת, ומה שוות קופסאות שעוד ייחתמו.
 * כולן הערכות של המשתמש. הן לא משפיעות על הרצפה ועל הבסיס.
 */
export interface GrowthParams {
  discountRate: number | null; // שיעור היוון אחד לכל הקופסאות בתרחיש; null: השיעור של כל קופסה
  /** אתר קולוקיישן אחרי החוזה: הארכה בסיכוי מסוים, ואז השכרה מחדש שמהוונת ב‑cap rate, פחות השקעה מחודשת. */
  colo: { exitCap: number; reletPct: number; retrofitPerMwIT: number; extProb: number; extYears: number } | null;
  /** קופסאות עתידיות: כמה מגוואט IT נחתמים בכל שנה, ובאיזו כלכלה. */
  future: { mwPerYear: number; firstYear: number; years: number; revPerMwIT: number; capexPerMwIT: number; termYears: number; renewYears: number; renewPricePct: number; opexPerMwIT: number } | null;
  /** תוכנה ו‑inference: רק הרווח העודף מעבר למחיר ההשכרה של ה‑GPU, שכבר נספר בקופסאות. */
  software: { arr: number; growth: number; years: number; margin: number; terminalGrowth: number } | null;
  overheadPctOfRevenue: number | null; // מטה כשיעור מההכנסות, במקום סכום שנתי
}
/** מימון מונח לקופסה שאין לה חוב משויך: משמש רק לחישוב ה‑IRR הממונף, ולא לשווי. */
export interface Financing { debtShare: number; debtCost: number }
export const DEFAULT_FINANCING: Financing = { debtShare: 0.75, debtCost: 0.08 };
export type ContractStatus = 'signedFunded' | 'signedUnfunded' | 'pipeline';

/** ברירות המחדל של המתודולוגיה, לרצפה ולבסיס. עובדה מדיווח של החברה גוברת עליהן תמיד. */
export const DEFAULTS = {
  pue: { floor: 1.35, base: 1.25 },
  rate: {
    colo: { ig: { floor: 0.09, base: 0.08 }, unrated: { floor: 0.12, base: 0.1 } },
    gpu: { ig: { floor: 0.12, base: 0.1 }, unrated: { floor: 0.15, base: 0.13 } },
  },
  gpuResidual: { floor: 0, base: 0.15 },
  renewal: { floor: null, base: { years: 5, rentShare: 0.75 } },
  gpuOpexPct: { floor: 0.2, base: 0.15 },
  internalRentPerMwIT: 1.75,
  maintCapexPct: { floor: 0.03, base: 0.02 },
  tax: 0.21,
  delayYears: { floor: 0.5, base: 0 },
  issueDiscount: { floor: 0.1, base: 0.05 },
  noiMargin: 0.85,
} as const;

export interface DebtTerms {
  amount: number; // סך החוב של הפרויקט כשהוא נמשך במלואו
  drawn: number; // כמה כבר נמשך עד היום
  rate: number;
  amortYears: number; // סילוק בתשלום שנתי קבוע
  nonRecourse: boolean;
}

interface BoxCommon {
  id: string;
  name: string;
  customer: string;
  status: ContractStatus;
  investmentGrade: boolean; // הלקוח או השוכר בדירוג השקעה, או שיש ערבות מגורם כזה
  mwIT: number;
  pue: number | null; // null: לפי ברירת המחדל של השכבה
  termYears: number;
  startInYears: number; // כמה שנים מהיום עד תחילת החיוב (0: כבר מחויב)
  delivered: boolean; // true: כבר נמסר, ואז אין איחור ברצפה
  capexTotal: number;
  capexSpent: number;
  taxRate: number | null;
  discountRate: number | null; // null: לפי ברירת המחדל
  ownership: number; // חלק החברה בפרויקט
  debt: DebtTerms | null;
  // ---- לתרחיש הצמיחה בלבד ----
  growthRate?: number | null; // שיעור ההיוון של החברה (תשואת אג"ח הפרויקט ועוד פרמיות)
  renewYears?: number; // חידוש אחרי החוזה, שנים
  renewPricePct?: number; // מחיר החידוש כשיעור מהמחיר המקורי
  probability?: number; // סיכוי שהקופסה תיחתם (צנרת); ברירת המחדל 1
  capexInYears?: number; // מתי יוצא הקאפקס שנותר, בשנים מהיום; ברירת המחדל 0
}

export interface GpuBox extends BoxCommon {
  kind: 'gpu';
  revPerMwIT: number; // הכנסה חוזית שנתית למגוואט IT
  prepayPct: number; // מקדמה כשיעור משווי החוזה
  prepayReceived: boolean; // true: כבר במזומן שבמאזן
  prepayCreditAfterYears: number; // מתי מתחיל הקיזוז, ונפרס באופן שווה על יתרת החוזה
  opexPct: number | null; // הוצאות תפעול במזומן כשיעור מההכנסה, לפני אירוח
  hostingPerMwIT: number | null; // שכירות קולוקיישן בפועל, או שכירות פנימית במחיר שוק
  residualPct: number | null; // ערך שייר ה‑GPU בתום החוזה, משיעור העלות
}

export interface ColoBox extends BoxCommon {
  kind: 'colo';
  rentPerMwIT: number; // שכירות בסיס שנתית למגוואט IT
  noiMargin: number | null;
  escalator: number; // מדרגת עלייה שנתית
  maintCapexPct: number | null; // משיעור ה‑NOI
}

export type Box = GpuBox | ColoBox;

export interface Flow { t: number; amount: number }

export const npv = (flows: Flow[], rate: number) => flows.reduce((s, f) => s + f.amount / Math.pow(1 + rate, f.t), 0);

/** שיעור התשואה הפנימי של תזרים עם עיתוי בשנים. null כשאין החלפת סימן או שאין פתרון בטווח. */
export function irr(flows: Flow[]): number | null {
  const has = (sign: number) => flows.some((f) => Math.sign(f.amount) === sign);
  if (!has(1) || !has(-1)) return null;
  let lo = -0.95, hi = 2;
  let flo = npv(flows, lo), fhi = npv(flows, hi);
  if (flo * fhi > 0) return null;
  for (let i = 0; i < 90; i++) {
    const mid = (lo + hi) / 2;
    const fm = npv(flows, mid);
    if (flo * fm <= 0) { hi = mid; fhi = fm; } else { lo = mid; flo = fm; }
  }
  return (lo + hi) / 2;
}

/** תשלום שנתי קבוע (קרן וריבית) על הלוואה שמסולקת במלואה. */
export const annuity = (amount: number, rate: number, years: number) =>
  years <= 0 ? 0 : rate === 0 ? amount / years : (amount * rate) / (1 - Math.pow(1 + rate, -years));

export interface YearRow {
  year: number; // שנת החוזה, 1 עד N
  t: number; // מתי התזרים מגיע, בשנים מהיום
  revenue: number; // הכנסה חוזית (לפני קיזוז מקדמה), או NOI בקולוקיישן
  cashIn: number; // תקבולים במזומן אחרי קיזוז מקדמה
  ebitda: number; // לפני קיזוז מקדמה
  fcff: number; // לפני מימון, אחרי מס בלי מגן ריבית
  debtService: number;
  interest: number;
  toEquity: number; // אחרי שירות חוב, קיזוז מקדמה ומס עם מגן ריבית
  dscr: number | null;
}

export interface BoxResult {
  id: string;
  name: string;
  kind: Box['kind'];
  status: ContractStatus;
  mwIT: number;
  mwGross: number;
  pue: number;
  revPerMwIT: number; // הכנסה או שכירות שנתית למגוואט IT
  revPerMwGross: number;
  capexPerMwIT: number;
  capexPerMwGross: number;
  rentPerKwMonthIT: number | null; // קולוקיישן בלבד
  gpuHourPrice: number | null; // GPU בלבד, לפי 525 GPU למגוואט IT
  discountRate: number;
  rows: YearRow[];
  capexRemaining: number;
  projectNpv: number; // לפי מלוא עלות ההקמה, כאילו מתחילים היום
  projectIrr: number | null;
  paybackYears: number | null;
  coverage: number | null; // סך ה‑EBITDA החוזי חלקי הקאפקס
  yieldOnCost: number | null;
  equityRequired: number; // הון עצמי שעוד נדרש: קאפקס שנותר, פחות חוב שעוד יימשך ומקדמה שעוד תתקבל
  cumulativeToEquity: number;
  equityIrr: number | null; // null כשהתזרים לבעלי המניות מחליף סימן יותר מפעם אחת
  /** IRR על ההון העצמי, אחרי חוב: כולל שייר ומה שאחרי החוזה. null כשהתזרים מחליף סימן יותר מפעם אחת או שלא נדרש הון. */
  leveredIrr: number | null;
  leveredBasis: 'own' | 'assumed' | null; // own: החוב ששויך לקופסה. assumed: מימון מונח
  leveredDebtShare: number | null; // חלק החוב מהעלות שעליו ה‑IRR הממונף חושב
  signFlips: boolean;
  minDscr: number | null;
  minDscrYear: number | null;
  afterTaxDebtCost: number | null;
  pvRemaining: number; // ערך נוכחי של התזרים שנותר לפני מימון, אחרי הקאפקס שנותר
  equityValue: number; // pvRemaining פחות החוב שנמשך, כפול חלק החברה
  contractedOperatingCashFlow: number; // תזרים תפעולי חוזי בתקופת ההקמה, לבדיקת פער המימון
  prepayDue: number;
  debtUndrawn: number;
  pvRevenue: number; // ערך נוכחי של ההכנסות, למטה שמחושב כשיעור מההכנסות
  probability: number;
}

export interface Shock { revenue?: number; capex?: number; delayYears?: number; rate?: number }

const GPUS_PER_MW_IT = 525; // GB300: כ‑500 עד 550 GPU למגוואט IT (הערכה)

/** מחשב קופסה אחת בשכבה נתונה. shock משמש לטבלת הרגישות. */
export function valueBox(box: Box, layer: Layer, shock: Shock = {}, growth?: GrowthParams, fin: Financing = DEFAULT_FINANCING): BoxResult {
  const ig = box.investmentGrade ? 'ig' : 'unrated';
  const L: 'floor' | 'base' = layer === 'floor' ? 'floor' : 'base'; // תרחיש הצמיחה נשען על ברירות המחדל של הבסיס
  const isGrowth = layer === 'growth';
  const pue = box.pue ?? DEFAULTS.pue[L];
  const rate = ((isGrowth ? (growth?.discountRate ?? box.growthRate) : null) ?? box.discountRate ?? DEFAULTS.rate[box.kind][ig][L]) + (shock.rate ?? 0);
  const tax = box.taxRate ?? DEFAULTS.tax;
  const delay = box.delivered ? 0 : DEFAULTS.delayYears[L] + (shock.delayYears ?? 0);
  const capexT = box.capexInYears ?? 0;
  const start = box.startInYears + delay;
  const revK = 1 + (shock.revenue ?? 0);
  const capexTotal = box.capexTotal * (1 + (shock.capex ?? 0));
  const capexRemaining = Math.max(0, capexTotal - box.capexSpent);
  const debt = box.debt;
  const pmt = debt ? annuity(debt.amount, debt.rate, debt.amortYears) : 0;

  // ---- שורות שנתיות ----
  // חידוש: בבסיס, קולוקיישן מתחדש ל‑5 שנים ב‑75%. בתרחיש הצמיחה, קולוקיישן מקבל ערך אחרי החוזה (למטה) וקופסת GPU מתחדשת לפי ההנחות שלה
  const renewal: { years: number; rentShare: number } | null = isGrowth
    ? (box.renewYears ? { years: box.renewYears, rentShare: box.renewPricePct ?? 0.5 } : box.kind === 'colo' && !growth?.colo ? DEFAULTS.renewal.base : null)
    : box.kind === 'colo' ? DEFAULTS.renewal[L] : null;
  // תקופת החוזה יכולה להיות לא שלמה (למשל 1.6 שנים שנותרו): השנה האחרונה נספרת בחלקה, והחידוש מתחיל מיד אחריה
  const term = box.termYears;
  const years = Math.ceil(term + (renewal?.years ?? 0) - 1e-9);
  const inTerm = (y: number) => Math.max(0, Math.min(1, term - (y - 1)));
  const inRenewal = (y: number) => Math.max(0, Math.min(1, term + (renewal?.years ?? 0) - (y - 1))) - inTerm(y);
  const depreciation = capexTotal / Math.max(1, term); // קו ישר לאורך החוזה
  const rows: YearRow[] = [];
  const aux: { capexMaint: number; credit: number; dep: number }[] = [];
  let balance = debt?.amount ?? 0;

  const contractValue = box.kind === 'gpu' ? box.mwIT * box.revPerMwIT * box.termYears * revK : 0;
  const prepay = box.kind === 'gpu' ? contractValue * box.prepayPct : 0;
  const creditYears = box.kind === 'gpu' ? Math.max(1, box.termYears - box.prepayCreditAfterYears) : 1;

  for (let y = 1; y <= years; y++) {
    let revenue: number, ebitda: number, capexMaint = 0, credit = 0;
    if (box.kind === 'gpu') {
      const full = box.mwIT * box.revPerMwIT * revK;
      const active = inTerm(y) + inRenewal(y);
      revenue = full * (inTerm(y) + inRenewal(y) * (renewal?.rentShare ?? 1));
      // הוצאות התפעול נקבעות לפי המחיר המקורי: חשמל ותפעול לא יורדים כשהמחיר בחידוש יורד
      const opex = full * (box.opexPct ?? DEFAULTS.gpuOpexPct[L]) * active;
      const hosting = box.mwIT * (box.hostingPerMwIT ?? DEFAULTS.internalRentPerMwIT) * active;
      ebitda = revenue - opex - hosting;
      credit = y > box.prepayCreditAfterYears ? prepay / creditYears : 0;
    } else {
      const rent = box.mwIT * box.rentPerMwIT * revK * Math.pow(1 + box.escalator, y - 1) * (inTerm(y) + inRenewal(y) * (renewal?.rentShare ?? 1));
      revenue = rent * (box.noiMargin ?? DEFAULTS.noiMargin); // NOI
      ebitda = revenue;
      capexMaint = revenue * (box.maintCapexPct ?? DEFAULTS.maintCapexPct[L]);
    }
    const dep = depreciation * inTerm(y);
    const taxUnlevered = Math.max(0, tax * (ebitda - dep));
    const fcff = ebitda - capexMaint - taxUnlevered;
    const interest = debt && y <= debt.amortYears ? balance * debt.rate : 0;
    const service = debt && y <= debt.amortYears ? pmt : 0;
    if (debt && y <= debt.amortYears) balance -= service - interest;
    const taxLevered = Math.max(0, tax * (ebitda - dep - interest));
    aux.push({ capexMaint, credit, dep });
    rows.push({
      // בתרחיש הצמיחה התזרים מהוון מאמצע השנה, כמו במודלי הקופסאות של המשתמש; ברצפה ובבסיס מסוף השנה, כמו בדוגמאות שבמתודולוגיה
      year: y, t: start + y - (isGrowth ? 0.5 : 0), revenue, cashIn: (box.kind === 'gpu' ? revenue : ebitda) - credit, ebitda, fcff,
      debtService: service, interest, toEquity: ebitda - capexMaint - credit - service - taxLevered,
      dscr: service > 0 ? ebitda / service : null,
    });
  }
  // שייר GPU: לפי השכבה. בתרחיש צמיחה עם חידוש מפורש, החידוש הוא הערך שאחרי החוזה ואין שייר נוסף
  const residual = box.kind === 'gpu' ? capexTotal * (box.residualPct ?? (isGrowth && box.renewYears ? 0 : DEFAULTS.gpuResidual[L])) : 0;

  // אתר קולוקיישן אחרי החוזה, בתרחיש הצמיחה: בסיכוי extProb השוכר מאריך באותו NOI, ואחר כך (או מיד) האתר מושכר מחדש
  // ב‑reletPct מה‑NOI ומהוון ב‑cap rate, פחות השקעה מחודשת. הכול בתוחלת.
  const after: Flow[] = [];
  if (isGrowth && box.kind === 'colo' && growth?.colo && !box.renewYears) {
    const c = growth.colo;
    const last = rows[rows.length - 1];
    const endT = start + box.termYears;
    const noi = last.revenue;
    const tv = (c.reletPct * noi) / c.exitCap - c.retrofitPerMwIT * box.mwIT;
    for (let y = 1; y <= c.extYears; y++) after.push({ t: endT + y, amount: c.extProb * (noi - noi * (box.maintCapexPct ?? DEFAULTS.maintCapexPct.base) - Math.max(0, tax * noi)) });
    after.push({ t: endT, amount: (1 - c.extProb) * tv });
    after.push({ t: endT + c.extYears, amount: c.extProb * tv });
  }

  // ---- מבט הפרויקט, לפני מימון: לפי מלוא העלות, כדי שהתשואה תתאר את הדיל ולא את מה שנשאר ממנו ----
  const full: Flow[] = [{ t: capexT, amount: -capexTotal }, ...rows.map((r) => ({ t: r.t, amount: r.fcff })), ...after];
  if (residual) full.push({ t: start + years, amount: residual });
  let cum = -capexTotal, payback: number | null = null;
  for (const r of rows) {
    if (cum + r.fcff >= 0) { payback = r.t - 1 + -cum / r.fcff; break; }
    cum += r.fcff;
  }
  const contractEbitda = rows.slice(0, Math.ceil(term - 1e-9)).reduce((s, r) => s + r.ebitda, 0);

  // ---- מהיום והלאה: רק הקאפקס שנותר ----
  const remaining: Flow[] = [{ t: capexT, amount: -capexRemaining }, ...rows.map((r) => ({ t: r.t, amount: r.fcff })), ...after];
  if (residual) remaining.push({ t: start + years, amount: residual });
  const pvRemaining = npv(remaining, rate);
  const drawn = debt?.drawn ?? 0;
  const raw = pvRemaining - drawn;
  // הרצפה באפס חלה רק על חוב בלי זכות חזרה לחברה. עם ערבות של החברה האם, ערך שלילי עובר לגשר במלואו
  const probability = isGrowth ? (box.probability ?? 1) : 1;
  const equityValue = (debt?.nonRecourse ? Math.max(0, raw) : raw) * box.ownership * probability;

  // ---- מבט בעלי המניות ----
  const debtUndrawn = debt ? Math.max(0, debt.amount - debt.drawn) : 0;
  const prepayDue = box.kind === 'gpu' && !box.prepayReceived ? prepay : 0;
  const equityRequired = Math.max(0, capexRemaining - debtUndrawn - prepayDue);
  const equityFlows: Flow[] = [{ t: 0, amount: -(capexTotal - (debt?.amount ?? 0) - prepay) }, ...rows.map((r) => ({ t: r.t, amount: r.toEquity }))];
  const signs = equityFlows.map((f) => Math.sign(f.amount)).filter((s) => s !== 0);
  const flips = signs.filter((s, i) => i > 0 && s !== signs[i - 1]).length;
  // IRR ממונף: עם החוב של הקופסה, ואם לא שויך לה חוב, במימון מונח שמסולק לאורך החוזה. כולל שייר ומה שאחרי החוזה,
  // ויתרת חוב שלא סולקה נפרעת בסוף.
  const lev = debt ?? (capexTotal > 0 && fin.debtShare > 0 ? { amount: capexTotal * fin.debtShare, rate: fin.debtCost, amortYears: Math.max(1, Math.ceil(term - 1e-9)) } : null);
  let leveredIrr: number | null = null;
  if (lev && capexTotal > 0) {
    const pmtL = annuity(lev.amount, lev.rate, lev.amortYears);
    let bal = lev.amount;
    const lf: Flow[] = [{ t: capexT, amount: -(capexTotal - lev.amount - prepay) }];
    rows.forEach((r, i) => {
      const on = i < lev.amortYears;
      const int = on ? bal * lev.rate : 0, svc = on ? pmtL : 0;
      if (on) bal -= svc - int;
      lf.push({ t: r.t, amount: r.ebitda - aux[i].capexMaint - aux[i].credit - svc - Math.max(0, tax * (r.ebitda - aux[i].dep - int)) });
    });
    lf.push(...after);
    if (residual) lf.push({ t: start + years, amount: residual });
    if (bal > 1e-6) lf.push({ t: start + years, amount: -bal });
    lf.sort((a, b) => a.t - b.t);
    const sg = lf.map((f) => Math.sign(f.amount)).filter((s) => s !== 0);
    if (sg[0] === -1 && sg.filter((s, i) => i > 0 && s !== sg[i - 1]).length === 1) leveredIrr = irr(lf);
  }
  const dscrs = rows.filter((r) => r.dscr != null);
  const minRow = dscrs.length ? dscrs.reduce((a, b) => ((b.dscr as number) < (a.dscr as number) ? b : a)) : null;

  const mwGross = box.mwIT * pue;
  const revPerMwIT = (box.kind === 'gpu' ? box.revPerMwIT : box.rentPerMwIT) * revK;
  return {
    id: box.id, name: box.name, kind: box.kind, status: box.status, mwIT: box.mwIT, mwGross, pue,
    revPerMwIT, revPerMwGross: revPerMwIT / pue,
    capexPerMwIT: capexTotal / box.mwIT, capexPerMwGross: capexTotal / mwGross,
    rentPerKwMonthIT: box.kind === 'colo' ? (revPerMwIT * 1e6) / 1000 / 12 : null,
    gpuHourPrice: box.kind === 'gpu' ? (revPerMwIT * 1e6) / GPUS_PER_MW_IT / 8760 : null,
    discountRate: rate, rows, capexRemaining,
    projectNpv: npv(full, rate), projectIrr: irr(full), paybackYears: payback,
    coverage: capexTotal > 0 ? contractEbitda / capexTotal : null,
    yieldOnCost: box.kind === 'colo' && capexTotal > 0 ? rows[0].revenue / capexTotal : null,
    equityRequired,
    cumulativeToEquity: rows.reduce((s, r) => s + r.toEquity, 0),
    equityIrr: flips === 1 ? irr(equityFlows) : null,
    leveredIrr, leveredBasis: lev ? (debt ? 'own' : 'assumed') : null, leveredDebtShare: lev && capexTotal > 0 ? lev.amount / capexTotal : null,
    signFlips: flips > 1,
    minDscr: minRow?.dscr ?? null, minDscrYear: minRow?.year ?? null,
    afterTaxDebtCost: debt ? debt.rate * (1 - tax) : null,
    pvRemaining, equityValue,
    // בתקופת ההקמה (עד תחילת החיוב) אין תזרים תפעולי; לבדיקת פער המימון נספרת שנת החיוב הראשונה רק אם היא מתחילה תוך שנה
    contractedOperatingCashFlow: start < 1 ? Math.max(0, rows[0]?.toEquity ?? 0) : 0,
    prepayDue, debtUndrawn,
    pvRevenue: rows.reduce((s, r) => s + (box.kind === 'gpu' ? r.revenue : r.revenue / (box.noiMargin ?? DEFAULTS.noiMargin)) / Math.pow(1 + rate, r.t), 0) * probability,
    probability,
  };
}

// ================= החברה כולה =================

export interface NamedAmount { name: string; value: number; note?: string }

export interface DealModel {
  asOf: string; // תאריך המאזן שעליו הנתונים נשענים
  boxes: Box[];
  cash: number; // כולל מזומן מוגבל, מלוא היתרה
  unassignedDebt: NamedAmount[]; // חוב שלא שויך לאף קופסה, בערך נקוב
  overheadAnnual: number; // הנהלה וכלליות במזומן ועוד תגמול מבוסס מניות, לשנה
  otherAssets: NamedAmount[]; // נכסים שמחוץ לקופסאות, בשווי שמרני (ביטקוין נטו, כרייה)
  otherLiabilities: NamedAmount[]; // מניות בכורה, מיעוט, חכירות שלא בקופסה, תביעות
  sharesDiluted: number; // מיליונים, כולל המירים שבכסף, warrants, RSU והנפקות אחרי תאריך המאזן
  buildYears: number; // תקופת ההקמה לבדיקת פער המימון
  debtMaturitiesInBuild: number; // פירעונות חוב בתקופת ההקמה
  sites: { name: string; approvedMwGross: number }[]; // ההספק המאושר והמחובר בכל אתר
  totalDebtOnBalanceSheet: number | null; // לבדיקת מיפוי החוב
  growth?: GrowthParams; // הנחות תרחיש הצמיחה
  simple?: Partial<SimpleParams>; // ההנחות של המודל הפשוט; שדה חסר: ברירת מחדל מהמודל
  committedUndrawnDebt?: number; // חוב שנחתם ברמת החברה וטרם נמשך (לא משויך לקופסה), לבדיקת פער המימון
}

export interface LayerResult {
  layer: Layer;
  boxes: BoxResult[];
  boxesValue: number;
  cash: number;
  unassignedDebt: number;
  overheadPv: number;
  otherAssets: number;
  otherLiabilities: number;
  equity: number;
  gap: { uses: number; sources: number; gap: number; remainingCapex: number; corporateBurn: number; committedUndrawnDebt: number; prepaymentsDue: number; operatingCashFlow: number };
  newShares: number;
  shares: number;
  perShare: number;
  softwarePv: number;
  futureValue: number; // שווי הקופסאות העתידיות והצנרת, בתרחיש הצמיחה
}

const sum = (xs: NamedAmount[]) => xs.reduce((s, x) => s + x.value, 0);

/** הקופסאות העתידיות של תרחיש הצמיחה: מנה של מגוואטים שנחתמת בכל שנה, בכלכלה שהמשתמש קבע. */
function futureBoxes(g: GrowthParams): Box[] {
  const f = g.future;
  if (!f || !(f.mwPerYear > 0) || !(f.years > 0)) return [];
  return Array.from({ length: Math.round(f.years) }, (_, k): Box => {
    const startT = Math.max(0, f.firstYear - 1 + k);
    return {
      kind: 'gpu', id: `future-${k + 1}`, name: `קופסאות עתידיות, שנה ${f.firstYear + k}`, customer: '', status: 'pipeline', investmentGrade: false,
      mwIT: f.mwPerYear, pue: null, termYears: Math.max(1, Math.round(f.termYears)), startInYears: startT, delivered: true,
      capexTotal: f.capexPerMwIT * f.mwPerYear, capexSpent: 0, taxRate: 0, discountRate: null, ownership: 1, debt: null,
      revPerMwIT: f.revPerMwIT, prepayPct: 0, prepayReceived: false, prepayCreditAfterYears: 0,
      opexPct: f.revPerMwIT > 0 ? f.opexPerMwIT / f.revPerMwIT : 0, hostingPerMwIT: 0, residualPct: 0,
      renewYears: f.renewYears, renewPricePct: f.renewPricePct, capexInYears: startT,
    };
  });
}

/** ה‑IRR של קופסה עתידית אחת. אם הוא שווה לשיעור ההיוון, שכבת הקופסאות העתידיות שווה אפס, לא משנה כמה בונים. */
export function futureBoxIrr(g: GrowthParams, fin: Financing = DEFAULT_FINANCING): { project: number | null; levered: number | null } {
  const one = futureBoxes({ ...g, future: g.future ? { ...g.future, years: 1, firstYear: 1 } : null })[0];
  const r = one ? valueBox(one, 'growth', {}, g, fin) : null;
  return { project: r?.projectIrr ?? null, levered: r?.leveredIrr ?? null };
}

function softwarePv(g: GrowthParams | undefined, r: number): number {
  const w = g?.software;
  if (!w || !(w.arr > 0)) return 0;
  let pv = 0, last = w.arr;
  for (let t = 1; t <= w.years; t++) { last = w.arr * Math.pow(1 + w.growth, t); pv += (last * w.margin) / Math.pow(1 + r, t - 0.5); }
  if (r > w.terminalGrowth) pv += (last * w.margin * (1 + w.terminalGrowth)) / (r - w.terminalGrowth) / Math.pow(1 + r, w.years);
  return pv;
}

/**
 * שכבה אחת של השווי. רצפה: חתום וממומן בלבד. בסיס: גם חתום שאינו ממומן, אחרי סגירת הפער.
 * צמיחה: כל החתומים, ועוד מה שאחרי החוזים, הצנרת בהסתברות שלה, קופסאות עתידיות ותוכנה.
 */
export function valueLayer(model: DealModel, layer: Layer, price: number, shock: Shock = {}, fin: Financing = DEFAULT_FINANCING): LayerResult {
  const L: 'floor' | 'base' = layer === 'floor' ? 'floor' : 'base';
  const g = layer === 'growth' ? model.growth : undefined;
  const signed = model.boxes.filter((b) => b.status === 'signedFunded' || (layer !== 'floor' && b.status === 'signedUnfunded'));
  const extra = layer === 'growth' ? [...model.boxes.filter((b) => b.status === 'pipeline' && (b.probability ?? 0) > 0), ...(g ? futureBoxes(g) : [])] : [];
  const included = [...signed, ...extra];
  const boxes = included.map((b) => valueBox(b, layer, shock, g, fin));
  const boxesValue = boxes.reduce((s, b) => s + b.equityValue, 0);
  const signedResults = boxes.slice(0, signed.length);

  // עלויות המטה: סכום שנתי שמהוון לאורך חיי החוזים הממוצעים, או (בתרחיש הצמיחה) שיעור מההכנסות
  const life = signed.length ? signed.reduce((s, b) => s + b.termYears + b.startInYears, 0) / signed.length : 0;
  const k = signedResults.length ? signedResults.reduce((s, b) => s + b.discountRate, 0) / signedResults.length : (g?.discountRate ?? DEFAULTS.rate.gpu.unrated[L]);
  const overheadPv = g?.overheadPctOfRevenue != null
    ? g.overheadPctOfRevenue * boxes.reduce((s, b) => s + b.pvRevenue, 0)
    : life > 0 ? (model.overheadAnnual * (1 - Math.pow(1 + k, -life))) / k : 0;

  // פער מימון, על החוזים החתומים שבשכבה, לתקופת ההקמה
  const remainingCapex = signedResults.reduce((s, b) => s + b.capexRemaining, 0);
  const corporateBurn = model.overheadAnnual * model.buildYears;
  const committedUndrawnDebt = signedResults.reduce((s, b) => s + b.debtUndrawn, 0) + (model.committedUndrawnDebt ?? 0);
  const prepaymentsDue = signedResults.reduce((s, b) => s + b.prepayDue, 0);
  const operatingCashFlow = signedResults.reduce((s, b) => s + b.contractedOperatingCashFlow, 0);
  const uses = remainingCapex + model.debtMaturitiesInBuild + corporateBurn;
  const sources = model.cash + committedUndrawnDebt + prepaymentsDue + operatingCashFlow;
  const gapAmount = Math.max(0, uses - sources);

  const unassignedDebt = sum(model.unassignedDebt);
  const otherAssets = sum(model.otherAssets);
  const otherLiabilities = sum(model.otherLiabilities);
  const software = softwarePv(g, g?.discountRate ?? k);
  const equity = boxesValue + software + model.cash - unassignedDebt - overheadPv + otherAssets - otherLiabilities;
  // הפער נסגר בהנפקת מניות במחיר השוק פחות דיסקאונט; הכסף שנכנס מממן קאפקס שכבר נוכה בקופסאות, ולכן נוספות רק המניות
  const issuePrice = price * (1 - DEFAULTS.issueDiscount[L]);
  const newShares = gapAmount > 0 && issuePrice > 0 ? gapAmount / issuePrice : 0;
  const shares = model.sharesDiluted + newShares;
  // בלי מחיר שוק אי אפשר לתמחר הנפקה, ואז הפער נשאר פתוח: לא נוספות מניות וגם לא תמורה
  const raised = newShares > 0 ? gapAmount : 0;
  return {
    layer, boxes, boxesValue, cash: model.cash, unassignedDebt, overheadPv, otherAssets, otherLiabilities,
    equity: equity + raised, // התמורה מההנפקה נכנסת למזומן, והמניות החדשות למכנה
    gap: { uses, sources, gap: gapAmount, remainingCapex, corporateBurn, committedUndrawnDebt, prepaymentsDue, operatingCashFlow },
    newShares, shares, perShare: shares > 0 ? (equity + raised) / shares : NaN,
    softwarePv: software,
    futureValue: boxes.slice(signed.length).reduce((s2, b2) => s2 + b2.equityValue, 0),
  };
}

export interface Check { key: string; label: string; ok: boolean; detail: string }

export interface DealValuation {
  floor: LayerResult;
  base: LayerResult;
  growth: LayerResult;
  /** רגישות תרחיש הצמיחה: שיעור היוון מול קצב הקופסאות העתידיות. null כשלא הוגדרו קופסאות עתידיות. */
  growthGrid: { rates: number[]; gws: number[]; perShare: number[][] } | null;
  impliedGwPerYear: number | null; // כמה גיגוואט חדש בשנה מצדיק את המחיר, בתנאי הקופסאות העתידיות
  futureIrr: number | null;
  futureLeveredIrr: number | null;
  /** תרחיש הצמיחה לפי cap rate אחרי החוזה. null כשאין קופסאות קולוקיישן. */
  capScenarios: { cap: number; perShare: number }[] | null;
  price: number;
  priceToFloor: number | null;
  optionality: { freeMwGross: number; note: string };
  mwToJustifyPrice: { mwIT: number | null; valuePerMwIT: number | null; basis: string };
  sensitivity: { label: string; floorPerShare: number }[];
  concentration: { customer: string; share: number; floorWithout: number } | null;
  checks: Check[];
}

export const COLO_AFTER_DEFAULT = { exitCap: 0.075, reletPct: 0.8, retrofitPerMwIT: 3.5, extProb: 0.5, extYears: 5 };
export const CAP_OPTIONS = [0.075, 0.09];

export function valueDeals(model: DealModel, price: number, fin: Financing = DEFAULT_FINANCING): DealValuation {
  const floor = valueLayer(model, 'floor', price, {}, fin);
  const base = valueLayer(model, 'base', price, {}, fin);
  const growth = valueLayer(model, 'growth', price, {}, fin);
  const gp = model.growth;
  const hasColo = model.boxes.some((b) => b.kind === 'colo' && !b.renewYears);
  const caps = [...new Set([...CAP_OPTIONS, ...(gp?.colo ? [gp.colo.exitCap] : [])])].filter((c) => c > 0).sort((a, b) => a - b);
  const capScenarios = hasColo
    ? caps.map((cap) => ({ cap, perShare: valueLayer({ ...model, growth: { ...(gp ?? { discountRate: null, future: null, software: null, overheadPctOfRevenue: null, colo: null }), colo: { ...(gp?.colo ?? COLO_AFTER_DEFAULT), exitCap: cap } } }, 'growth', price).perShare }))
    : null;
  const withFuture = (mw: number, rate: number | null): DealModel => ({ ...model, growth: gp ? { ...gp, discountRate: rate, future: gp.future ? { ...gp.future, mwPerYear: mw } : null } : gp });
  let growthGrid: DealValuation['growthGrid'] = null, impliedGwPerYear: number | null = null, futureIrr: number | null = null, futureLeveredIrr: number | null = null;
  if (gp?.future) {
    const rates = [0.08, 0.1, 0.12, 0.14], gws = [0, 0.5, 1, 2];
    growthGrid = { rates, gws, perShare: gws.map((gw) => rates.map((r) => valueLayer(withFuture(gw * 1000, r), 'growth', price).perShare)) };
    const p0 = valueLayer(withFuture(0, gp.discountRate), 'growth', price).perShare;
    const p1 = valueLayer(withFuture(1000, gp.discountRate), 'growth', price).perShare;
    impliedGwPerYear = p1 - p0 > 0 ? (price - p0) / (p1 - p0) : null;
    ({ project: futureIrr, levered: futureLeveredIrr } = futureBoxIrr(gp, fin));
  }

  // ---- כמה מגוואטים חדשים, בכלכלת הדיל האחרון, צריכים להיחתם כדי להצדיק את המחיר ----
  const last = [...base.boxes].reverse().find((b) => b.kind === 'gpu') ?? base.boxes[base.boxes.length - 1];
  const lastBox = last ? model.boxes.find((b) => b.id === last.id) : undefined;
  // דיל חדש מתחיל מאפס: מלוא הקאפקס לפניו ושום חוב עוד לא נמשך
  const fresh = lastBox ? valueBox({ ...lastBox, capexSpent: 0, debt: lastBox.debt ? { ...lastBox.debt, drawn: 0 } : null, delivered: false } as Box, 'base') : null;
  const valuePerMwIT = fresh && fresh.mwIT > 0 ? (fresh.pvRemaining * (lastBox?.ownership ?? 1)) / fresh.mwIT : null;
  const shortfall = price * base.shares - base.equity;
  const mwIT = valuePerMwIT != null && valuePerMwIT > 0 ? Math.max(0, shortfall / valuePerMwIT) : null;

  // ---- אופציונליות: הספק מאושר שאין עליו חוזה. מוצג בנפרד ואינו מתווסף לרצפה ----
  const approved = model.sites.reduce((s, x) => s + x.approvedMwGross, 0);
  const used = base.boxes.reduce((s, b) => s + b.mwGross, 0);
  const pipeline = model.boxes.filter((b) => b.status === 'pipeline').length;

  // ---- רגישות הרצפה ----
  const shocks: [string, Shock][] = [
    ['מחיר או שכירות פחות 10%', { revenue: -0.1 }],
    ['קאפקס ועוד 15%', { capex: 0.15 }],
    ['איחור של חצי שנה נוספת', { delayYears: 0.5 }],
    ['תשואה נדרשת ועוד 2 נקודות אחוז', { rate: 0.02 }],
  ];
  const sensitivity = shocks.map(([label, s]) => ({ label, floorPerShare: valueLayer(model, 'floor', price, s).perShare }));

  // ---- ריכוז לקוחות: כמה מהרצפה תלוי בלקוח הגדול, ומה נשאר בלעדיו ----
  const byCustomer = new Map<string, number>();
  for (const b of model.boxes.filter((x) => x.status === 'signedFunded')) {
    const r = floor.boxes.find((x) => x.id === b.id);
    if (r) byCustomer.set(b.customer, (byCustomer.get(b.customer) ?? 0) + r.equityValue);
  }
  const top = [...byCustomer.entries()].sort((a, b) => b[1] - a[1])[0];
  const concentration = top && floor.boxesValue > 0
    ? { customer: top[0], share: top[1] / floor.boxesValue, floorWithout: valueLayer({ ...model, boxes: model.boxes.filter((b) => b.customer !== top[0]) }, 'floor', price).perShare }
    : null;

  // ---- בדיקות שפיות ----
  const checks: Check[] = [];
  const add = (key: string, label: string, ok: boolean, detail: string) => checks.push({ key, label, ok, detail });
  const m = (v: number) => `$${Math.round(v).toLocaleString('en-US')}M`;

  // זהות המזומן: דרך א (קופסה מהיום, כל המזומן) מול דרך ב (קופסה כאילו הוקמה, מזומן נטו מההתחייבויות)
  const wayA = floor.boxes.reduce((s, b) => s + b.pvRemaining, 0) + model.cash;
  const wayB = floor.boxes.reduce((s, b) => s + (b.pvRemaining + b.capexRemaining), 0) + (model.cash - floor.boxes.reduce((s, b) => s + b.capexRemaining, 0));
  add('cash', 'זהות המזומן', Math.abs(wayA - wayB) < 0.5, `דרך א: ${m(wayA)}. דרך ב: ${m(wayB)}.`);

  const mappedDebt = model.boxes.reduce((s, b) => s + (b.debt?.drawn ?? 0), 0) + sum(model.unassignedDebt);
  if (model.totalDebtOnBalanceSheet == null) add('debt', 'מיפוי חוב', false, 'סך החוב במאזן לא הוזן, ולכן אי אפשר לוודא שכל חוב מופה פעם אחת.');
  else add('debt', 'מיפוי חוב', Math.abs(mappedDebt - model.totalDebtOnBalanceSheet) <= Math.max(1, model.totalDebtOnBalanceSheet * 0.02), `מופה: ${m(mappedDebt)}. במאזן: ${m(model.totalDebtOnBalanceSheet)}.`);

  if (approved <= 0) add('mw', 'מיפוי מגוואטים', false, 'ההספק המאושר באתרים לא הוזן.');
  else add('mw', 'מיפוי מגוואטים', used <= approved * 1.001, `בחוזים: ${Math.round(used)} MW גרוס. מאושר: ${Math.round(approved)} MW גרוס.`);

  for (const b of base.boxes) {
    if (b.rentPerKwMonthIT != null) add(`rent-${b.id}`, `בסיס המדידה: ${b.name}`, b.rentPerKwMonthIT >= 100 && b.rentPerKwMonthIT <= 200, `$${Math.round(b.rentPerKwMonthIT)} לקילוואט IT לחודש. מחוץ לטווח 100 עד 200 צריך לבדוק IT מול גרוס.`);
    if (b.gpuHourPrice != null) add(`gpu-${b.id}`, `מחיר לשעת GPU: ${b.name}`, b.gpuHourPrice >= 1 && b.gpuHourPrice <= 6, `$${b.gpuHourPrice.toFixed(2)} לשעת GPU, לפי ${GPUS_PER_MW_IT} GPU למגוואט IT.`);
    if (b.coverage != null && b.kind === 'gpu') add(`cov-${b.id}`, `כיסוי חוזי: ${b.name}`, b.coverage >= 1.3, b.coverage < 1 ? `${b.coverage.toFixed(2)}. הדיל מפסיד בלי ערך שייר.` : b.coverage < 1.3 ? `${b.coverage.toFixed(2)}. כל הערך תלוי בשנים שאחרי החוזה.` : b.coverage.toFixed(2));
    if (b.afterTaxDebtCost != null) add(`lev-${b.id}`, `מינוף חיובי: ${b.name}`, b.projectIrr != null && b.projectIrr > b.afterTaxDebtCost, `IRR לפני מימון ${b.projectIrr == null ? 'אין' : (b.projectIrr * 100).toFixed(1) + '%'} מול עלות חוב אחרי מס ${(b.afterTaxDebtCost * 100).toFixed(1)}%.`);
    if (b.leveredBasis === 'own' && b.leveredDebtShare != null && b.leveredDebtShare > 0.9) add(`ltc-${b.id}`, `חוב מול עלות: ${b.name}`, false, `החוב ששויך לקופסה הוא ${(b.leveredDebtShare * 100).toFixed(0)}% מהקאפקס שבמודל. או שהקאפקס חסר, או שחלק מהחוב מממן דברים אחרים. ה‑IRR הממונף של הקופסה לא אמין עד שזה מתברר.`);
    if (b.minDscr != null) add(`dscr-${b.id}`, `שירות חוב: ${b.name}`, b.minDscr >= 1.2, `DSCR מינימלי ${b.minDscr.toFixed(2)} בשנה ${b.minDscrYear}.`);
    if (b.signFlips) add(`sign-${b.id}`, `סימן התזרים: ${b.name}`, false, 'המזומן לבעלי המניות מחליף סימן, ולכן לא מוצגים תקופת החזר או IRR על ההון. המדד הוא המזומן המצטבר.');
  }

  return {
    floor, base, growth, growthGrid, impliedGwPerYear, futureIrr, futureLeveredIrr, capScenarios, price,
    priceToFloor: floor.perShare > 0 ? price / floor.perShare : null,
    optionality: { freeMwGross: Math.max(0, approved - used), note: `${pipeline} חוזים בפייפליין אינם נכללים ברצפה או בבסיס.` },
    mwToJustifyPrice: { mwIT, valuePerMwIT, basis: last ? last.name : '' },
    sensitivity, concentration, checks,
  };
}

// ================= רצפה לפי cap rate =================
// מבט נדל"ני: ה‑NOI השנתי של האתרים המושכרים חלקי cap rate, פחות מה שעוד צריך להשקיע ופחות החוב.
// חל על קופסאות קולוקיישן בלבד. קופסת GPU אינה נכס נדל"ן (הציוד נשחק בתוך שנים ספורות), ולכן היא לא מהוונת כאן.

export interface CapGroup {
  boxes: { id: string; name: string; status: ContractStatus; mwIT: number; mwGross: number; noi: number; capexRemaining: number; probability: number }[];
  mwIT: number;
  mwGross: number;
  noi: number; // NOI שנתי בשנת החיוב הראשונה, חלק החברה
  noiPerMwIT: number | null;
  noiPerMwGross: number | null;
  assetValue: number; // noi חלקי cap rate
  capexRemaining: number;
}

export interface CapFloor {
  cap: number;
  signed: CapGroup; // חתום, ממומן או לא
  unsigned: CapGroup; // צנרת, כאילו כולה נחתמת
  gpuExcluded: { name: string; mwIT: number }[];
  cash: number;
  debt: number; // כל החוב שנמשך: של הקופסאות ושלא שויך
  overheadPv: number;
  otherNet: number;
  /** signed: החתומים בלבד. all: גם הצנרת. */
  cases: Record<'signed' | 'all', { assetValue: number; capexRemaining: number; equity: number; need: number; debtRaise: number; equityRaise: number; newShares: number; shares: number; perShare: number }>;
}

export function capRateFloor(model: DealModel, price: number, cap = 0.09, fin: Financing = DEFAULT_FINANCING): CapFloor {
  const group = (bs: Box[]): CapGroup => {
    const boxes = bs.filter((b): b is ColoBox => b.kind === 'colo').map((b) => {
      const r = valueBox(b, 'base');
      return { id: b.id, name: b.name, status: b.status, mwIT: b.mwIT * b.ownership, mwGross: r.mwGross * b.ownership, noi: r.rows[0].revenue * b.ownership, capexRemaining: r.capexRemaining * b.ownership, probability: b.probability ?? 1 };
    });
    const t = (f: (x: (typeof boxes)[number]) => number) => boxes.reduce((s, x) => s + f(x), 0);
    const mwIT = t((x) => x.mwIT), mwGross = t((x) => x.mwGross), noi = t((x) => x.noi);
    return { boxes, mwIT, mwGross, noi, noiPerMwIT: mwIT > 0 ? noi / mwIT : null, noiPerMwGross: mwGross > 0 ? noi / mwGross : null, assetValue: noi / cap, capexRemaining: t((x) => x.capexRemaining) };
  };
  const signedBoxes = model.boxes.filter((b) => b.status !== 'pipeline');
  const signed = group(signedBoxes);
  const unsigned = group(model.boxes.filter((b) => b.status === 'pipeline'));
  const base = valueLayer(model, 'base', price, {}, fin);
  const debt = model.boxes.reduce((s, b) => s + (b.debt?.drawn ?? 0), 0) + sum(model.unassignedDebt);
  const otherNet = sum(model.otherAssets) - sum(model.otherLiabilities);
  const undrawn = signedBoxes.reduce((s, b) => s + (b.debt ? Math.max(0, b.debt.amount - b.debt.drawn) : 0), 0) + (model.committedUndrawnDebt ?? 0);
  const issuePrice = price * (1 - DEFAULTS.issueDiscount.base);
  const mk = (withUnsigned: boolean) => {
    const assetValue = signed.assetValue + (withUnsigned ? unsigned.assetValue : 0);
    const capexRemaining = signed.capexRemaining + (withUnsigned ? unsigned.capexRemaining : 0);
    const equity = assetValue - capexRemaining + model.cash - debt - base.overheadPv + otherNet;
    // כמה צריך לגייס בתקופת ההקמה: קאפקס שנותר, פירעונות ושריפת מטה, פחות מזומן, חוב שנחתם וטרם נמשך ותזרים תפעולי חוזי
    const need = Math.max(0, capexRemaining + model.debtMaturitiesInBuild + base.gap.corporateBurn - model.cash - undrawn - base.gap.operatingCashFlow);
    // החלק שאפשר לממן בחוב פרויקט: עד חלק החוב המונח מהקאפקס שנותר, פחות חוב שכבר נחתם
    const debtRaise = Math.min(need, Math.max(0, fin.debtShare * capexRemaining - undrawn));
    const equityRaise = need - debtRaise;
    const newShares = equityRaise > 0 && issuePrice > 0 ? equityRaise / issuePrice : 0;
    const shares = model.sharesDiluted + newShares;
    return { assetValue, capexRemaining, equity, need, debtRaise, equityRaise, newShares, shares, perShare: shares > 0 ? (equity + (newShares > 0 ? equityRaise : 0)) / shares : NaN };
  };
  return {
    cap, signed, unsigned,
    gpuExcluded: model.boxes.filter((b) => b.kind === 'gpu').map((b) => ({ name: b.name, mwIT: b.mwIT })),
    cash: model.cash, debt, overheadPv: base.overheadPv, otherNet,
    cases: { signed: mk(false), all: mk(true) },
  };
}

// ================= המודל הפשוט: שווי לפי מגוואט =================
// כלכלת יחידה אחת לכל החברה. ענן GPU: הכנסה, תפעול וקאפקס למגוואט, חוזה של כמה שנים ומקדמה, מהוון בשיעור אחד.
// קולוקיישן: NOI חלקי cap rate. השווי הוא כלכלת המגוואט כפול המגוואטים, פחות חוב נטו ומטה.

export interface SimpleParams {
  revPerMw: number; // הכנסה שנתית למגוואט IT, $M
  opexPerMw: number; // תפעול שנתי למגוואט IT, $M
  capexPerMw: number; // $M למגוואט IT
  termYears: number;
  prepayPerMw: number; // מקדמה שמתקבלת בחתימה ומתקזזת מההכנסות הראשונות, $M למגוואט IT
  rate: number;
  cap: number; // cap rate לקולוקיישן
  unsignedGpuMw: number; // מגוואט GPU שעוד לא נחתמו
  residualPct: number; // ערך שייר של הציוד בסוף החוזה, כשיעור מהקאפקס
}

export function simpleDefaults(model: DealModel): SimpleParams {
  const f = model.growth?.future;
  // מחירי הצמיחה: הכלכלה של מגוואט חדש שעוד לא נחתם. החוזים החתומים מחושבים לפי המספרים שלהם עצמם.
  const d: SimpleParams = {
    revPerMw: 25, opexPerMw: 10, capexPerMw: 40, termYears: 5, prepayPerMw: 30, rate: 0.1, cap: 0.09, residualPct: 0.15,
    unsignedGpuMw: model.boxes.filter((b) => b.kind === 'gpu' && b.status === 'pipeline').reduce((s, b) => s + b.mwIT, 0) + (f ? f.mwPerYear * f.years : 0),
  };
  return { ...d, ...(model.simple ?? {}) };
}

/** התזרים של מגוואט אחד חדש, כמו בטבלה: שנה 0 מקדמה פחות קאפקס, ואחר כך הכנסה פחות קיזוז המקדמה ופחות תפעול. */
export function simpleUnit(u: SimpleParams): { flows: number[]; pv: number[]; npv: number; irr: number | null; opsPv: (years: number) => number } {
  const n = Math.max(1, Math.round(u.termYears));
  let left = u.prepayPerMw;
  const flows = [u.prepayPerMw - u.capexPerMw];
  for (let y = 1; y <= n; y++) { const credit = Math.min(left, u.revPerMw); left -= credit; flows.push(u.revPerMw - credit - u.opexPerMw); }
  flows[n] += u.residualPct * u.capexPerMw; // ערך השייר של הציוד בסוף החוזה
  const pv = flows.map((x, t) => x / Math.pow(1 + u.rate, t));
  // מגוואט שכבר בנוי: רק הרווח התפעולי של השנים שנותרו בחוזה
  const opsPv = (years: number) => { let s = 0; for (let y = 1; y <= Math.ceil(years - 1e-9); y++) s += ((u.revPerMw - u.opexPerMw) * Math.min(1, years - (y - 1))) / Math.pow(1 + u.rate, y); return s; };
  return { flows, pv, npv: pv.reduce((s, x) => s + x, 0), irr: irr(flows.map((amount, t) => ({ t, amount }))), opsPv };
}

export interface SimpleValuation {
  u: SimpleParams;
  unit: ReturnType<typeof simpleUnit>;
  gpu: { signedMw: number; signedValue: number; signedEbitda: number; signedResidual: number; unsignedMw: number; unsignedValue: number; capexToBuild: number; capexUnsigned: number };
  colo: CapFloor;
  cash: number; debt: number; overheadPv: number; otherNet: number;
  cases: Record<'signed' | 'all', { mw: number; assets: number; equity: number; perShare: number; capexToFund: number }>;
}

export function simpleValuation(model: DealModel, price: number, params?: SimpleParams): SimpleValuation {
  const u = params ?? simpleDefaults(model);
  const unit = simpleUnit(u);
  const colo = capRateFloor(model, price, u.cap);
  const g = { signedMw: 0, signedValue: 0, signedEbitda: 0, signedResidual: 0, unsignedMw: u.unsignedGpuMw, unsignedValue: u.unsignedGpuMw * unit.npv, capexToBuild: 0, capexUnsigned: u.unsignedGpuMw * u.capexPerMw };
  for (const b of model.boxes) {
    if (b.kind !== 'gpu' || b.status === 'pipeline') continue;
    // חוזה חתום: לפי המספרים שלו עצמו. הרווח התפעולי לשנים שנותרו, ועוד ערך שייר, פחות הקאפקס שעוד לא שולם
    const mw = b.mwIT * b.ownership;
    const ebitda = b.revPerMwIT * (1 - (b.opexPct ?? DEFAULTS.gpuOpexPct.base)) - (b.hostingPerMwIT ?? DEFAULTS.internalRentPerMwIT);
    const end = b.startInYears + b.termYears;
    let pvOps = 0;
    for (let y = 1; y <= Math.ceil(b.termYears - 1e-9); y++) pvOps += (ebitda * Math.min(1, b.termYears - (y - 1))) / Math.pow(1 + u.rate, b.startInYears + y);
    const capexPerMw = b.capexTotal > 0 ? b.capexTotal / b.mwIT : u.capexPerMw; // קופסה שיובאה בלי קאפקס: לפי מחיר הצמיחה
    const residual = (u.residualPct * capexPerMw) / Math.pow(1 + u.rate, end);
    const remaining = Math.max(0, b.capexTotal - b.capexSpent) * b.ownership;
    g.signedMw += mw; g.signedEbitda += mw * ebitda; g.signedResidual += mw * residual;
    g.signedValue += mw * (pvOps + residual) - remaining;
    g.capexToBuild += remaining;
  }
  const net = colo.cash - colo.debt - colo.overheadPv + colo.otherNet;
  const coloSigned = colo.signed.assetValue - colo.signed.capexRemaining;
  const coloUnsigned = colo.unsigned.assetValue - colo.unsigned.capexRemaining;
  const mk = (all: boolean) => {
    const assets = g.signedValue + coloSigned + (all ? g.unsignedValue + coloUnsigned : 0);
    const equity = assets + net;
    return {
      mw: g.signedMw + colo.signed.mwIT + (all ? g.unsignedMw + colo.unsigned.mwIT : 0), assets, equity,
      perShare: model.sharesDiluted > 0 ? equity / model.sharesDiluted : NaN,
      capexToFund: g.capexToBuild + colo.signed.capexRemaining + (all ? g.capexUnsigned + colo.unsigned.capexRemaining : 0),
    };
  };
  return { u, unit, gpu: g, colo, cash: colo.cash, debt: colo.debt, overheadPv: colo.overheadPv, otherNet: colo.otherNet, cases: { signed: mk(false), all: mk(true) } };
}
