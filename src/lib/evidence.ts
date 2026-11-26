// בדיקת דיוק בקוד, בלי מודל: כל מספר בתחזית ההנהלה חייב להישען על ציטוטים מהמקור שצורפו לו.
// מספר שלא נמצא בציטוטים מתאפס, ולכן לא נכנס להערכה. כך טעות קריאה או השלמה מהזיכרון נעצרת לפני שהיא משפיעה על השווי.
// מותר: המספר עצמו (גם ביחידות אחרות), אמצע של טווח שמצוטט, סכום של רבעונים שכל אחד מהם מצוטט,
// וצמיחה שנובעת משני מספרי הכנסות מצוטטים. אסור: כל מספר אחר.

export interface Evidence {
  field: string;
  quote: string;
  url?: string;
  parts?: number[];
}

const FIELDS = ['revenueGrowth', 'targetMargin', 'targetEbitda', 'baseEbitda'] as const;
const LABEL: Record<string, string> = {
  revenueGrowth: 'צמיחה לטווח ארוך',
  growthPath: 'צמיחה לפי שנים',
  capexPath: 'השקעות הוניות לפי שנים',
  targetMargin: 'יעד מרווח',
  targetEbitda: 'יעד רווח בדולרים',
  baseEbitda: 'בסיס הרווח ל‑12 החודשים האחרונים',
};

/** כל המספרים שכתובים בטקסט, כולל 1,234.5. */
export function numbersIn(text: string): number[] {
  return [...text.matchAll(/\d[\d,]*(?:\.\d+)?/g)].map((m) => Number(m[0].replace(/,/g, ''))).filter((n) => Number.isFinite(n));
}

const close = (a: number, b: number) => Math.abs(a - b) <= Math.max(Math.abs(b) * 0.011, 1e-9);
/** אותו מספר ביחידות שונות: 0.34 מול 34%, 225,000 (מיליונים) מול 225 מיליארד. */
const sameAs = (v: number, n: number) => close(v, n) || close(v, n / 100) || close(v, n * 1000) || close(v, n / 1000) || close(v, n / 1e6);

/** האם הערך מופיע בטקסט, כמספר עצמו או כאמצע של טווח שכתוב בו. */
export function appearsIn(value: number, text: string): boolean {
  const v = Math.abs(value);
  const ns = numbersIn(text);
  if (ns.some((n) => sameAs(v, n))) return true;
  return ns.some((a, i) => ns.some((b, j) => i < j && a !== b && sameAs(v, (a + b) / 2)));
}

/** צמיחה שנובעת משני מספרי הכנסות שבטקסט (90 מול 67.2), או מאמצע של טווח מול מספר בסיס (72 עד 82 מול 39.1). */
function impliedBy(value: number, text: string): boolean {
  const ns = [...new Set(numbersIn(text).filter((n) => n > 0))];
  const tops = [...ns, ...ns.flatMap((a, i) => ns.slice(i + 1).map((b) => (a + b) / 2))];
  return tops.some((t) => ns.some((b) => t !== b && close(value, t / b - 1)));
}

function supported(field: string, value: number, evidence: Evidence[]): boolean {
  const mine = evidence.filter((e) => e.field === field && typeof e.quote === 'string');
  if (!mine.length) return false;
  // כל הציטוטים של השדה נבדקים יחד: סכום של ארבעה רבעונים מגיע בדרך כלל מארבע הודעות שונות
  const text = mine.map((e) => e.quote).join(' | ');
  if (appearsIn(value, text)) return true;
  if ((field === 'growthPath' || field === 'revenueGrowth') && impliedBy(value, text)) return true;
  const parts = mine.flatMap((e) => e.parts ?? []).filter((p) => typeof p === 'number');
  return parts.length > 1 && parts.every((p) => appearsIn(p, text)) && close(value, parts.reduce((a, b) => a + b, 0));
}

export function checkEvidence(body: Record<string, unknown>, evidence: Evidence[]): { body: Record<string, unknown>; rejected: string[] } {
  const out: Record<string, unknown> = { ...body };
  const rejected: string[] = [];
  for (const f of FIELDS) {
    const v = out[f];
    if (typeof v === 'number' && !supported(f, v, evidence)) {
      out[f] = null;
      rejected.push(`${LABEL[f]} (${v}), כי המספר לא נמצא בציטוטים מהמקור.`);
    }
  }
  if (Array.isArray(out.growthPath) && out.growthPath.length) {
    const path = out.growthPath.filter((x): x is number => typeof x === 'number');
    // המסלול נקטע בשנה הראשונה שאין לה ביסוס, כי שנים מאוחרות נשענות על הקודמות
    const firstBad = path.findIndex((x) => !supported('growthPath', x, evidence));
    if (firstBad >= 0) {
      out.growthPath = path.slice(0, firstBad);
      rejected.push(`${LABEL.growthPath} מהשנה ה‑${firstBad + 1} (${path.slice(firstBad).join(', ')}), כי המספר לא נמצא בציטוטים מהמקור.`);
    }
  }
  if (Array.isArray(out.capexPath) && out.capexPath.length) {
    const path = out.capexPath.filter((x): x is number => typeof x === 'number');
    const firstBad = path.findIndex((x) => !supported('capexPath', x, evidence));
    if (firstBad >= 0) {
      out.capexPath = path.slice(0, firstBad);
      rejected.push(`${LABEL.capexPath} מהשנה ה‑${firstBad + 1} (${path.slice(firstBad).join(', ')}), כי המספר לא נמצא בציטוטים מהמקור.`);
    }
  }
  // בלי יעד רווח אין משמעות לשנת היעד
  if (out.targetMargin == null && out.targetEbitda == null) out.targetYear = null;
  return { body: out, rejected };
}
