import { NextResponse } from 'next/server';
import { createCompany, listCompanies } from '@/lib/db';
import { ENGINE_DRIVERS, newCompany } from '@/lib/defaults';
import { refreshCompany } from '@/lib/refresh';
import type { EngineKind } from '@/lib/types';

export async function GET() {
  return NextResponse.json(listCompanies());
}

/**
 * יצירת חברה. אם כבר קיימת חברה עם אותו טיקר, מוחזר המזהה שלה במקום ליצור כפילות.
 * עם cik (מתוצאת חיפוש) או עם autoImport, הנתונים נמשכים מיד, כך שהחברה נפתחת מלאה.
 */
export async function POST(req: Request) {
  const body = (await req.json()) as { ticker?: string; name?: string; engine?: string; cik?: number; autoImport?: boolean };
  const ticker = (body.ticker ?? '').trim().toUpperCase();
  if (!ticker) return NextResponse.json({ error: 'חסר טיקר' }, { status: 400 });

  const existing = listCompanies().find((c) => c.data.ticker.toUpperCase() === ticker);
  if (existing) return NextResponse.json({ id: existing.id, existed: true });

  const engine = (body.engine && body.engine in ENGINE_DRIVERS ? body.engine : 'dcf') as EngineKind;
  // חברה חדשה נכנסת לתור: שיחת המשקיעים והמצגת שלה ייקראו בריצה האוטומטית הבאה
  const id = createCompany({ ...newCompany(ticker, body.name ?? '', engine), analysis: { status: 'pending', requestedAt: new Date().toISOString() } });
  let warning: string | null = null;
  if (body.cik || body.autoImport) {
    const r = await refreshCompany(id, body.cik);
    warning = r?.secError ?? null;
  }
  return NextResponse.json({ id, existed: false, warning }, { status: 201 });
}
