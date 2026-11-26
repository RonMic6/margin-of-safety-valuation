import { NextResponse } from 'next/server';
import { SecError, fetchStatements, resolveCik } from '@/lib/sec';

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams.get('q') ?? '';
  if (!q.trim()) return NextResponse.json({ error: 'חסר טיקר או CIK' }, { status: 400 });
  try {
    return NextResponse.json(await fetchStatements(await resolveCik(q)));
  } catch (e) {
    const message = e instanceof SecError ? e.message : 'הייבוא מה‑SEC נכשל. בדוק את החיבור לרשת ונסה שוב.';
    return NextResponse.json({ error: message }, { status: e instanceof SecError ? 422 : 502 });
  }
}
