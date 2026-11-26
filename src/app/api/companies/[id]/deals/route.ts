import { NextResponse } from 'next/server';
import { mutateCompany } from '@/lib/db';
import { DealPayloadSchema, verifyTags } from '@/lib/dealSchema';

type Ctx = { params: Promise<{ id: string }> };

/**
 * מודל סכום הדילים של החברה (נאו‑קלאוד וקולוקיישן): החוזים, החוב, ההספק והמאזן שמחוץ לדילים.
 * נכתב גם מהריצה של Opus וגם מעריכה ידנית של המשתמש. הגרסה הקודמת נשמרת בהיסטוריה.
 */
export async function PUT(req: Request, { params }: Ctx) {
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const parsed = DealPayloadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'מבנה הדילים אינו תקין', issues: parsed.error.issues.slice(0, 12) }, { status: 400 });
  }
  const { sources, downgraded } = verifyTags(parsed.data.sources);
  const now = new Date().toISOString();
  const by = body?.by === 'user' ? 'user' : 'run';
  const next = mutateCompany(Number((await params).id), (d) => ({
    ...d,
    dealModel: { ...parsed.data, sources, updatedAt: now, by },
    dealHistory: d.dealModel ? [...(d.dealHistory ?? []), d.dealModel].slice(-100) : d.dealHistory,
  }));
  if (!next) return NextResponse.json({ error: 'לא נמצא' }, { status: 404 });
  return NextResponse.json({ dealModel: next.dealModel, downgraded }, { status: 201 });
}

/** חזרה לשיטת ההערכה הרגילה. המודל האחרון נשמר בהיסטוריה. */
export async function DELETE(_req: Request, { params }: Ctx) {
  const next = mutateCompany(Number((await params).id), (d) => ({
    ...d,
    dealModel: undefined,
    dealHistory: d.dealModel ? [...(d.dealHistory ?? []), d.dealModel].slice(-100) : d.dealHistory,
  }));
  return next ? NextResponse.json({ ok: true }) : NextResponse.json({ error: 'לא נמצא' }, { status: 404 });
}
