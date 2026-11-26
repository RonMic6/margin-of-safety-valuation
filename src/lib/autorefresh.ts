import { kickQueue, recoverRequests } from './agent';
import { listCompanies, mutateCompany } from './db';
import { fetchQuote } from './quote';
import { refreshCompany } from './refresh';

const EVERY = 30 * 60 * 1000; // בדיקה כל חצי שעה
const STALE = 20 * 60 * 60 * 1000; // חברה שלא רועננה 20 שעות מתרעננת

let running = false;

/** עובר על החברות ומרענן כל אחת שלא רועננה מזמן. בלי מודל שפה: SEC ומחיר בלבד. אחת אחרי השנייה, כדי לא להעמיס על ה‑SEC. */
export async function refreshStale(now = Date.now()): Promise<number> {
  if (running) return 0;
  running = true;
  let n = 0;
  try {
    for (const c of listCompanies()) {
      if (!c.data.statements && !c.data.ticker) continue;
      const last = Date.parse(c.data.refreshedAt ?? '') || 0;
      if (now - last < STALE) continue;
      try {
        await refreshCompany(c.id);
        n++;
      } catch {
        /* חברה אחת שנכשלה לא עוצרת את השאר */
      }
    }
  } finally {
    running = false;
  }
  return n;
}

const PRICE_EVERY = 15 * 60 * 1000; // מחירי מניות: כל רבע שעה בזמן המסחר
let pricing = false;

/** המסחר הרגיל בארה"ב: שני עד שישי, בערך 13:30 עד 21:00 UTC. מחוץ לשעות האלה המחיר לא זז, ולכן לא מושכים. */
export function marketOpen(now = new Date()): boolean {
  const day = now.getUTCDay(), m = now.getUTCHours() * 60 + now.getUTCMinutes();
  return day >= 1 && day <= 5 && m >= 13 * 60 + 25 && m <= 21 * 60 + 20;
}

/**
 * מושך רק את מחיר המניה של כל חברה. בלי SEC ובלי מודל שפה, ולכן זול ומהיר.
 * המחיר החדש מזיז לבד את "מה השוק מתמחר" ואת הפער מול כל הערכה, כי הם מחושבים ממנו בזמן התצוגה.
 */
export async function refreshPrices(): Promise<number> {
  if (pricing) return 0;
  pricing = true;
  let n = 0;
  try {
    for (const c of listCompanies()) {
      if (!c.data.ticker) continue;
      const q = await fetchQuote(c.data.ticker);
      if (q) {
        const at = new Date().toISOString();
        mutateCompany(c.id, (d) => ({ ...d, market: { ...d.market, price: q.price, asOf: q.asOf, at } }));
        n++;
      }
      await new Promise((r) => setTimeout(r, 250)); // לא מעמיסים על ספק המחירים
    }
  } finally {
    pricing = false;
  }
  return n;
}

/** מופעל פעם אחת כשהשרת עולה: רענון מיד, ואחר כך כל חצי שעה, כל עוד השרת רץ. */
export function startAutoRefresh() {
  const g = globalThis as { __mosAutoRefresh?: boolean };
  if (g.__mosAutoRefresh) return; // בפיתוח הקוד נטען מחדש; לא מפעילים שני טיימרים
  g.__mosAutoRefresh = true;
  for (const c of listCompanies()) recoverRequests(c.id);
  kickQueue();
  setTimeout(() => void refreshStale(), 15_000);
  setInterval(() => void refreshStale(), EVERY);
  // מחירים: פעם אחת כשהשרת עולה, ואחר כך כל רבע שעה כל עוד המסחר פתוח
  setTimeout(() => void refreshPrices(), 30_000);
  setInterval(() => { if (marketOpen()) void refreshPrices(); }, PRICE_EVERY);
}
