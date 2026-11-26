/** מחיר שוק אחרון ממקור ציבורי חינמי. נשלח רק הטיקר. מחזיר null אם המקור לא זמין. */
export async function fetchQuote(ticker: string): Promise<{ price: number; asOf: string } | null> {
  const symbol = ticker.trim().toUpperCase().replace(/\./g, '-');
  try {
    const res = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=1d&interval=1d`, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const meta = (await res.json())?.chart?.result?.[0]?.meta;
    const price = Number(meta?.regularMarketPrice);
    if (!(price > 0)) return null;
    const time = Number(meta?.regularMarketTime);
    return { price, asOf: (time ? new Date(time * 1000) : new Date()).toISOString().slice(0, 10) };
  } catch {
    return null;
  }
}

/** מחירי סגירה יומיים של שלושת החודשים האחרונים, לשחזור של מה שהשוק תמחר לפני שהמעקב התחיל. */
export async function fetchHistory(ticker: string): Promise<{ date: string; close: number }[]> {
  const symbol = ticker.trim().toUpperCase().replace(/\./g, '-');
  try {
    const res = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=3mo&interval=1d`, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      cache: 'no-store',
    });
    if (!res.ok) return [];
    const r = (await res.json())?.chart?.result?.[0];
    const ts: number[] = r?.timestamp ?? [];
    const closes: (number | null)[] = r?.indicators?.quote?.[0]?.close ?? [];
    return ts.flatMap((t, i) => {
      const close = Number(closes[i]);
      return close > 0 ? [{ date: new Date(t * 1000).toISOString().slice(0, 10), close }] : [];
    });
  } catch {
    return [];
  }
}
