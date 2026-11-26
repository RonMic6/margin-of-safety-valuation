'use client';

import { useMemo, useState } from 'react';
import { useSource } from './SourceDrawer';
import { fmtCompact } from '@/lib/format';
import type { WaterfallStep } from '@/lib/statements';

const W = 1000;
const H = 340;
const TOP = 34;
const BOTTOM = 50;

/**
 * גרף מפל. סכומי ביניים בצבע הפרק; תוספת בירוק ותשלום באדום, עם סימן + או − כך שהכיוון לא תלוי בצבע בלבד.
 * עמודה שיש לה סימוכין ניתנת ללחיצה ופותחת את המקור שלה בדוח.
 */
export default function Waterfall({ steps, label, tone = 'blue' }: { steps: WaterfallStep[]; label: string; tone?: 'blue' | 'violet' | 'teal' }) {
  const [hover, setHover] = useState<number | null>(null);
  const { refs, open } = useSource();

  const bars = useMemo(() => {
    let level = 0;
    const raw = steps.map((s) => {
      if (s.kind === 'total') {
        level = s.value;
        return { ...s, from: 0, to: s.value };
      }
      const from = level;
      level += s.value;
      return { ...s, from, to: level };
    });
    const lo = Math.min(0, ...raw.flatMap((b) => [b.from, b.to]));
    const hi = Math.max(0, ...raw.flatMap((b) => [b.from, b.to]));
    const span = hi - lo || 1;
    const y = (v: number) => TOP + ((hi - v) / span) * (H - TOP - BOTTOM);
    const slot = W / raw.length;
    const bw = Math.min(58, slot * 0.46);
    return {
      zero: y(0),
      slot,
      items: raw.map((b, i) => {
        const top = Math.min(y(b.from), y(b.to));
        return { ...b, i, x: slot * i + (slot - bw) / 2, bw, top, height: Math.max(2, Math.abs(y(b.from) - y(b.to))), yTo: y(b.to) };
      }),
    };
  }, [steps]);

  return (
    <div className="chart-wrap">
      <svg viewBox={`0 0 ${W} ${H}`} className="chart" style={{ direction: 'ltr' }} role="img" aria-label={label}>
        <line x1={0} x2={W} y1={bars.zero} y2={bars.zero} className="axis" />
        {bars.items.map((b) => {
          const next = bars.items[b.i + 1];
          const color = b.kind === 'total' ? `total tone-${tone}` : b.value >= 0 ? 'inflow' : 'outflow';
          const clickable = !!(b.refKey && refs[b.refKey]);
          return (
            <g
              key={b.i}
              onMouseEnter={() => setHover(b.i)}
              onMouseLeave={() => setHover(null)}
              onClick={clickable ? () => open(b.refKey!) : undefined}
              className={`wf-bar ${clickable ? 'clickable' : ''}`}
              style={{ animationDelay: `${b.i * 0.08}s` }}
            >
              <rect x={bars.slot * b.i} y={0} width={bars.slot} height={H} fill="transparent" />
              {next && next.kind === 'delta' && <line x1={b.x + b.bw} x2={next.x} y1={b.yTo} y2={b.yTo} className="connector" />}
              <rect x={b.x} y={b.top} width={b.bw} height={b.height} rx={3} className={`wf-${color} ${hover != null && hover !== b.i ? 'dim' : ''}`} />
              <text x={b.x + b.bw / 2} y={b.top - 8} textAnchor="middle" className="chart-value">
                {b.kind === 'delta' && b.value > 0 ? '+' : ''}
                {fmtCompact(b.value)}
              </text>
              <text x={b.x + b.bw / 2} y={H - 24} textAnchor="middle" className={`chart-label ${b.kind === 'total' ? 'strong' : ''}`}>
                {b.label}
              </text>
              {clickable && <line x1={b.x + 6} x2={b.x + b.bw - 6} y1={H - 14} y2={H - 14} className="click-hint" />}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
