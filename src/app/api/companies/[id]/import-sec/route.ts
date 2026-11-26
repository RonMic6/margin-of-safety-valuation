import { NextResponse } from 'next/server';
import { refreshCompany } from '@/lib/refresh';

type Ctx = { params: Promise<{ id: string }> };

/** רענון נתוני החברה: דוחות מה‑SEC ומחיר שוק. */
export async function POST(_req: Request, { params }: Ctx) {
  const result = await refreshCompany(Number((await params).id));
  return result ? NextResponse.json(result) : NextResponse.json({ error: 'לא נמצא' }, { status: 404 });
}
