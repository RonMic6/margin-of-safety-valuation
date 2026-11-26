import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { getCompany, mutateCompany, uploadsDir } from '@/lib/db';
import { InboxPostSchema } from '@/lib/extract/schema';
import path from 'node:path';
import type { InboxItem, SideData } from '@/lib/types';

type Ctx = { params: Promise<{ id: string }> };

/** תיבת הממצאים, הארכיון והקבצים שהועלו. הדפדפן מושך את זה בנפרד מהמודל. */
export async function GET(_req: Request, { params }: Ctx) {
  const id = Number((await params).id);
  const rec = getCompany(id);
  if (!rec) return NextResponse.json({ error: 'לא נמצא' }, { status: 404 });
  const side: SideData = {
    inbox: rec.data.inbox ?? [],
    archive: rec.data.archive ?? [],
    uploads: (rec.data.uploads ?? []).map((u) => ({ ...u, path: path.join(uploadsDir(id), u.storedName) })),
  };
  return NextResponse.json(side);
}

/** הסקיל שולח לכאן ממצאים ממקור אחד. הם ממתינים לאישור המשתמש ואינם נוגעים במודל. */
export async function POST(req: Request, { params }: Ctx) {
  const id = Number((await params).id);
  const parsed = InboxPostSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'מבנה הממצאים אינו תקין', issues: parsed.error.issues.slice(0, 10) }, { status: 400 });
  }
  const { source, extraction, uploadId } = parsed.data;
  const item: InboxItem = { id: randomUUID(), receivedAt: new Date().toISOString(), source, extraction };
  const next = mutateCompany(id, (d) => ({
    ...d,
    inbox: [...(d.inbox ?? []), item],
    uploads: uploadId ? (d.uploads ?? []).map((u) => (u.id === uploadId ? { ...u, status: 'analyzed' as const } : u)) : d.uploads,
  }));
  if (!next) return NextResponse.json({ error: 'לא נמצא' }, { status: 404 });
  return NextResponse.json({ id: item.id }, { status: 201 });
}
