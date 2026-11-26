import { type CoreModel, MATURE_REINVESTMENT_CAP, evAt } from './core';
import { runDcf } from './engines/dcf';
import { solveFor } from './implied';
import { historicalDrivers, seedFromHistory } from './statements';
import type { CompanyData } from './types';
import { scenarioValues } from './valuation';

// מה השוק מתמחר, והמכפיל שמתאים לכל קצב צמיחה.
// העיקרון: אותה משוואה נותנת את הערך (עם ההנחות של המשתמש) ואת ציפיות השוק (פתרון הפוך מהמחיר).
// לכן אם ההנחות של המשתמש נמצאות מעל קו המחיר, הערך שלו בהכרח גבוה מהמחיר.

export type MarketModel = CoreModel;
export { evAt };

/** שווי הפעילות כפונקציה של צמיחה ומרווח, כששאר ההנחות קבועות. */
export type EvFn = (growth: number, margin: number) => number;

export interface MarketFacts {
  model: MarketModel;
  historicalGrowth: number | null;
  normalMargin: number; // מרווח EBITDA ממוצע בשלוש השנים האחרונות, או של השנה האחרונה
  currentMargin: number;
  baseEnd: string; // סוף התקופה שעליה נשען הבסיס: הרבעון האחרון, או סוף השנה אם אין נתוני רבעון
  trailing: boolean; // true כשהבסיס הוא 12 החודשים האחרונים ולא השנה המלאה האחרונה
}

/** בונה את מודל השוק מהדוחות. מחזיר null כשאין דוחות או שאין הכנסות. */
export function marketFacts(data: CompanyData, years: number, requiredReturn: number, terminalGrowth: number): MarketFacts | null {
  const st = data.statements;
  if (!st || !(st.income.revenue > 0)) return null;
  const h = historicalDrivers(st);
  // הבסיס הוא 12 החודשים האחרונים כשיש דוח רבעוני מאוחר מהשנתי; אחרת השנה המלאה האחרונה
  const trailing = !!st.ttm && st.ttm.revenue > 0 && st.ttm.ebitda != null;
  const revenue = trailing ? st.ttm!.revenue : st.income.revenue;
  const ebitda = trailing ? st.ttm!.ebitda! : (st.income.ebitda ?? data.base.ebitda);
  const currentMargin = ebitda / revenue;
  const capexPct = h.capexPct ?? 0.04;
  const daPct = h.daPct ?? capexPct;
  return {
    model: {
      revenue, ebitda, daPct, capexPct,
      maintenancePct: Math.min(daPct, MATURE_REINVESTMENT_CAP),
      taxRate: h.taxRate ?? 0.21, years, requiredReturn, terminalGrowth,
    },
    historicalGrowth: h.revenueGrowth ?? null,
    normalMargin: h.targetEbitdaMargin ?? currentMargin,
    currentMargin,
    baseEnd: trailing ? st.ttm!.end : st.source.fiscalYearEnd,
    trailing,
  };
}

export interface ActiveModel extends MarketFacts {
  fn: EvFn;
  /** true כשהמודל הוא מנוע ה‑DCF של המשתמש עצמו, עם ההנחות שלו. אז הערך והשוק נמדדים על אותה משוואה בדיוק. */
  own: boolean;
  myGrowth: number | null;
  myMargin: number | null;
  requiredReturn: number;
  years: number;
}

/**
 * המודל שלפיו נמדדים גם הערך וגם השוק. בחברה שמוערכת ב‑DCF זה המנוע של המשתמש עם תרחיש הבסיס שלו;
 * בכל חברה אחרת זה מודל כללי שנשען על הדוחות ועל התשואה הנדרשת שנבחרה.
 */
export function activeModel(data: CompanyData, years: number, requiredReturn: number, terminalGrowth: number): ActiveModel | null {
  const facts = marketFacts(data, years, requiredReturn, terminalGrowth);
  if (!facts) return null;
  if (data.engine === 'dcf') {
    const b = scenarioValues(data, 'base');
    const fn: EvFn = (growth, margin) =>
      runDcf({
        baseRevenue: data.base.revenue,
        baseEbitda: data.base.ebitda,
        years: data.horizonYears,
        revenueGrowth: growth,
        targetEbitdaMargin: margin,
        daPct: b.daPct ?? 0,
        capexPct: b.capexPct ?? 0,
        nwcPct: b.nwcPct ?? 0,
        taxRate: b.taxRate ?? 0,
        wacc: b.wacc ?? 0,
        terminalGrowth: b.terminalGrowth ?? 0,
      }).ev;
    return { ...facts, fn, own: true, myGrowth: b.revenueGrowth ?? null, myMargin: b.targetEbitdaMargin ?? null, requiredReturn: b.wacc ?? requiredReturn, years: data.horizonYears };
  }
  return { ...facts, fn: (g, m) => evAt(facts.model, g, m), own: false, myGrowth: null, myMargin: null, requiredReturn, years };
}

/** הצמיחה שמצדיקה שווי פעילות נתון, בהינתן מרווח. null כשאין צמיחה סבירה כזו. */
export function solveGrowth(fn: EvFn, ev: number, margin: number): number | null {
  return solveFor((g) => fn(g, margin), ev, -0.3, 0.8);
}

/** המרווח שמצדיק שווי פעילות נתון, בהינתן צמיחה. */
export function solveMargin(fn: EvFn, ev: number, growth: number): number | null {
  return solveFor((x) => fn(growth, x), ev, -0.3, 0.95);
}

/** קו המחיר: כל הצירופים של צמיחה ומרווח שמצדיקים בדיוק את שווי הפעילות של היום. */
export function priceLine(fn: EvFn, ev: number, gMin: number, gMax: number, steps = 60): { growth: number; margin: number }[] {
  const out: { growth: number; margin: number }[] = [];
  for (let i = 0; i <= steps; i++) {
    const growth = gMin + ((gMax - gMin) * i) / steps;
    const margin = solveMargin(fn, ev, growth);
    if (margin != null) out.push({ growth, margin });
  }
  return out;
}

/**
 * עקומת המכפיל: לכל קצב צמיחה, המכפיל על ה‑EBITDA של היום שמוצדק לשלם, בהינתן מרווח ותשואה נדרשת.
 * העקומה קמורה: כל נקודת צמיחה נוספת שווה יותר מקודמתה, כי הצמיחה מצטברת שנה על שנה.
 */
export function multipleCurve(fn: EvFn, ebitda0: number, margin: number, gMin: number, gMax: number, steps = 50): { growth: number; multiple: number }[] {
  if (!(ebitda0 > 0)) return [];
  const out: { growth: number; multiple: number }[] = [];
  for (let i = 0; i <= steps; i++) {
    const growth = gMin + ((gMax - gMin) * i) / steps;
    const ev = fn(growth, margin);
    if (Number.isFinite(ev)) out.push({ growth, multiple: ev / ebitda0 });
  }
  return out;
}

/** מרווחי היעד שמוצגים בטבלת הצירופים: סביב המרווח הרגיל, או סולם קבוע לחברה שעדיין לא רווחית. */
export function marginLadder(normalMargin: number): number[] {
  if (normalMargin < 0.1) return [0.15, 0.25, 0.35, 0.45];
  const base = Math.round(normalMargin * 100) / 100;
  return [base - 0.05, base, base + 0.05, base + 0.1].filter((x) => x > 0 && x < 0.95);
}

// שמות קודמים, נשארים לתאימות
export const impliedGrowthAt = (m: MarketModel, ev: number, margin: number) => solveGrowth((g, x) => evAt(m, g, x), ev, margin);
export const impliedMarginAt = (m: MarketModel, ev: number, growth: number) => solveMargin((g, x) => evAt(m, g, x), ev, growth);
export const frontier = (m: MarketModel, ev: number, gMin: number, gMax: number, steps = 60) => priceLine((g, x) => evAt(m, g, x), ev, gMin, gMax, steps);

/** הנחות המודל הכללי שממנו נגזר מכפיל התחלתי לחברה שמוערכת במכפיל. */
export const SEED_MODEL = { years: 10, requiredReturn: 0.1, terminalGrowth: 0.025 };

/**
 * במנוע המכפיל, המכפיל אינו מספר שרירותי: הוא נגזר מהצמיחה ומהמרווח שבדוחות, דרך אותה משוואה.
 * תרחיש שעדיין עומד על ברירת המחדל (או על ערך שנזרע קודם) מקבל את המכפיל הנגזר; תרחיש שהמשתמש שינה לא נדרס.
 * המכפיל הנגזר נשמר גם כראיה ליד ההנחה.
 */
export function seedMultiple(data: CompanyData): CompanyData {
  const facts = marketFacts(data, SEED_MODEL.years, SEED_MODEL.requiredReturn, SEED_MODEL.terminalGrowth);
  const driver = data.drivers.find((d) => d.key === 'multiple');
  if (!facts || !driver || !(facts.model.ebitda > 0) || !(facts.normalMargin > 0)) return data;
  const g0 = seedFromHistory('revenueGrowth', facts.historicalGrowth ?? 0.05);
  const forward = facts.model.ebitda * (1 + (data.drivers.find((d) => d.key === 'ebitdaGrowth')?.scenarios.base ?? 0));
  // המנוע מכפיל את ה‑EBITDA של השנה הבאה, ולכן המכפיל הנגזר מחושב עליו
  const at = (g: number) => Math.round((evAt(facts.model, g, facts.normalMargin) / forward) * 10) / 10;
  const justified = at(g0);
  if (!Number.isFinite(justified) || justified <= 0) return data;
  const defaults = { bear: 8, base: 10, bull: 12 };
  const untouched =
    (driver.scenarios.bear === defaults.bear && driver.scenarios.base === defaults.base && driver.scenarios.bull === defaults.bull) ||
    (driver.historical != null && driver.scenarios.base === driver.historical);
  return {
    ...data,
    drivers: data.drivers.map((d) =>
      d.key === 'multiple'
        ? { ...d, historical: justified, scenarios: untouched ? { bear: Math.max(1, at(g0 - 0.03)), base: justified, bull: at(g0 + 0.03) } : d.scenarios }
        : d,
    ),
  };
}
