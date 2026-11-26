import { NextResponse } from 'next/server';
import { listCompanies } from '@/lib/db';
import { searchCompanies } from '@/lib/sec';

export interface SearchHit {
  ticker: string;
  name: string;
  cik: number | null;
  localId: number | null; // קיים כבר באתר
}

/** חיפוש חברה לפי שם או טיקר: קודם מה שכבר באתר, ואז חברות ציבוריות מרשימת ה‑SEC. */
export async function GET(req: Request) {
  const q = (new URL(req.url).searchParams.get('q') ?? '').trim();
  if (q.length < 1) return NextResponse.json({ hits: [] });
  const needle = q.toLowerCase();

  const local = listCompanies();
  const hits: SearchHit[] = local
    .filter((c) => c.data.ticker.toLowerCase().includes(needle) || c.data.name.toLowerCase().includes(needle))
    .map((c) => ({ ticker: c.data.ticker, name: c.data.name, cik: c.data.statements?.source.cik ?? null, localId: c.id }));

  let error: string | null = null;
  try {
    for (const r of await searchCompanies(q)) {
      const existing = local.find((c) => c.data.ticker.toUpperCase() === r.ticker.toUpperCase());
      if (existing) {
        if (!hits.some((h) => h.localId === existing.id)) hits.push({ ticker: r.ticker, name: r.name, cik: r.cik, localId: existing.id });
      } else {
        hits.push({ ticker: r.ticker, name: r.name, cik: r.cik, localId: null });
      }
    }
  } catch {
    error = 'החיפוש ב‑SEC לא זמין כרגע. מוצגות רק חברות שכבר באתר.';
  }
  return NextResponse.json({ hits: hits.slice(0, 10), error });
}
