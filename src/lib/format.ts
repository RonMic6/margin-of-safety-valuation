import type { DriverFormat } from './defaults';

const DASH = '—';

export function fmtMoney(n: number | null | undefined, digits = 0): string {
  if (n == null || !Number.isFinite(n)) return DASH;
  return n.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export function fmtPrice(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return DASH;
  return '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function fmtPct(n: number | null | undefined, digits = 1): string {
  if (n == null || !Number.isFinite(n)) return DASH;
  return (n * 100).toFixed(digits) + '%';
}

/** סכום במיליוני דולר בתצוגה קצרה: $2.51B או $571.2M. */
export function fmtCompact(millions: number | null | undefined): string {
  if (millions == null || !Number.isFinite(millions)) return DASH;
  const sign = millions < 0 ? '-' : '';
  const a = Math.abs(millions);
  if (a >= 1e6) return `${sign}$${(a / 1e6).toFixed(2)}T`;
  if (a >= 1000) return `${sign}$${(a / 1000).toFixed(2)}B`;
  return `${sign}$${a.toFixed(a >= 100 ? 1 : 2)}M`;
}

/** מספר מניות במיליונים. */
export function fmtShares(millions: number | null | undefined): string {
  if (millions == null || !Number.isFinite(millions)) return DASH;
  return millions >= 10 ? `${millions.toFixed(1)}M` : `${millions.toFixed(2)}M`;
}

export function fmtDriver(n: number | null | undefined, format: DriverFormat): string {
  if (n == null || !Number.isFinite(n)) return DASH;
  if (format === 'pct') return fmtPct(n);
  if (format === 'x') return n.toFixed(2) + 'x';
  return fmtMoney(n, 2);
}
