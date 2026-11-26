import { NextResponse } from 'next/server';
import { getSettings, setSetting } from '@/lib/db';

export const dynamic = 'force-dynamic';

/** הגדרות שחלות על כל החברות. כרגע: pipelineCap, cap rate אחיד לכל הצנרת של חברות השכירות (שבר, למשל 0.085), או null לפי Opus. */
export async function GET() {
  return NextResponse.json(getSettings());
}

export async function PATCH(req: Request) {
  const body = (await req.json().catch(() => null)) as { pipelineCap?: unknown } | null;
  if (!body || !('pipelineCap' in body)) return NextResponse.json({ error: 'nothing to save' }, { status: 400 });
  const v = body.pipelineCap;
  if (v !== null && !(typeof v === 'number' && v >= 0.03 && v <= 0.2)) return NextResponse.json({ error: 'pipelineCap must be between 0.03 and 0.2, or null' }, { status: 400 });
  setSetting('pipelineCap', v);
  return NextResponse.json(getSettings());
}
