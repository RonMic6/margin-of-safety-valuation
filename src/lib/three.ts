import { evAt, revenueAfter } from './core';
import { marketShares, solveDilution } from './dilution';
import { SEED_MODEL, marketFacts, solveGrowth } from './market';
import { seedFromHistory } from './statements';
import type { CompanyData } from './types';

// שלוש ההערכות של כל חברה, על אותה משוואה ועם אותו גשר לבעלי המניות, כדי שההשוואה ביניהן תהיה אמיתית:
// 1. מה השוק מתמחר במחיר הנוכחי. 2. מה השווי לפי הדוחות (הצמיחה והמרווח שהיו). 3. מה השווי לפי תחזיות ההנהלה.

export interface CaseResult {
  key: 'market' | 'financials' | 'management' | 'mine';
  status: 'ok' | 'missing';
  perShare: number | null;
  ev: number | null;
  growth: number | null;
  margin: number | null;
  multiple: number | null; // שווי פעילות חלקי ה‑EBITDA של היום, לפי בסיס הרווח של ההערכה
  baseEbitda: number | null;
  forecastEbitda?: number | null; // ה‑EBITDA שההנהלה צופה, מיליוני דולר: היעד שנתנה, או המרווח שלה כפול ההכנסות הצפויות
  forecastYear?: number | null;
  forwardMultiple?: number | null; // שווי פעילות חלקי ה‑EBITDA החזוי: המכפיל שההנחות מצדיקות
  marketForwardMultiple?: number | null; // שווי הפעילות שהשוק משלם היום, חלקי אותו EBITDA חזוי
  adjusted?: boolean; // המשתמש שינה את הנחות ההנהלה
  growthPath?: number[]; // צמיחה שנה אחר שנה; growth היא הצמיחה שאחריה
  /** מאיפה כל הנחה: ההנהלה אמרה, המודל הציע מתוך השיחה, או שנלקחה מהדוחות. */
  origins?: { growth: Origin; margin: Origin; capex?: Origin };
  capexPath?: number[]; // השקעות הוניות לפי שנים, מיליוני דולר, כפי שנכנסו לחישוב
  afterDa?: boolean; // מדד הרווח הוא רווח תפעולי (אחרי פחת) ולא EBITDA
  note: string;
}

export type Origin = 'stated' | 'proposed' | 'statements' | 'mine';

export interface ThreeValuations {
  market: CaseResult;
  financials: CaseResult;
  management: CaseResult;
  mine: CaseResult | null; // לפי ההנחות שהמשתמש שמר, אם שמר
  requiredReturn: number;
  years: number;
  baseEnd: string;
  trailing: boolean;
}

/** הגשר שמשמש את שלוש ההערכות: זה שהוזן עם תרחיש ההנהלה אם קיים (כי הוא מותאם למדד הרווח ומעודכן לרבעון האחרון), אחרת מפת הערך. */
const bridgeItems = (data: CompanyData): { category: string; value: number }[] => data.managementCase?.bridge ?? data.valueMap;
const sumOf = (data: CompanyData, category: string) => bridgeItems(data).filter((v) => v.category === category).reduce((s, v) => s + v.value, 0);

/** שווי פעילות → ערך למניה, דרך אותו גשר ואותו מנוע דילול שבהערכה של המשתמש. */
export function perShareFromEv(data: CompanyData, ev: number): number | null {
  if (!Number.isFinite(ev)) return null;
  const equity = ev + sumOf(data, 'nonOperating') + sumOf(data, 'equityMethod') - sumOf(data, 'liability');
  const m = data.dilutionModel;
  if (m && m.baseShares > 0) return solveDilution(m, equity).perShare;
  return data.market.dilutedShares > 0 ? equity / data.market.dilutedShares : null;
}

/** שווי הפעילות שהשוק משלם: שווי שוק בדילול מלא, ועוד התביעות שקודמות לבעלי המניות, פחות נכסים שאינם חלק מהפעילות. */
export function marketEnterpriseValue(data: CompanyData): number | null {
  const cap = data.market.price * marketShares(data);
  return cap > 0 ? cap + sumOf(data, 'liability') - sumOf(data, 'nonOperating') - sumOf(data, 'equityMethod') : null;
}

const missing = (key: CaseResult['key'], note: string): CaseResult => ({
  key, status: 'missing', perShare: null, ev: null, growth: null, margin: null, multiple: null, baseEbitda: null, note,
});

/** adjust: הנחות שהמשתמש מציב במקום אלה של ההנהלה (צמיחה ומרווח), כדי לראות מה קורה למחיר אם היא תפספס. */
export function threeValuations(data: CompanyData, adjust?: { growth?: number; margin?: number; growthPath?: number[] }): ThreeValuations | null {
  const { years, requiredReturn, terminalGrowth } = SEED_MODEL;
  const facts = marketFacts(data, years, requiredReturn, terminalGrowth);
  if (!facts) return null;
  const { model, normalMargin, historicalGrowth } = facts;
  const multipleOf = (ev: number, ebitda: number) => (ebitda > 0 && Number.isFinite(ev) ? ev / ebitda : null);

  // ---- 2. לפי הדוחות: הצמיחה והמרווח שהיו בפועל ----
  const gHist = seedFromHistory('revenueGrowth', historicalGrowth ?? 0);
  const evFin = evAt(model, gHist, normalMargin);
  const restrained = historicalGrowth != null && gHist !== historicalGrowth;
  const financials: CaseResult = {
    key: 'financials',
    status: 'ok',
    ev: evFin,
    perShare: perShareFromEv(data, evFin),
    growth: gHist,
    margin: normalMargin,
    multiple: multipleOf(evFin, model.ebitda),
    baseEbitda: model.ebitda,
    note: historicalGrowth == null
      ? 'אין מספיק שנים לחישוב צמיחה היסטורית, ולכן הונחה צמיחה אפס.'
      : restrained
        ? `הצמיחה בפועל הייתה ${(historicalGrowth * 100).toFixed(0)}% בשנה. היא רוסנה, כי קצב כזה אינו נמשך עשור.`
        : 'הצמיחה השנתית הממוצעת של ההכנסות, והמרווח הממוצע בשלוש השנים האחרונות.',
  };

  // ---- 1. השוק: המחיר עצמו, ומה שהוא מגלם ----
  const evMkt = marketEnterpriseValue(data);
  const market: CaseResult =
    evMkt == null
      ? missing('market', 'חסר מחיר שוק.')
      : {
          key: 'market',
          status: 'ok',
          ev: evMkt,
          perShare: data.market.price,
          growth: normalMargin > 0.02 ? solveGrowth((g, x) => evAt(model, g, x), evMkt, normalMargin) : null,
          margin: normalMargin,
          multiple: multipleOf(evMkt, model.ebitda),
          baseEbitda: model.ebitda,
          note: normalMargin > 0.02 ? 'הצמיחה שהמחיר מגלם, במרווח של השנים האחרונות.' : 'החברה לא רווחית לפי הדוחות, ולכן המחיר נשען על שיפור עתידי.',
        };

  // ---- 3. לפי ההנהלה: התחזיות והיעדים שלה ----
  const mc = data.managementCase;
  const cleanPath = (p?: number[]) => (p ?? []).filter((x) => Number.isFinite(x)).slice(0, years);
  let management: CaseResult;
  if (!mc && adjust) {
    // אין תרחיש הנהלה: ההנחות של המשתמש מוצבות על בסיס הדוחות
    const g = adjust.growth ?? gHist;
    const margin = adjust.margin ?? normalMargin;
    const path = cleanPath(adjust.growthPath);
    const ev = evAt({ ...model, growthPath: path }, g, margin);
    management = { key: 'management', status: 'ok', ev, perShare: perShareFromEv(data, ev), growth: g, margin, multiple: multipleOf(ev, model.ebitda), baseEbitda: model.ebitda, adjusted: true, growthPath: path, note: '' };
  } else if (!mc) {
    management = missing('management', (data.requests ?? []).some((r) => r.status === 'queued' || r.status === 'running') ? 'הריצה בתהליך. התוצאה תופיע כאן לבד כשהיא תסתיים.' : 'שיחת המשקיעים והמצגת עדיין לא נקראו. כדי לקרוא אותן, לחץ "ריצה מלאה" למעלה.');
  } else {
    // מדד שהוא רווח תפעולי (אחרי פחת) מטופל אחרת מ‑EBITDA: הפחת מוחזר בחישוב התזרים, והבסיס הוא הרווח התפעולי של היום
    // בלי סימון מפורש: מדד שהמילה EBITDA מופיעה בשמו הוא לפני פחת, גם אם השם מזכיר רווח תפעולי בהסבר
    const afterDa = mc.afterDepreciation ?? (!/EBITDA/i.test(mc.measure) && /operating (income|profit|margin)|EBIT|רווח תפעולי/i.test(mc.measure));
    const base = mc.baseEbitda ?? (afterDa ? model.ebitda - model.daPct * model.revenue : model.ebitda);
    // סדר העדיפות לכל הנחה: מה שההנהלה אמרה, אחריו מה שהמודל הציע מתוך השיחה, ורק בסוף מה שעולה מהדוחות
    const pr = mc.proposed;
    const statedPath = (mc.growthPath?.length ?? 0) > 0;
    const path = cleanPath(adjust ? adjust.growthPath : statedPath ? mc.growthPath : pr?.growthPath);
    const g = adjust?.growth ?? mc.revenueGrowth ?? pr?.longTermGrowth ?? gHist;
    const growthOrigin: Origin = adjust ? 'mine' : statedPath || mc.revenueGrowth != null ? 'stated' : pr && (pr.growthPath.length > 0 || pr.longTermGrowth != null) ? 'proposed' : 'statements';
    const marginOrigin: Origin = adjust ? 'mine' : mc.targetMargin != null || mc.targetEbitda != null ? 'stated' : pr?.targetMargin != null ? 'proposed' : 'statements';
    const fy = data.statements?.source.fy ?? new Date().getFullYear();
    // כמה שנים מסוף תקופת הבסיס ועד סוף שנת היעד
    const fye = data.statements?.source.fiscalYearEnd ?? `${fy}-12-31`;
    const baseYear = Number(facts.baseEnd.slice(0, 4));
    const toTarget = mc.targetYear != null ? mc.targetYear - baseYear + (Date.parse(`${baseYear}${fye.slice(4)}`) - Date.parse(facts.baseEnd)) / (365.25 * 86400000) : null;
    const ramp = toTarget != null ? Math.max(1, toTarget) : years;
    // השקעות: מה שההנהלה נקבה בו, ואחריו מה שהמודל הציע. הסכומים מתורגמים לשיעור מההכנסות לפי מסלול ההכנסות של ההנהלה,
    // כך שגם כשהמשתמש משנה את הצמיחה, ההשקעות נשארות באותו יחס להכנסות
    const mgmtPath = cleanPath(statedPath ? mc.growthPath : pr?.growthPath);
    const mgmtG = mc.revenueGrowth ?? pr?.longTermGrowth ?? gHist;
    const statedCapex = (mc.capexPath ?? []).filter((x) => Number.isFinite(x));
    const capexDollars = [...statedCapex, ...(pr?.capexPath ?? []).slice(statedCapex.length)].slice(0, years);
    const capexPctPath = capexDollars.map((c, i) => c / revenueAfter({ revenue: model.revenue, growthPath: mgmtPath }, mgmtG, i + 1));
    // "ההנהלה אמרה" רק כשכל השנים שבמסלול הן שלה; מסלול שרובו הצעה מסומן כהצעה
    const capexOrigin: Origin | undefined = !capexDollars.length ? undefined : statedCapex.length >= capexDollars.length ? 'stated' : 'proposed';
    const maintenancePct = pr?.matureCapexPct ?? model.maintenancePct;
    const m = { ...model, ebitda: base, marginRampYears: ramp, growthPath: path, capexPctPath, maintenancePct, profitAfterDa: afterDa };
    const targetRevenue = revenueAfter(m, g, toTarget != null ? Math.max(0, toTarget) : ramp);
    // יעד בדולרים מתורגם למרווח: היעד חלקי ההכנסות הצפויות בשנת היעד
    const margin = adjust?.margin ?? mc.targetMargin ?? (mc.targetEbitda != null ? mc.targetEbitda / targetRevenue : (pr?.targetMargin ?? normalMargin));
    const forecastEbitda = adjust || mc.targetEbitda == null ? margin * targetRevenue : mc.targetEbitda;
    const evMgmt = evAt(m, g, margin);
    const gave = { growth: mc.revenueGrowth != null || (mc.growthPath?.length ?? 0) > 0, profit: mc.targetMargin != null || mc.targetEbitda != null };
    management = {
      key: 'management',
      status: 'ok',
      ev: evMgmt,
      perShare: perShareFromEv(data, evMgmt),
      growth: g,
      margin,
      multiple: multipleOf(evMgmt, base),
      baseEbitda: base,
      growthPath: path,
      origins: { growth: growthOrigin, margin: marginOrigin, capex: capexOrigin },
      capexPath: capexDollars,
      afterDa,
      // EBITDA חזוי מוצג רק כשההנהלה נקבה בשנת יעד; בלי שנה אין למספר הזה משמעות
      ...(mc.targetYear != null
        ? { forecastEbitda, forecastYear: mc.targetYear, forwardMultiple: multipleOf(evMgmt, forecastEbitda), marketForwardMultiple: evMkt != null ? multipleOf(evMkt, forecastEbitda) : null }
        : {}),
      adjusted: !!adjust,
      note: adjust ? 'לפי ההנחות שהצבת, לא לפי תחזית ההנהלה.' : [
        mc.measure ? `לפי ${mc.measure}.` : '',
        growthOrigin === 'statements' && marginOrigin === 'statements' ? 'ההנהלה לא נתנה תחזית מספרית לצמיחה או לרווח, ואין הצעת הנחות מהשיחה, ולכן ההערכה הזו נשענת על הדוחות ואינה מוסיפה מידע.' : '',
        growthOrigin === 'proposed' ? 'ההנהלה לא נקבה במספר לצמיחה. הצמיחה כאן היא הצעה של Opus מתוך השיחה, לא דברי ההנהלה.' : '',
        growthOrigin === 'statements' && marginOrigin !== 'statements' ? 'ההנהלה לא נתנה תחזית צמיחה, ולכן הונחה הצמיחה שמהדוחות.' : '',
        marginOrigin === 'proposed' ? 'ההנהלה לא נקבה ביעד רווח. המרווח כאן הוא הצעה של Opus מתוך השיחה.' : '',
        marginOrigin === 'statements' && growthOrigin !== 'statements' ? 'ההנהלה לא נתנה יעד רווח, ולכן הונח המרווח שמהדוחות.' : '',
        growthOrigin === 'stated' && path.length > 0 && mc.revenueGrowth == null ? (pr?.longTermGrowth != null ? 'אחרי השנים שההנהלה התייחסה אליהן, הצמיחה היא הצעה של Opus.' : 'אחרי השנים שההנהלה התייחסה אליהן הונחה הצמיחה שמהדוחות.') : '',
        mc.targetEbitda != null && mc.targetMargin == null ? `יעד של ${mc.targetEbitda.toLocaleString('en-US')} מיליון דולר${mc.targetYear ? ` ב‑${mc.targetYear}` : ''}.` : '',
      ].filter(Boolean).join(' '),
    };
  }

  // ---- 4. לפי ההנחות של המשתמש: אותו חישוב כמו של ההנהלה, עם הצמיחה והמרווח שהוא קבע ----
  const own = !adjust && data.myCase ? threeValuations(data, data.myCase)?.management : null;
  const mine: CaseResult | null = own ? { ...own, key: 'mine', note: mc ? 'אותו בסיס ואותו לוח זמנים כמו של ההנהלה, עם הצמיחה והמרווח שקבעת.' : 'על בסיס הדוחות, עם הצמיחה והמרווח שקבעת.' } : null;

  return { market, financials, management, mine, requiredReturn, years, baseEnd: facts.baseEnd, trailing: facts.trailing };
}
