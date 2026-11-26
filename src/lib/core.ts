// ליבת ההערכה: משוואה אחת שממנה נגזרים גם הערך, גם המכפיל המוצדק וגם מה שהשוק מגלם.
// הקובץ אינו תלוי בשום קובץ אחר, כדי שכל שאר החלקים יוכלו להישען עליו.

export interface CoreModel {
  revenue: number;
  ebitda: number;
  daPct: number; // פחת כשיעור מההכנסות היום
  capexPct: number; // השקעות כשיעור מההכנסות היום
  maintenancePct: number; // רמת ההשקעות והפחת בסוף התקופה, כשהעסק בשל
  taxRate: number;
  years: number;
  requiredReturn: number;
  terminalGrowth: number;
  /** תוך כמה שנים המרווח מגיע ליעד. אחרי זה הוא נשאר ברמת היעד. ברירת המחדל: כל תקופת התחזית. */
  marginRampYears?: number;
  /** צמיחה שנה אחר שנה מהשנה הקרובה. בשנים שאחרי סוף המסלול חלה הצמיחה הרגילה. */
  growthPath?: number[];
  /** השקעות הוניות כשיעור מההכנסות, שנה אחר שנה מהשנה הקרובה. אחרי סוף המסלול הן יורדות בהדרגה לרמה של עסק בשל. */
  capexPctPath?: number[];
  /**
   * true כשמדד הרווח הוא רווח תפעולי, כלומר אחרי פחת והפחתות (ולא EBITDA). אז הפחת מוחזר לפני שמפחיתים את ההשקעות,
   * אחרת עלות ההשקעות נספרת פעמיים: פעם כפחת בתוך המדד ופעם כהשקעה הונית.
   */
  profitAfterDa?: boolean;
}

/** ההכנסות אחרי מספר שנים (גם לא שלם), לפי מסלול הצמיחה ואחריו הצמיחה הרגילה. */
export function revenueAfter(m: Pick<CoreModel, 'revenue' | 'growthPath'>, growth: number, years: number): number {
  let revenue = m.revenue;
  const whole = Math.floor(years);
  for (let t = 1; t <= whole; t++) revenue *= 1 + (m.growthPath?.[t - 1] ?? growth);
  return revenue * Math.pow(1 + (m.growthPath?.[whole] ?? growth), years - whole);
}

/** רמת ההשקעות של עסק בשל, כשיעור מההכנסות: לא יותר מזה. חברה שמשקיעה היום יותר נמצאת בשלב בנייה. */
export const MATURE_REINVESTMENT_CAP = 0.15;

/**
 * שווי הפעילות שנובע מצמיחת הכנסות ומרווח EBITDA נתונים, בהיוון לפי התשואה הנדרשת.
 * המרווח נע בהדרגה מהמרווח של היום אל היעד. גם ההשקעות והפחת נעים בהדרגה מהרמה של היום אל רמה של עסק בשל,
 * כדי שחברה בשלב בנייה (שמשקיעה היום יותר ממה שהיא מכניסה) לא תיחשב כמי ששורפת מזומן לנצח.
 */
export function evAt(m: CoreModel, growth: number, margin: number): number {
  if (!(m.requiredReturn > m.terminalGrowth) || !(m.revenue > 0)) return NaN;
  const n = Math.max(1, Math.round(m.years));
  const margin0 = Math.max(-1, m.ebitda / m.revenue);
  const ramp = Math.max(1, Math.min(n, m.marginRampYears ?? n));
  let revenue = m.revenue;
  let ev = 0;
  let fcf = 0;
  for (let t = 1; t <= n; t++) {
    const k = t / n;
    revenue *= 1 + (m.growthPath?.[t - 1] ?? growth);
    const profit = revenue * (margin0 + (margin - margin0) * Math.min(1, t / ramp));
    const da = revenue * (m.daPct + (m.maintenancePct - m.daPct) * k);
    const ebitda = m.profitAfterDa ? profit + da : profit;
    // בלי מסלול: ירידה הדרגתית מהרמה של היום לרמת בשלות לאורך כל התקופה. עם מסלול: לפי המסלול, ואחריו ירידה הדרגתית מהשנה האחרונה שבו
    const cp = m.capexPctPath ?? [];
    const capexPct = t <= cp.length ? cp[t - 1] : cp.length ? cp[cp.length - 1] + (m.maintenancePct - cp[cp.length - 1]) * ((t - cp.length) / Math.max(1, n - cp.length)) : m.capexPct + (m.maintenancePct - m.capexPct) * k;
    const capex = revenue * capexPct;
    fcf = ebitda - Math.max(0, m.taxRate * (ebitda - da)) - capex;
    ev += fcf / Math.pow(1 + m.requiredReturn, t);
  }
  return ev + (fcf * (1 + m.terminalGrowth)) / (m.requiredReturn - m.terminalGrowth) / Math.pow(1 + m.requiredReturn, n);
}
