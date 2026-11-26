import { NextResponse } from 'next/server';
import { listCompanies } from '@/lib/db';

export const dynamic = 'force-dynamic';

/** כל הריצות בכל החברות, ללוח הריצות: מה רץ עכשיו, מה ממתין (לפי סדר התור), ומה הסתיים לאחרונה. */
export async function GET() {
  const all = listCompanies().flatMap((c) =>
    (c.data.requests ?? []).map((r) => ({
      companyId: c.id, ticker: c.data.ticker, name: c.data.name, price: c.data.market?.price ?? null,
      id: r.id, kind: r.kind ?? 'outlook', status: r.status, text: r.text, stage: r.stage ?? null, priority: r.priority ?? 0,
      createdAt: r.createdAt, startedAt: r.startedAt ?? null, finishedAt: r.finishedAt ?? null,
      result: (r.result ?? '').slice(0, 400),
      // השווי שהריצה הזו הזינה, אם היא הערכת שווי שהושלמה
      perShare: r.status === 'done' && c.data.opusValuation?.requestId === r.id ? c.data.opusValuation.perShare.base : null,
    })),
  );
  const running = all.filter((r) => r.status === 'running');
  const queued = all.filter((r) => r.status === 'queued').sort((a, b) => b.priority - a.priority || a.createdAt.localeCompare(b.createdAt));
  const since = Date.now() - 36 * 3600 * 1000;
  const ended = (r: (typeof all)[number]) => r.finishedAt ?? r.startedAt ?? r.createdAt;
  const recent = all.filter((r) => (r.status === 'done' || r.status === 'pending') && Date.parse(ended(r)) > since).sort((a, b) => ended(b).localeCompare(ended(a))).slice(0, 80);
  // משך ממוצע של הריצות האחרונות שהושלמו, כדי להעריך מתי התור יסתיים
  const durs = recent.filter((r) => r.status === 'done' && r.startedAt && r.finishedAt).slice(0, 20).map((r) => Date.parse(r.finishedAt!) - Date.parse(r.startedAt!)).filter((x) => x > 0);
  const avgMs = durs.length ? durs.reduce((s, x) => s + x, 0) / durs.length : 4 * 60 * 1000;
  return NextResponse.json({ now: new Date().toISOString(), running, queued, recent, avgMs });
}
