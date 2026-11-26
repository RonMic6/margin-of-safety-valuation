/**
 * מוצא x בטווח [lo, hi] שעבורו f(x) = target, בהנחה ש‑f מונוטונית בטווח.
 * מחזיר null אם היעד אינו בין ערכי הקצוות.
 */
export function solveFor(
  f: (x: number) => number,
  target: number,
  lo: number,
  hi: number,
  iterations = 80,
): number | null {
  let flo = f(lo) - target;
  const fhi = f(hi) - target;
  if (!Number.isFinite(flo) || !Number.isFinite(fhi)) return null;
  if (flo === 0) return lo;
  if (fhi === 0) return hi;
  if (flo * fhi > 0) return null;
  let a = lo;
  let b = hi;
  for (let i = 0; i < iterations; i++) {
    const mid = (a + b) / 2;
    const fm = f(mid) - target;
    if (!Number.isFinite(fm)) return null;
    if (fm === 0) return mid;
    if (fm * flo < 0) {
      b = mid;
    } else {
      a = mid;
      flo = fm;
    }
  }
  return (a + b) / 2;
}

/** מרווח ביטחון: כמה מהערך נשאר ככרית מעל המחיר. שלילי כשהמחיר גבוה מהערך. */
export function marginOfSafety(valuePerShare: number, price: number): number | null {
  if (!Number.isFinite(valuePerShare) || valuePerShare <= 0 || !(price > 0)) return null;
  return (valuePerShare - price) / valuePerShare;
}

/** תשואה שנתית אם המחיר מתכנס לערך בתוך מספר שנים נתון. */
export function convergenceReturn(valuePerShare: number, price: number, years: number): number | null {
  if (!(valuePerShare > 0) || !(price > 0) || !(years > 0)) return null;
  return Math.pow(valuePerShare / price, 1 / years) - 1;
}
