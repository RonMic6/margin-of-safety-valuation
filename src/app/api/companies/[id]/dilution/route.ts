import { NextResponse } from 'next/server';
import { z } from 'zod';
import { mutateCompany } from '@/lib/db';
import type { DilutionInstrument } from '@/lib/types';

type Ctx = { params: Promise<{ id: string }> };

const Body = z.object({
  baseShares: z.number().positive().optional(), // מניות במחזור, במיליונים
  instruments: z.array(
    z.object({
      type: z.enum(['option', 'rsu', 'warrant', 'convertible']),
      name: z.string().min(1),
      count: z.number().min(0), // מיליוני מניות
      strike: z.number().min(0), // דולר למניה
      face: z.number().min(0), // קרן אג"ח להמרה, מיליוני דולר
      inDebt: z.boolean(),
      source: z.string(),
    }),
  ),
});

/**
 * הסקיל שקורא את ביאורי ההון שולח לכאן את המכשירים המדללים שמצא.
 * מכשיר עם שם קיים מחליף את הקודם; מכשירים אחרים במודל נשארים.
 */
export async function POST(req: Request, { params }: Ctx) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'מבנה המכשירים אינו תקין', issues: parsed.error.issues.slice(0, 10) }, { status: 400 });
  }
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  const next = mutateCompany(Number((await params).id), (d) => {
    const current = d.dilutionModel ?? { baseShares: d.market.dilutedShares, instruments: [] };
    const incoming: DilutionInstrument[] = parsed.data.instruments.map((i, n) => ({
      ...i,
      id: current.instruments.find((x) => same(x.name, i.name))?.id ?? `note-${Date.now()}-${n}`,
    }));
    return {
      ...d,
      dilutionModel: {
        baseShares: parsed.data.baseShares ?? current.baseShares,
        instruments: [...current.instruments.filter((x) => !incoming.some((i) => same(i.name, x.name))), ...incoming],
      },
    };
  });
  if (!next) return NextResponse.json({ error: 'לא נמצא' }, { status: 404 });
  return NextResponse.json({ model: next.dilutionModel }, { status: 201 });
}
