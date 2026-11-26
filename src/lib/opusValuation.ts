import { z } from 'zod';

// הערכת שווי ש‑Opus עושה לבד, בשיטה שהוא בוחר. האתר לא מחשב כאן כלום: הוא בודק את המבנה, שומר, ומציג.
// הבדיקה היחידה בקוד: שסכום הרכיבים חלקי מספר המניות מתיישב עם השווי למניה שהוא הצהיר.

const num = z.number().finite();
// טקסט ארוך מדי נחתך ולא מפיל את כל ההערכה
const cut = (n: number) => z.string().transform((t) => t.slice(0, n));

// חוליה בחישוב: מספר אחד, מה עושים איתו, מאיפה הוא הגיע
const calcStep = z.object({
  label: cut(80).pipe(z.string().min(1)),
  op: z.enum(['=', '×', '÷', '+', '−']).catch('×'),
  value: num,
  unit: z.enum(['$M', '%', 'x', 'MW', 'שנים', 'M', '']).catch(''),
  role: z.enum(['probability', 'cap', 'unit']).nullable().optional().catch(null),
  tag: z.enum(['fact', 'guidance', 'estimate']).nullable().optional().catch(null),
  why: cut(400).optional().catch(''),
  url: cut(600).nullable().optional().catch(null),
});

export const OpusValuationSchema = z.object({
  method: cut(200).pipe(z.string().min(1)),
  methodWhy: cut(1500).default(''),
  price: num.min(0),
  shares: num.positive(), // מיליוני מניות, בדילול מלא
  // איך מגיעים למספר המניות בדילול מלא: מניות רגילות, ועוד כל מה שמדלל. מסתכם ל‑shares.
  sharesCalc: z.array(calcStep).min(1).max(10).nullable().optional().catch(null),
  // כלכלת מגה‑וואט חדש: ההנחות שמהן נגזר הערך הנקי ל‑MW של הצנרת. האתר מחשב מהן, והבעלים יכול לשנות כל אחת.
  unit: z.object({
    kind: z.enum(['gpu', 'lease']),
    // Opus מחזיר לפעמים את ההנחות כאובייקט לפי מפתח במקום רשימה. מקבלים את שתי הצורות.
    inputs: z.preprocess((x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.entries(x as Record<string, unknown>).map(([key, v]) => (v && typeof v === 'object' ? { key, ...(v as object) } : { key, label: key, value: v })) : x), z.array(z.object({
      key: cut(14).pipe(z.string().min(1)),
      label: cut(80).pipe(z.string().min(1)),
      value: num,
      unit: z.enum(['$M', '%', 'שנים', '']).catch(''),
      tag: z.enum(['fact', 'guidance', 'estimate']).nullable().optional().catch(null),
      why: cut(400).optional().catch(''),
      url: cut(600).nullable().optional().catch(null),
    })).min(2).max(12)),
    note: cut(600).optional().catch(''),
  }).nullable().optional().catch(null),
  perShare: z.object({ low: num, base: num, high: num }),
  components: z.array(z.object({
    name: cut(160).pipe(z.string().min(1)),
    value: num, // מיליוני דולר, שלילי לחוב ולהתחייבויות
    group: z.enum(['signed', 'unsigned', 'balance', 'other']),
    mw: num.min(0).nullable().optional(),
    // לרכיב לא חתום: ההסתברות ש‑Opus נתן. value כבר מוכפל בה, כך ש‑value חלקי probability הוא הערך אם זה נחתם.
    probability: num.min(0).max(1).nullable().optional().catch(null),
    // לרכיב שמוערך ב‑NOI חלקי cap rate: המספרים עצמם, כדי שהבעלים יוכל לראות ולשנות. value = noi / capRate × factor
    basis: z.object({ noi: num.positive(), noiAverage: num.positive().nullable().optional(), capRate: num.min(0.01).max(0.3), factor: num.min(0.3).max(1.2).default(1) }).nullable().optional().catch(null),
    // החישוב של הרכיב כשרשרת: מתחילים בחוליה הראשונה, וכל חוליה מכפילה, מחלקת, מוסיפה או מורידה. התוצאה היא value.
    calc: z.array(calcStep).min(1).max(8).nullable().optional().catch(null),
    note: cut(800).default(''),
  })).min(1).max(60),
  assumptions: z.array(z.object({
    name: cut(160).pipe(z.string().min(1)),
    value: cut(160).pipe(z.string().min(1)),
    tag: z.enum(['fact', 'guidance', 'estimate']),
    why: cut(800).default(''),
    url: cut(600).optional().nullable(),
  })).max(60).default([]),
  scenarios: z.array(z.object({ name: cut(60), perShare: num, what: cut(600) })).max(6).default([]),
  risks: z.array(cut(400)).max(12).default([]),
  sources: z.array(z.object({ title: cut(300), url: cut(600) })).max(40).default([]),
  summary: cut(3000).default(''),
  // אותה תזה בשפה של צמיחה ומרווח: ההכנסות וה‑EBITDA שהתרחיש הבסיסי מניב בשנים הקרובות. מזין את מטריצת הצמיחה והמרווח.
  operating: z.object({
    baseRevenue: num.positive(), // ההכנסות ב‑12 החודשים האחרונים, כפי שהאתר מסר, מיליוני דולר
    path: z.array(z.object({ year: z.number().int(), revenue: num.positive(), ebitda: num })).min(1).max(10),
    longTermGrowth: num.min(-0.5).max(1),
    longTermMargin: num.min(-1).max(0.95),
    note: cut(800).default(''),
  }).nullable().optional().catch(null),
});

/** מסלול הצמיחה והמרווח שנגזרים מההכנסות וה‑EBITDA ש‑Opus צופה, בצורה שהמטריצה יודעת לקבל. */
export function operatingCase(v: OpusValuationBody): { growth: number; growthPath: number[]; margin: number } | null {
  const o = v.operating;
  if (!o) return null;
  const clamp = (g: number) => Math.max(-0.9, Math.min(5, g));
  const growthPath = o.path.map((p, i) => clamp(p.revenue / (i === 0 ? o.baseRevenue : o.path[i - 1].revenue) - 1));
  return { growth: o.longTermGrowth, growthPath, margin: o.longTermMargin };
}

export type OpusValuationBody = z.infer<typeof OpusValuationSchema>;
export type OpusValuation = OpusValuationBody & { updatedAt: string; requestId?: string };

/** סכום הרכיבים חלקי המניות, מול השווי למניה שהוצהר. */
export function reconcile(v: OpusValuationBody): { computed: number; gap: number } {
  const computed = v.components.reduce((s, c) => s + c.value, 0) / v.shares;
  return { computed, gap: v.perShare.base !== 0 ? computed / v.perShare.base - 1 : 0 };
}
