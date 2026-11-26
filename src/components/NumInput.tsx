'use client';

import { useEffect, useState } from 'react';

type Kind = 'num' | 'pct' | 'x';

const show = (v: number | null, scale: number) => (v == null || !Number.isFinite(v) ? '' : String(+(v * scale).toFixed(4)));

/** שדה מספרי. אחוזים מוצגים כ‑8 ונשמרים כ‑0.08. שדה ריק מחזיר null כש‑nullable, אחרת 0. */
export default function NumInput({
  value,
  onChange,
  kind = 'num',
  nullable = false,
  label,
}: {
  value: number | null;
  onChange: (v: number | null) => void;
  kind?: Kind;
  nullable?: boolean;
  label?: string;
}) {
  const scale = kind === 'pct' ? 100 : 1;
  const [text, setText] = useState(show(value, scale));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) setText(show(value, scale));
  }, [value, scale, focused]);

  return (
    <span className="num-input">
      <input
        inputMode="decimal"
        aria-label={label}
        value={text}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onChange={(e) => {
          const t = e.target.value;
          setText(t);
          const trimmed = t.trim().replace(/,/g, '');
          if (trimmed === '') return onChange(nullable ? null : 0);
          const n = Number(trimmed);
          if (Number.isFinite(n)) onChange(n / scale);
        }}
      />
      {kind !== 'num' && <span className="suffix">{kind === 'pct' ? '%' : 'x'}</span>}
    </span>
  );
}
