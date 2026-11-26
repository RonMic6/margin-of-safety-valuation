'use client';

import { useMemo, useState } from 'react';
import { useSource } from './SourceDrawer';
import { fmtCompact } from '@/lib/format';
import type { Flow } from '@/lib/statements';

const W = 1000;
const H = 470;
const NODE_W = 12;
const GAP = 52; // רווח אנכי בין צמתים, משאיר מקום לשתי שורות תווית
const TOP = 40;
const SIDE = 8;

/** תרשים זרימה (Sankey) ב‑SVG. הזרימה משמאל לימין, כמקובל בתרשימי דוחות. */
export default function Sankey({ flow }: { flow: Flow }) {
  const [hover, setHover] = useState<string | null>(null);
  const { refs, open } = useSource();
  // מזהה הצומת בתרשים → מפתח הסימוכין שלו
  const REF: Record<string, string> = { rev: 'revenue', cost: 'costOfRevenue', ni: 'netIncome' };
  const refOf = (id: string, label: string) => REF[id] ?? (label === 'הוצאות ריבית' ? 'interest' : label === 'מסים על ההכנסה' ? 'taxes' : label === 'מחקר ופיתוח' ? 'rnd' : label === 'מכירה, הנהלה וכלליות' ? 'sga' : '');

  const layout = useMemo(() => {
    const value: Record<string, number> = {};
    for (const n of flow.nodes) {
      const inflow = flow.links.filter((l) => l.target === n.id).reduce((s, l) => s + l.value, 0);
      const outflow = flow.links.filter((l) => l.source === n.id).reduce((s, l) => s + l.value, 0);
      value[n.id] = Math.max(inflow, outflow);
    }
    const cols = Math.max(...flow.nodes.map((n) => n.col)) + 1;
    const byCol = Array.from({ length: cols }, (_, c) => flow.nodes.filter((n) => n.col === c));
    const scale = Math.min(
      ...byCol.map((ns) => (H - TOP - 10 - GAP * (ns.length - 1)) / Math.max(1e-9, ns.reduce((s, n) => s + value[n.id], 0))),
    );
    const pos: Record<string, { x: number; y: number; h: number }> = {};
    byCol.forEach((ns, c) => {
      const total = ns.reduce((s, n) => s + value[n.id] * scale, 0) + GAP * (ns.length - 1);
      let y = TOP + (H - TOP - 10 - total) / 2;
      const x = cols === 1 ? W / 2 : SIDE + ((W - 2 * SIDE - NODE_W) * c) / (cols - 1);
      for (const n of ns) {
        const h = Math.max(2, value[n.id] * scale);
        pos[n.id] = { x, y, h };
        y += h + GAP;
      }
    });
    const outOff: Record<string, number> = {};
    const inOff: Record<string, number> = {};
    const bands = flow.links.map((l, i) => {
      const s = pos[l.source];
      const t = pos[l.target];
      const h = Math.max(1, l.value * scale);
      const y0 = s.y + (outOff[l.source] ?? 0);
      const y1 = t.y + (inOff[l.target] ?? 0);
      outOff[l.source] = (outOff[l.source] ?? 0) + h;
      inOff[l.target] = (inOff[l.target] ?? 0) + h;
      const x0 = s.x + NODE_W;
      const x1 = t.x;
      const mx = (x0 + x1) / 2;
      const d = `M${x0},${y0} C${mx},${y0} ${mx},${y1} ${x1},${y1} L${x1},${y1 + h} C${mx},${y1 + h} ${mx},${y0 + h} ${x0},${y0 + h} Z`;
      return { ...l, d, key: `${l.source}-${l.target}-${i}`, delay: flow.nodes.find((n) => n.id === l.source)!.col };
    });
    return { value, pos, bands, cols };
  }, [flow]);

  return (
    <div className="sankey-wrap">
      <svg viewBox={`0 0 ${W} ${H}`} className="sankey" style={{ direction: 'ltr' }} role="img" aria-label="תרשים זרימה של דוח הרווח וההפסד">
        {layout.bands.map((b) => (
          <path
            key={b.key}
            d={b.d}
            className={`flow-band c-${b.color} ${hover && hover !== b.source && hover !== b.target ? 'dim' : ''}`}
            style={{ animationDelay: `${0.15 + b.delay * 0.28}s` }}
          >
            <title>{fmtCompact(b.value)}</title>
          </path>
        ))}
        {flow.nodes.map((n) => {
          const p = layout.pos[n.id];
          const last = n.col === layout.cols - 1 && layout.cols > 1;
          const tx = last ? p.x + NODE_W : p.x;
          return (
            <g
              key={n.id}
              className={`flow-node ${refs[refOf(n.id, n.label)] ? 'clickable' : ''}`}
              onClick={refs[refOf(n.id, n.label)] ? () => open(refOf(n.id, n.label)) : undefined}
              style={{ animationDelay: `${n.col * 0.28}s` }}
              onMouseEnter={() => setHover(n.id)}
              onMouseLeave={() => setHover(null)}
            >
              <rect x={p.x} y={p.y} width={NODE_W} height={p.h} rx={3} className={`c-${n.color}`} />
              <text x={tx} y={p.y - 22} textAnchor={last ? 'end' : 'start'} className="flow-label">
                {n.label}
              </text>
              <text x={tx} y={p.y - 7} textAnchor={last ? 'end' : 'start'} className="flow-value">
                {fmtCompact(layout.value[n.id])}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
