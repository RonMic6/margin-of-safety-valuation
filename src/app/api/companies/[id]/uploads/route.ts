import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { NextResponse } from 'next/server';
import { mutateCompany, uploadsDir } from '@/lib/db';
import type { UploadItem } from '@/lib/types';

type Ctx = { params: Promise<{ id: string }> };
const MAX_BYTES = 60 * 1024 * 1024;

/** העלאה ידנית: הקובץ נשמר בתיקיית הפרויקט וממתין לניתוח. */
export async function POST(req: Request, { params }: Ctx) {
  const id = Number((await params).id);
  const form = await req.formData();
  const file = form.get('file');
  if (!(file instanceof File) || file.size === 0) return NextResponse.json({ error: 'לא נבחר קובץ.' }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: 'הקובץ גדול מ‑60MB.' }, { status: 413 });

  const uploadId = randomUUID();
  // שם הקובץ מגיע מהמשתמש: משאירים רק תווים בטוחים כדי שלא ייכתב מחוץ לתיקייה
  const safe = path.basename(file.name).replace(/[^\w.\-֐-׿ ]+/g, '_').slice(-120) || 'file';
  const storedName = `${uploadId.slice(0, 8)}-${safe}`;
  const item: UploadItem = {
    id: uploadId,
    fileName: file.name,
    storedName,
    size: file.size,
    uploadedAt: new Date().toISOString(),
    note: String(form.get('note') ?? '').slice(0, 500),
    status: 'pending',
  };

  const dir = uploadsDir(id);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, storedName), Buffer.from(await file.arrayBuffer()));
  const next = mutateCompany(id, (d) => ({ ...d, uploads: [...(d.uploads ?? []), item] }));
  if (!next) return NextResponse.json({ error: 'לא נמצא' }, { status: 404 });
  return NextResponse.json({ id: uploadId }, { status: 201 });
}
