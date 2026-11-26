import { DRIVER_META } from './defaults';
import { defaultDilutionModel } from './dilution';
import type { CashFlowData, CompanyData, DriverKey, IncomeData, Statements, ValueMapItem } from './types';

export type FlowColor = 'blue' | 'green' | 'red' | 'teal';
export interface FlowNode {
  id: string;
  label: string;
  col: number;
  color: FlowColor;
}
export interface FlowLink {
  source: string;
  target: string;
  value: number;
  color: FlowColor;
}
export interface Flow {
  nodes: FlowNode[];
  links: FlowLink[];
}

const EPS = 0.05;

/**
 * בונה את זרימת דוח הרווח וההפסד: מגזרים → הכנסות → רווח גולמי → רווח נקי והוצאות.
 * כל מה שלא מפורט בנתונים מתנקז לשורת "אחר, נטו" כך שהתרשים תמיד מתאזן לרווח הנקי המדווח.
 * מחזיר null כשאין הכנסות או כשעלות המכר גבוהה מההכנסות.
 */
export function buildIncomeFlow(inc: IncomeData): Flow | null {
  const R = inc.revenue;
  if (!(R > 0)) return null;
  const hasCost = inc.costOfRevenue != null && inc.costOfRevenue > 0;
  if (hasCost && inc.costOfRevenue! >= R) return null;
  const pool = hasCost ? R - inc.costOfRevenue! : R;
  const NI = Math.max(0, inc.netIncome);

  const expenses = [
    ...inc.opex.filter((o) => o.value > 0),
    ...(inc.interest > 0 ? [{ label: 'הוצאות ריבית', value: inc.interest }] : []),
    ...(inc.taxes > 0 ? [{ label: 'מסים על ההכנסה', value: inc.taxes }] : []),
  ];
  const extras = [
    ...(inc.taxes < 0 ? [{ label: 'הטבת מס', value: -inc.taxes }] : []),
    ...(inc.netIncome < 0 ? [{ label: 'הפסד נקי', value: -inc.netIncome }] : []),
  ];
  const sum = (a: { value: number }[]) => a.reduce((s, x) => s + x.value, 0);
  const residual = pool + sum(extras) - sum(expenses) - NI;
  if (residual > EPS) expenses.push({ label: 'הוצאות אחרות, נטו', value: residual });
  else if (residual < -EPS) extras.unshift({ label: 'הכנסות אחרות, נטו', value: -residual });

  const E = sum(expenses);
  const X = sum(extras);
  const extraToNI = Math.min(X, NI);
  const nodes: FlowNode[] = [];
  const links: FlowLink[] = [];

  const segments = inc.segments.filter((s) => s.value > 0);
  const useSegments = segments.length > 1 && Math.abs(sum(segments) - R) / R < 0.02;
  let col = 0;
  if (useSegments) {
    segments.forEach((s, i) => {
      nodes.push({ id: `seg${i}`, label: s.label, col, color: 'blue' });
      links.push({ source: `seg${i}`, target: 'rev', value: s.value, color: 'blue' });
    });
    col++;
  }
  nodes.push({ id: 'rev', label: 'הכנסות', col, color: 'blue' });
  let poolId = 'rev';
  if (hasCost) {
    col++;
    poolId = 'gp';
    nodes.push({ id: 'gp', label: 'רווח גולמי', col, color: 'green' });
    nodes.push({ id: 'cost', label: 'עלות המכר', col, color: 'red' });
    links.push({ source: 'rev', target: 'gp', value: pool, color: 'green' });
    links.push({ source: 'rev', target: 'cost', value: inc.costOfRevenue!, color: 'red' });
  }
  const poolCol = col;
  col++;
  if (NI > EPS) nodes.push({ id: 'ni', label: 'רווח נקי', col, color: 'green' });
  if (E > EPS) nodes.push({ id: 'exp', label: 'הוצאות', col, color: 'red' });

  extras.forEach((x, i) => {
    const id = `extra${i}`;
    nodes.unshift({ id, label: x.label, col: poolCol, color: 'teal' });
    const toNI = X > 0 ? (x.value * extraToNI) / X : 0;
    if (toNI > EPS) links.push({ source: id, target: 'ni', value: toNI, color: 'teal' });
    if (x.value - toNI > EPS) links.push({ source: id, target: 'exp', value: x.value - toNI, color: 'teal' });
  });
  const poolToNI = NI - extraToNI;
  if (poolToNI > EPS) links.push({ source: poolId, target: 'ni', value: poolToNI, color: 'green' });
  if (pool - poolToNI > EPS) links.push({ source: poolId, target: 'exp', value: pool - poolToNI, color: 'red' });

  if (expenses.length > 1) {
    col++;
    expenses.forEach((x, i) => {
      nodes.push({ id: `e${i}`, label: x.label, col, color: 'red' });
      links.push({ source: 'exp', target: `e${i}`, value: x.value, color: 'red' });
    });
  } else if (expenses.length === 1) {
    nodes.find((n) => n.id === 'exp')!.label = expenses[0].label;
  }
  return { nodes, links };
}

/** EBITDA מחושב מלמטה: רווח נקי + מס + ריבית + פחת. null כשאין נתון פחת. */
export function derivedEbitda(inc: IncomeData): number | null {
  if (inc.ebitda != null) return inc.ebitda;
  return inc.da == null ? null : (inc.profit ?? inc.netIncome) + inc.taxes + inc.interest + inc.da;
}

/** מזין את הדוחות המאומתים לתוך נתוני ההערכה. מפת הערך מתמלאת רק אם היא ריקה, כדי לא לדרוס עבודה ידנית. */
export function applyStatements(data: CompanyData, st: Statements): CompanyData {
  const segments = data.statements?.income.segments ?? [];
  const next: CompanyData = {
    ...data,
    name: data.name || st.source.entityName,
    statements: { ...st, income: { ...st.income, segments } },
    base: { revenue: st.income.revenue, ebitda: derivedEbitda(st.income) ?? data.base.ebitda, period: `FY${st.source.fy}` },
    market: { ...data.market, dilutedShares: st.latest?.dilutedShares || st.dilution.diluted || data.market.dilutedShares },
  };
  // השכבה ההיסטורית של כל מניע מחושבת מהדוחות. תרחיש שעדיין עומד על ברירת המחדל נזרע ממנה,
  // כך שהערכה חדשה נפתחת ממה שהחברה עשתה בפועל ולא ממספר שרירותי. תרחיש שהמשתמש כבר שינה לא נדרס.
  const hist = historicalDrivers(st);
  next.drivers = data.drivers.map((d) => {
    const h = hist[d.key];
    if (h == null) return d;
    const meta = DRIVER_META[d.key];
    // "לא נגעו בו": עדיין על ברירת המחדל, או על ערך שנזרע בייבוא קודם
    const untouched =
      (['bear', 'base', 'bull'] as const).every((sc) => d.scenarios[sc] === meta.defaults[sc]) ||
      (d.historical != null && (d.scenarios.base === d.historical || d.scenarios.base === seedFromHistory(d.key, d.historical)));
    const spread = SPREAD[d.key] ?? 0;
    const seed = seedFromHistory(d.key, h);
    return { ...d, historical: h, scenarios: untouched ? { bear: seed - spread, base: seed, bull: seed + spread } : d.scenarios };
  });
  // מודל הדילול נבנה פעם אחת מהדוח; אחר כך הוא שייך למשתמש ורק מספר המניות במחזור מתעדכן
  const fresh = defaultDilutionModel(st);
  next.dilutionModel = data.dilutionModel ? { ...data.dilutionModel, baseShares: fresh.baseShares || data.dilutionModel.baseShares } : fresh;
  if (data.valueMap.length === 0) {
    const item = (category: ValueMapItem['category'], name: string, value: number): ValueMapItem => ({
      id: `sec-${category}-${name}`,
      category,
      name,
      bookValue: value,
      value,
      basis: 'book',
      note: `מתוך ${st.source.form} לשנת ${st.source.fy}`,
    });
    const claim = (tier: string) => st.balance.claims.find((c) => c.tier === tier)?.value ?? 0;
    const asset = (key: string) => st.balance.assets.find((a) => a.key === key)?.value ?? 0;
    next.valueMap = [
      claim('debt') > 0 && item('liability', 'חוב פיננסי', claim('debt')),
      claim('lease') > 0 && item('liability', 'התחייבויות חכירה', claim('lease')),
      claim('preferred') > 0 && item('liability', 'מניות בכורה', claim('preferred')),
      claim('minority') > 0 && item('liability', 'זכויות מיעוט', claim('minority')),
      asset('cash') > 0 && item('nonOperating', 'מזומנים ושווי מזומנים', asset('cash')),
      asset('equityMethod') > 0 && item('equityMethod', 'השקעות בכלולות', asset('equityMethod')),
    ].filter(Boolean) as ValueMapItem[];
  }
  return next;
}

// ---- תזרים ----

export interface WaterfallStep {
  label: string;
  value: number; // לסכום ביניים: הגובה המצטבר. לשינוי: הסכום עם סימן
  kind: 'total' | 'delta';
  refKey?: string; // מפתח הסימוכין של המספר, אם יש
}

/**
 * מפל התזרים: מתזרים שוטף, דרך השקעות, לתזרים חופשי, ומשם לאן הלך המזומן.
 * אחר הוא ההפרש שמשלים לשינוי במזומן לפי הדוח, כך שהמפל תמיד נסגר על המספר המדווח.
 */
export function buildCashWaterfall(cf: CashFlowData): WaterfallStep[] {
  const fcf = cf.cfo - cf.capex;
  const netDebt = cf.debtIssued - cf.debtRepaid;
  const steps: WaterfallStep[] = [
    { label: 'תזרים שוטף', value: cf.cfo, kind: 'total', refKey: 'cfo' },
    { label: 'השקעות הוניות', value: -cf.capex, kind: 'delta', refKey: 'capex' },
    { label: 'תזרים חופשי', value: fcf, kind: 'total', refKey: 'fcf' },
    { label: 'רכישות חברות', value: -cf.acquisitions, kind: 'delta' },
    { label: 'דיבידנד', value: -cf.dividends, kind: 'delta', refKey: 'dividends' },
    { label: 'רכישה עצמית', value: -cf.buybacks, kind: 'delta', refKey: 'buybacks' },
    { label: netDebt >= 0 ? 'גיוס חוב, נטו' : 'פירעון חוב, נטו', value: netDebt, kind: 'delta' },
  ];
  if (cf.netChange != null) {
    const explained = fcf - cf.acquisitions - cf.dividends - cf.buybacks + netDebt;
    steps.push({ label: 'אחר, נטו', value: cf.netChange - explained, kind: 'delta' });
    steps.push({ label: 'שינוי במזומן', value: cf.netChange, kind: 'total' });
  }
  return steps.filter((s) => s.kind === 'total' || Math.abs(s.value) >= 0.05);
}

export interface CashMetrics {
  fcf: number;
  fcfMargin: number | null; // תזרים חופשי חלקי הכנסות
  conversion: number | null; // תזרים חופשי חלקי רווח נקי; null כשהרווח אינו חיובי
  fcfAfterSbc: number | null; // תזרים חופשי בניכוי תגמול מבוסס מניות
  annualized: number; // תזרים חופשי בקצב שנתי
  fcfYield: number | null; // קצב שנתי חלקי שווי שוק
}

export function cashMetrics(cf: CashFlowData, marketCap: number): CashMetrics {
  const fcf = cf.cfo - cf.capex;
  const annualized = cf.months > 0 ? (fcf * 12) / cf.months : fcf;
  return {
    fcf,
    fcfMargin: cf.revenue && cf.revenue > 0 ? fcf / cf.revenue : null,
    conversion: cf.netIncome != null && cf.netIncome > 0 ? fcf / cf.netIncome : null,
    fcfAfterSbc: cf.sbc != null ? fcf - cf.sbc : null,
    annualized,
    fcfYield: marketCap > 0 ? annualized / marketCap : null,
  };
}

/**
 * הגשר מהרווח הנקי ל‑EBITDA. כשדווח רווח תפעולי הגשר עובר דרכו, ושורת "ריבית ואחר" היא ההפרש שמשלים אליו.
 * מחזיר null כשאין נתון פחת.
 */
export function buildEbitdaBridge(inc: IncomeData): WaterfallStep[] | null {
  if (inc.da == null) return null;
  const ni = inc.profit ?? inc.netIncome;
  const niKey = inc.profit != null ? 'profit' : 'netIncome';
  const steps: WaterfallStep[] = [
    { label: 'רווח נקי', value: ni, kind: 'total', refKey: niKey },
    { label: 'מסים', value: inc.taxes, kind: 'delta', refKey: 'taxes' },
  ];
  if (inc.operatingIncome != null) {
    steps.push({ label: 'ריבית ואחר, נטו', value: inc.operatingIncome - ni - inc.taxes, kind: 'delta', refKey: 'interest' });
    steps.push({ label: 'רווח תפעולי', value: inc.operatingIncome, kind: 'total', refKey: 'operatingIncome' });
    steps.push({ label: 'פחת והפחתות', value: inc.da, kind: 'delta', refKey: 'da' });
    steps.push({ label: 'EBITDA', value: inc.operatingIncome + inc.da, kind: 'total', refKey: 'ebitda' });
  } else {
    steps.push({ label: 'ריבית', value: inc.interest, kind: 'delta', refKey: 'interest' });
    steps.push({ label: 'פחת והפחתות', value: inc.da, kind: 'delta', refKey: 'da' });
    steps.push({ label: 'EBITDA', value: ni + inc.taxes + inc.interest + inc.da, kind: 'total', refKey: 'ebitda' });
  }
  return steps.filter((x) => x.kind === 'total' || Math.abs(x.value) >= 0.05);
}

/** המרחק בין תרחיש הבסיס לשמרני ולאופטימי, למניעים שנזרעים מההיסטוריה. */
const SPREAD: Partial<Record<DriverKey, number>> = { revenueGrowth: 0.03, ebitdaGrowth: 0.05, targetEbitdaMargin: 0.03 };

const round = (v: number, step = 0.001) => Math.round(v / step) * step;

/**
 * מה הדוחות אומרים על כל מניע: קצב צמיחה שנתי ממוצע על פני השנים שיש, מרווח EBITDA ממוצע בשלוש השנים האחרונות,
 * והשקעות, פחת ומס כשיעור מהשנה האחרונה. מניע שאין לו בסיס בנתונים פשוט לא מוחזר.
 */
export function historicalDrivers(st: Statements): Partial<Record<DriverKey, number>> {
  const out: Partial<Record<DriverKey, number>> = {};
  const cagr = (vals: (number | null | undefined)[]) => {
    const v = vals.filter((x): x is number => x != null);
    if (v.length < 2 || !(v[0] > 0) || !(v[v.length - 1] > 0)) return null;
    return Math.pow(v[v.length - 1] / v[0], 1 / (v.length - 1)) - 1;
  };
  const h = st.history ?? [];
  const g = cagr(h.map((r) => r.revenue));
  if (g != null) out.revenueGrowth = round(g);
  const eg = cagr(h.map((r) => r.ebitda));
  if (eg != null) out.ebitdaGrowth = round(eg);
  const margins = h.slice(-3).flatMap((r) => (r.ebitda != null && r.revenue && r.revenue > 0 ? [r.ebitda / r.revenue] : []));
  if (margins.length) out.targetEbitdaMargin = round(margins.reduce((a, b) => a + b, 0) / margins.length);
  const rev = st.income.revenue;
  if (rev > 0) {
    if (st.cashflow && st.cashflow.capex > 0) out.capexPct = round(st.cashflow.capex / rev);
    if (st.income.da != null && st.income.da > 0) out.daPct = round(st.income.da / rev);
  }
  const pretax = (st.income.profit ?? st.income.netIncome) + st.income.taxes;
  if (pretax > 0 && st.income.taxes > 0 && st.income.taxes / pretax < 0.6) out.taxRate = round(st.income.taxes / pretax);
  return out;
}

/** טווח הצמיחה שנזרע לתרחיש הבסיס. קצב חריג בעבר אינו תחזית סבירה לשנים הבאות, ולכן הוא מרוסן לטווח הזה. */
export const GROWTH_SEED_RANGE: [number, number] = [-0.1, 0.15];

/**
 * הערך שנזרע לתרחיש הבסיס מתוך הנתון ההיסטורי. יחסים מבניים (מרווח, השקעות, פחת, מס) נלקחים כמות שהם.
 * קצבי צמיחה מרוסנים לטווח סביר; הנתון ההיסטורי המלא ממשיך להופיע כראיה ואפשר לאמץ אותו ידנית.
 */
export function seedFromHistory(key: DriverKey, historical: number): number {
  if (key !== 'revenueGrowth' && key !== 'ebitdaGrowth') return historical;
  return Math.min(GROWTH_SEED_RANGE[1], Math.max(GROWTH_SEED_RANGE[0], historical));
}
