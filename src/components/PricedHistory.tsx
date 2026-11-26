'use client';

import { useState } from 'react';
import { fmtPct, fmtPrice } from '@/lib/format';
import type { Snapshot } from '@/lib/types';

const W = 640, H = 120, PAD = { l: 8, r: 8, t: 14, b: 8 };
const day = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(2, 4)}`;

/** איך מה שהשוק מתמחר השתנה מיום ליום: הצמיחה שהמחיר מגלם, לצד המחיר עצמו. */
export default function PricedHistory({ snapshots }: { snapshots: Snapshot[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const rows = snapshots.filter((s) => s.impliedGrowth != null && Number.isFinite(s.impliedGrowth));
  const last = snapshots.at(-1);
  if (!last) return null;

  if (rows.length < 2) {
    return (
      <div className="priced">
        <div className="priced-head">
          <strong>מה השוק מתמחר לאורך זמן</strong>
          <span className="muted small">
            המעקב התחיל ב‑<span className="ltr">{day(last.date)}</span>. בכל ריצה יומית נרשמת כאן הצמיחה שהמחיר מגלם, והגרף יופיע מהיום השני.
          </span>
        </div>
      </div>
    );
  }

  const gs = rows.map((r) => r.impliedGrowth as number);
  const lo = Math.min(...gs), hi = Math.max(...gs);
  const span = hi - lo || 0.01;
  const x = (i: number) => PAD.l + (i / (rows.length - 1)) * (W - PAD.l - PAD.r);
  const y = (g: number) => PAD.t + (1 - (g - lo) / span) * (H - PAD.t - PAD.b);
  const path = rows.map((r, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(r.impliedGrowth as number).toFixed(1)}`).join(' ');
  const first = rows[0], end = rows[rows.length - 1];
  const shown = hover != null ? rows[hover] : end;
  const dG = (end.impliedGrowth as number) - (first.impliedGrowth as number);
  const dP = first.price > 0 ? end.price / first.price - 1 : 0;

  return (
    <div className="priced">
      <div className="priced-head">
        <strong>מה השוק מתמחר לאורך זמן</strong>
        <span className="muted small">
          מאז <span className="ltr">{day(first.date)}</span> המחיר {dP >= 0 ? 'עלה' : 'ירד'} ב‑<span className="ltr">{fmtPct(Math.abs(dP), 0)}</span>,
          והצמיחה שהוא מגלם עברה מ‑<span className="ltr">{fmtPct(first.impliedGrowth)}</span> ל‑<span className="ltr">{fmtPct(end.impliedGrowth)}</span>
          {' '}({dG >= 0 ? 'עלייה' : 'ירידה'} של <span className="ltr">{Math.abs(dG * 100).toFixed(1)}</span> נקודות אחוז).
        </span>
      </div>
      <div className="priced-read">
        <span className="ltr">{day(shown.date)}</span>
        <span>מחיר <b className="ltr">{fmtPrice(shown.price)}</b></span>
        <span>צמיחה מגולמת <b className="ltr">{fmtPct(shown.impliedGrowth)}</b></span>
        {shown.marketMultiple != null && <span>מכפיל <b className="ltr">{shown.marketMultiple.toFixed(1)}x</b></span>}
      </div>
      {rows.some((r) => r.estimated) && (
        <span className="muted small">הימים שלפני תחילת המעקב שוחזרו ממחירי הסגירה ומהדוחות של היום.</span>
      )}
      <svg
        viewBox={`0 0 ${W} ${H}`} className="priced-chart" role="img" aria-label="הצמיחה שהמחיר מגלם לאורך זמן"
        onMouseLeave={() => setHover(null)}
        onMouseMove={(e) => {
          const b = e.currentTarget.getBoundingClientRect();
          const f = ((e.clientX - b.left) / b.width) * W;
          setHover(Math.max(0, Math.min(rows.length - 1, Math.round(((f - PAD.l) / (W - PAD.l - PAD.r)) * (rows.length - 1)))));
        }}
      >
        <path d={path} fill="none" stroke="#5b8def" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        {hover != null && <line x1={x(hover)} x2={x(hover)} y1={PAD.t - 6} y2={H - PAD.b} stroke="currentColor" strokeOpacity="0.25" />}
        <circle cx={x(hover ?? rows.length - 1)} cy={y(shown.impliedGrowth as number)} r="4.5" fill="#5b8def" stroke="var(--bg)" strokeWidth="2" />
      </svg>
    </div>
  );
}
