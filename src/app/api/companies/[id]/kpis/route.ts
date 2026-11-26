import { NextResponse } from 'next/server';
import { z } from 'zod';
import { mutateCompany } from '@/lib/db';
import type { Kpi } from '@/lib/types';

type Ctx = { params: Promise<{ id: string }> };

const Body = z.object({
  kpis: z.array(
    z.object({
      name: z.string().min(1), // למשל "קיבולת פעילה"
      unit: z.string(), // למשל MW
      value: z.number(),
      period: z.string(), // התקופה או התאריך שהמספר מתייחס אליהם
      source: z.string(), // מאיפה נלקח: שם המסמך וקישור אם יש
      note: z.string(),
    }),
  ),
});

/**
 * הסקיל שקורא שיחות משקיעים ומצגות שולח לכאן את מדדי המפתח של החברה.
 * מדד עם שם קיים מתעדכן, והערך הקודם שלו נשמר בהיסטוריה כדי שאפשר יהיה לראות מגמה.
 */
export async function POST(req: Request, { params }: Ctx) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'מבנה המדדים אינו תקין', issues: parsed.error.issues.slice(0, 10) }, { status: 400 });
  }
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  const next = mutateCompany(Number((await params).id), (d) => {
    const kpis: Kpi[] = [...(d.kpis ?? [])];
    parsed.data.kpis.forEach((k, n) => {
      const at = kpis.findIndex((x) => same(x.name, k.name));
      if (at >= 0) {
        const old = kpis[at];
        const history = old.value !== k.value || old.period !== k.period ? [...(old.history ?? []), { value: old.value, period: old.period }] : old.history;
        kpis[at] = { ...old, ...k, history };
      } else {
        kpis.push({ ...k, id: `kpi-${Date.now()}-${n}` });
      }
    });
    return { ...d, kpis };
  });
  if (!next) return NextResponse.json({ error: 'לא נמצא' }, { status: 404 });
  return NextResponse.json({ kpis: next.kpis }, { status: 201 });
}
