import { NextResponse } from 'next/server';
import { mutateCompany } from '@/lib/db';

type Ctx = { params: Promise<{ id: string }> };

/**
 * מכניס את החברה לתור הקריאה של שיחת המשקיעים והמצגת (גם אם כבר נקראה פעם).
 * הקריאה עצמה נעשית בריצה של Claude, שעוברת על /api/queue.
 */
export async function POST(_req: Request, { params }: Ctx) {
  const now = new Date().toISOString();
  const next = mutateCompany(Number((await params).id), (d) => ({ ...d, analysis: { status: 'pending', requestedAt: now } }));
  return next ? NextResponse.json({ analysis: next.analysis }) : NextResponse.json({ error: 'לא נמצא' }, { status: 404 });
}
