'use client';

import { useEffect, useRef, useState } from 'react';

/** מספר שמתגלגל בעדינות מהערך הקודם לחדש. format מקבל את הערך הרגעי ומחזיר טקסט. */
export default function CountUp({ value, format }: { value: number | null; format: (n: number | null) => string }) {
  const [shown, setShown] = useState<number | null>(value);
  const from = useRef<number>(0);

  useEffect(() => {
    if (value == null || !Number.isFinite(value)) {
      setShown(value);
      return;
    }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      from.current = value;
      setShown(value);
      return;
    }
    const start = from.current;
    const t0 = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / 700);
      const eased = 1 - Math.pow(1 - p, 3);
      const cur = start + (value - start) * eased;
      from.current = cur;
      setShown(cur);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);

  return <span className="ltr">{format(shown)}</span>;
}
