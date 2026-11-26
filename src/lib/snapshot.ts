import { threeValuations } from './three';
import type { CompanyData, Snapshot } from './types';

const KEEP = 750; // כשלוש שנות מסחר

function snapshotAt(data: CompanyData, date: string, price: number, estimated: boolean): Snapshot | null {
  const d = price === data.market.price ? data : { ...data, market: { ...data.market, price } };
  const t = threeValuations(d);
  if (!t || !(price > 0)) return null;
  return {
    date,
    price,
    impliedGrowth: t.market.growth,
    marketMultiple: t.market.multiple,
    ev: t.market.ev,
    financials: t.financials.perShare,
    management: t.management.status === 'ok' ? t.management.perShare : null,
    ...(t.mine ? { mine: t.mine.perShare } : {}),
    ...(estimated ? { estimated: true } : {}),
  };
}

/**
 * רושם את שלוש ההערכות של היום. רשומה אחת ליום: ריצה נוספת באותו יום מעדכנת אותה.
 * history (מחירי סגירה) משלים ימים שקדמו למעקב ועדיין לא נרשמו. הם מחושבים עם הדוחות של היום, ולכן מסומנים כשחזור.
 */
export function recordSnapshot(
  data: CompanyData,
  history: { date: string; close: number }[] = [],
  today = new Date().toISOString().slice(0, 10),
): CompanyData {
  const now = snapshotAt(data, today, data.market.price, false);
  if (!now) return data;
  // ימים משוחזרים מחושבים מחדש בכל רענון שמגיע עם מחירי סגירה, כדי שיתאימו לדוחות העדכניים (למשל אחרי תיקון בדוח)
  const rebuild = history.length > 0;
  const kept = (data.snapshots ?? []).filter((s) => s.date !== today && !(rebuild && s.estimated));
  const have = new Set(kept.map((s) => s.date));
  const firstReal = kept.find((s) => !s.estimated)?.date ?? today;
  const filled = history
    .filter((h) => h.date < firstReal && !have.has(h.date))
    .flatMap((h) => snapshotAt(data, h.date, h.close, true) ?? []);
  return { ...data, snapshots: [...kept, ...filled, now].sort((a, b) => a.date.localeCompare(b.date)).slice(-KEEP) };
}
