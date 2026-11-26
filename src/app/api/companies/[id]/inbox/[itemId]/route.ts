import { NextResponse } from 'next/server';
import { mutateCompany } from '@/lib/db';
import type { ArchiveItem, FindingSelection } from '@/lib/types';

type Ctx = { params: Promise<{ id: string; itemId: string }> };
const EMPTY: FindingSelection = { segments: false, guidance: [], valueItems: [], dilutive: [] };

/** החלטת המשתמש על ממצאים ממתינים: הפריט עובר מהתיבה לארכיון, עם מה שאושר. */
export async function POST(req: Request, { params }: Ctx) {
  const { id, itemId } = await params;
  const body = (await req.json().catch(() => ({}))) as { status?: string; selection?: FindingSelection };
  if (body.status !== 'applied' && body.status !== 'dismissed') {
    return NextResponse.json({ error: 'סטטוס לא תקין' }, { status: 400 });
  }
  let found = false;
  const next = mutateCompany(Number(id), (d) => {
    const item = (d.inbox ?? []).find((x) => x.id === itemId);
    if (!item) return d;
    found = true;
    const archived: ArchiveItem = {
      ...item,
      decidedAt: new Date().toISOString(),
      status: body.status as ArchiveItem['status'],
      applied: body.status === 'applied' ? (body.selection ?? EMPTY) : EMPTY,
    };
    return { ...d, inbox: (d.inbox ?? []).filter((x) => x.id !== itemId), archive: [archived, ...(d.archive ?? [])] };
  });
  if (!next || !found) return NextResponse.json({ error: 'לא נמצא' }, { status: 404 });
  return NextResponse.json({ ok: true });
}
