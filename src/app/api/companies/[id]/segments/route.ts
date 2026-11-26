import { NextResponse } from 'next/server';
import { z } from 'zod';
import { mutateCompany } from '@/lib/db';
import { historicalDrivers, seedFromHistory } from '@/lib/statements';
import type { SegmentModel } from '@/lib/types';

type Ctx = { params: Promise<{ id: string }> };

const Body = z.object({
  // רשימה ריקה או מגזר יחיד פירושם שהחברה מדווחת כמגזר אחד
  segments: z.array(
    z.object({
      name: z.string().min(1),
      revenue: z.number(), // מיליוני דולר, לשנה המלאה האחרונה
      ebitda: z.number().nullable(), // רווח המגזר לפני פחת, אם דווח; אחרת null
      source: z.string(),
    }),
  ),
});

/**
 * הסקיל שקורא את ביאור המגזרים שולח לכאן את מגזרי הפעילות של החברה.
 * מגזר קיים מתעדכן בהכנסות וברווח בלבד: הצמיחה, המרווח וההשקעות שהמשתמש הניח לו נשמרים.
 */
export async function POST(req: Request, { params }: Ctx) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'מבנה המגזרים אינו תקין', issues: parsed.error.issues.slice(0, 10) }, { status: 400 });
  }
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  const next = mutateCompany(Number((await params).id), (d) => {
    const h = d.statements ? historicalDrivers(d.statements) : {};
    const growth = seedFromHistory('revenueGrowth', h.revenueGrowth ?? 0.05);
    const margin = h.targetEbitdaMargin ?? 0.2;
    const capexPct = h.capexPct ?? 0.04;
    const existing = d.segmentModels ?? [];
    const segmentModels: SegmentModel[] = parsed.data.segments.map((s, n) => {
      const old = existing.find((x) => same(x.name, s.name));
      const ebitda = s.ebitda ?? old?.ebitda ?? s.revenue * margin;
      return {
        id: old?.id ?? `seg-${Date.now()}-${n}`,
        name: s.name,
        revenue: s.revenue,
        ebitda,
        growth: old?.growth ?? growth,
        margin: old?.margin ?? (s.revenue > 0 && s.ebitda != null ? s.ebitda / s.revenue : margin),
        capexPct: old?.capexPct ?? capexPct,
        source: s.source,
      };
    });
    return {
      ...d,
      segmentModels,
      segmentsChecked: new Date().toISOString().slice(0, 10),
      statements: d.statements
        ? { ...d.statements, income: { ...d.statements.income, segments: parsed.data.segments.map((s) => ({ label: s.name, value: s.revenue })) } }
        : d.statements,
    };
  });
  if (!next) return NextResponse.json({ error: 'לא נמצא' }, { status: 404 });
  return NextResponse.json({ segments: next.segmentModels }, { status: 201 });
}
