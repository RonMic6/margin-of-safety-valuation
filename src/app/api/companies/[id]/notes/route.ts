import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCompany, mutateCompany } from '@/lib/db';
import type { FilingNote } from '@/lib/types';

type Ctx = { params: Promise<{ id: string }> };

const Body = z.object({
  notes: z
    .array(
      z.object({
        key: z.string().min(1), // מפתח הסימוכין שהביאור מסביר, למשל debt
        title: z.string().min(1), // שם הביאור כפי שמופיע בדוח
        summary: z.string().min(1), // סיכום בעברית, בניסוח עצמאי
        points: z.array(z.object({ label: z.string(), value: z.string() })).max(12),
        url: z.string().url(), // קישור ישיר לביאור בדוח
      }),
    )
    .min(1),
});

/** הביאורים שנקראו מהדוח, לפי מפתח סימוכין. חלונית המקור מושכת אותם בכל פתיחה. */
export async function GET(_req: Request, { params }: Ctx) {
  const rec = getCompany(Number((await params).id));
  if (!rec) return NextResponse.json({ error: 'לא נמצא' }, { status: 404 });
  return NextResponse.json(rec.data.filingNotes ?? []);
}

/** הסקיל שולח לכאן סיכומי ביאורים. ביאור עם מפתח קיים מחליף את הקודם. */
export async function POST(req: Request, { params }: Ctx) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'מבנה הביאורים אינו תקין', issues: parsed.error.issues.slice(0, 10) }, { status: 400 });
  }
  const now = new Date().toISOString();
  const incoming: FilingNote[] = parsed.data.notes.map((n) => ({ ...n, updatedAt: now }));
  const next = mutateCompany(Number((await params).id), (d) => ({
    ...d,
    filingNotes: [...(d.filingNotes ?? []).filter((old) => !incoming.some((n) => n.key === old.key)), ...incoming],
  }));
  if (!next) return NextResponse.json({ error: 'לא נמצא' }, { status: 404 });
  return NextResponse.json({ saved: incoming.map((n) => n.key) }, { status: 201 });
}
