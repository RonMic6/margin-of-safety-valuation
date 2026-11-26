import { NextResponse } from 'next/server';
import { z } from 'zod';
import { mutateCompany } from '@/lib/db';
import { recordSnapshot } from '@/lib/snapshot';
import { threeValuations } from '@/lib/three';
import type { CompanyData } from '@/lib/types';

type Ctx = { params: Promise<{ id: string }> };

const Body = z.object({
  // true כשהמדד הוא רווח תפעולי, אחרי פחת והפחתות; false כשהוא EBITDA או EBITDA מתואם
  afterDepreciation: z.boolean().optional(),
  measure: z.string(), // שם מדד הרווח שההנהלה מדווחת עליו, כפי שהיא קוראת לו
  baseEbitda: z.number().nullable(), // המדד הזה ל‑12 החודשים האחרונים, מיליוני דולר; null אם ההנהלה משתמשת ב‑EBITDA הרגיל
  revenueGrowth: z.number().nullable(), // תחזית צמיחת הכנסות שנתית, שבר עשרוני
  // צמיחה שנה אחר שנה מהשנה הקרובה, כשההנהלה נותנת תחזית רק לשנה או לשנתיים: [0.7] או [0.8, 0.3]. אחריה חלה revenueGrowth
  growthPath: z.array(z.number().min(-0.9).max(5)).max(10).optional(),
  targetMargin: z.number().nullable(), // יעד מרווח, שבר עשרוני
  capexPath: z.array(z.number().min(0)).max(10).optional(), // השקעות הוניות שההנהלה נקבה בהן, מיליוני דולר לשנה
  targetEbitda: z.number().nullable(), // יעד בדולרים, מיליונים
  targetYear: z.number().int().nullable(), // השנה שאליה היעד מתייחס
  focus: z.array(z.string()).max(8), // המדדים שההנהלה מדגישה ורוצה שיסתכלו עליהם
  // הגשר לבעלי המניות שמתאים למדד: למשל, כשעלות הצי כבר בתוך המדד, חוב הצי אינו מופחת שוב
  bridge: z
    .array(z.object({ category: z.enum(['liability', 'nonOperating', 'equityMethod']), name: z.string(), value: z.number(), note: z.string() }))
    .optional(),
  summary: z.string(), // שניים או שלושה משפטים בעברית: מה ההנהלה צופה
  sources: z.array(z.object({ title: z.string(), date: z.string(), url: z.string() })),
  // הנחות שהמודל מציע למה שההנהלה לא נקבה בו. לא דברי ההנהלה; מסומנות בנפרד באתר
  proposed: z
    .object({
      growthPath: z.array(z.number().min(-0.9).max(3)).max(10),
      longTermGrowth: z.number().min(-0.2).max(0.5).nullable(),
      targetMargin: z.number().min(-1).max(0.95).nullable(),
      capexPath: z.array(z.number().min(0)).max(10).optional(),
      matureCapexPct: z.number().min(0).max(0.6).nullable().optional(),
      reasoning: z.string(),
      basis: z.array(z.object({ quote: z.string(), url: z.string() })).max(12),
    })
    .optional(),
  // true רק כשמתקנים טעות בתחזית הנוכחית: היא מוחלפת בלי להיכנס להיסטוריה
  correction: z.boolean().optional(),
});

/**
 * התרחיש של ההנהלה, כפי שהסקיל קרא אותו משיחת המשקיעים ומהמצגת.
 * הוא נכנס ישר להערכה השלישית ("לפי ההנהלה"), בלי אישור ידני, כדי שהתהליך יהיה אוטומטי.
 */
export async function POST(req: Request, { params }: Ctx) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'מבנה התרחיש אינו תקין', issues: parsed.error.issues.slice(0, 10) }, { status: 400 });
  }
  const now = new Date().toISOString();
  const { correction, ...body } = parsed.data;
  const next = mutateCompany(Number((await params).id), (d) => {
    const prev = d.managementCase;
    // המקורות מצטברים: מה שנקרא בריצות קודמות נשאר ברשימה, החדשים בראשה
    const seen = new Set<string>();
    const sources = [...body.sources, ...(prev?.sources ?? [])].filter((s) => {
      const k = s.url || s.title;
      return seen.has(k) ? false : (seen.add(k), true);
    });
    const draft: CompanyData = {
      ...d,
      managementCase: { ...body, sources, updatedAt: now },
      // התחזית הקודמת לא נמחקת: היא עוברת להיסטוריה. תיקון טעות בתחזית הנוכחית מחליף אותה בלי ליצור רשומה
      managementHistory: prev && !correction ? [...(d.managementHistory ?? []), prev].slice(-200) : d.managementHistory,
      analysis: { status: 'done', requestedAt: d.analysis?.requestedAt ?? now, doneAt: now },
    };
    const perShare = threeValuations(draft)?.management.perShare ?? null;
    return recordSnapshot({ ...draft, managementCase: { ...draft.managementCase!, perShare, price: d.market.price } });
  });
  if (!next) return NextResponse.json({ error: 'לא נמצא' }, { status: 404 });
  return NextResponse.json({ managementCase: next.managementCase, history: next.managementHistory?.length ?? 0 }, { status: 201 });
}
