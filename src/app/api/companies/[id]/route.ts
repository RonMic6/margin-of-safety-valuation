import { NextResponse } from 'next/server';
import { rmSync } from 'node:fs';
import { deleteCompany, getCompany, mutateCompany, updateCompany, uploadsDir } from '@/lib/db';
import { ENGINE_DRIVERS } from '@/lib/defaults';
import { recordSnapshot } from '@/lib/snapshot';
import type { CompanyData } from '@/lib/types';

/** אחרי שינוי בהנחות של המשתמש, הרשומה של היום מתעדכנת כך שתכלול את ההערכה שלו. */
const recordSnapshotKeepingHistory = (d: CompanyData) => (d.statements ? recordSnapshot(d) : d);

type Ctx = { params: Promise<{ id: string }> };
const notFound = () => NextResponse.json({ error: 'לא נמצא' }, { status: 404 });

export async function GET(_req: Request, { params }: Ctx) {
  const rec = getCompany(Number((await params).id));
  return rec ? NextResponse.json(rec) : notFound();
}

export async function PUT(req: Request, { params }: Ctx) {
  const data = (await req.json()) as CompanyData;
  const valid =
    data &&
    typeof data.ticker === 'string' &&
    data.engine in ENGINE_DRIVERS &&
    Array.isArray(data.drivers) &&
    Array.isArray(data.valueMap) &&
    Array.isArray(data.projects);
  if (!valid) return NextResponse.json({ error: 'מבנה נתונים לא תקין' }, { status: 400 });
  return updateCompany(Number((await params).id), data) ? NextResponse.json({ ok: true }) : notFound();
}

/** שדות הארגון של הרשימה: סקטור והאם המשתמש מחזיק. נשמרים בנפרד מהמודל, כדי ששמירה אוטומטית של העורך לא תדרוס אותם. */
export async function PATCH(req: Request, { params }: Ctx) {
  const b = (await req.json().catch(() => null)) as { sector?: unknown; held?: unknown; adrRatio?: unknown; myProb?: unknown; myEdits?: unknown; myCase?: { growth?: unknown; margin?: unknown; growthPath?: unknown } | null } | null;
  if (!b) return NextResponse.json({ error: 'מבנה נתונים לא תקין' }, { status: 400 });
  const mc = b.myCase;
  const myCase = mc && typeof mc.growth === 'number' && typeof mc.margin === 'number' && Math.abs(mc.growth) <= 2 && Math.abs(mc.margin) <= 1 ? { growth: mc.growth, margin: mc.margin, ...(Array.isArray(mc.growthPath) ? { growthPath: mc.growthPath.filter((x): x is number => typeof x === 'number' && Number.isFinite(x) && x > -0.95 && x <= 5).slice(0, 10) } : {}) } : undefined;
  const myProb = b.myProb && typeof b.myProb === 'object' && !Array.isArray(b.myProb)
    ? Object.fromEntries(Object.entries(b.myProb as Record<string, unknown>).filter(([k, v]) => k.length <= 160 && typeof v === 'number' && v >= 0 && v <= 1).slice(0, 60)) as Record<string, number>
    : undefined;
  const myEdits = b.myEdits && typeof b.myEdits === 'object' && !Array.isArray(b.myEdits)
    ? Object.fromEntries(Object.entries(b.myEdits as Record<string, unknown>)
        .filter(([k, v]) => k.length <= 160 && !!v && typeof v === 'object' && !Array.isArray(v))
        .map(([k, v]) => [k, Object.fromEntries(Object.entries(v as Record<string, unknown>).filter(([id, x]) => /^[a-zA-Z0-9]{1,14}$/.test(id) && typeof x === 'number' && Number.isFinite(x) && Math.abs(x) < 1e9).slice(0, 14)) as Record<string, number>] as const)
        .filter(([, v]) => Object.keys(v).length).slice(0, 60))
    : undefined;
  const next = mutateCompany(Number((await params).id), (d) => recordSnapshotKeepingHistory({
    ...d,
    ...(mc === null ? { myCase: undefined } : myCase ? { myCase } : {}),
    ...(myProb ? { myProb: Object.keys(myProb).length ? myProb : undefined } : {}),
    ...(myEdits ? { myEdits: Object.keys(myEdits).length ? myEdits : undefined } : {}),
    ...(typeof b.sector === 'string' ? { sector: b.sector.trim().slice(0, 40) || undefined } : {}),
    ...(typeof b.held === 'boolean' ? { held: b.held } : {}),
    ...(typeof b.adrRatio === 'number' && b.adrRatio > 0 && b.adrRatio <= 10000 ? { adrRatio: b.adrRatio === 1 ? undefined : b.adrRatio } : {}),
  }));
  return next ? NextResponse.json({ sector: next.sector ?? null, held: !!next.held }) : notFound();
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const id = Number((await params).id);
  if (!deleteCompany(id)) return notFound();
  rmSync(uploadsDir(id), { recursive: true, force: true }); // הקבצים שהועלו לחברה נמחקים איתה
  return NextResponse.json({ ok: true });
}
