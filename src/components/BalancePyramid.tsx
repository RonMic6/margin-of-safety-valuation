'use client';

import { Num, useSource } from './SourceDrawer';
import { fmtCompact, fmtPct } from '@/lib/format';
import type { BalanceData, ClaimTier } from '@/lib/types';

const W = 520;
const H = 380;
const TOP_W = 0.3; // רוחב ראש הפירמידה ביחס לבסיס
const MIN_H = 34;

const TIER_NOTE: Record<ClaimTier, string> = {
  debt: 'מקבל ראשון',
  lease: 'התחייבות חוזית',
  otherLiability: 'ספקים, מקדמות ואחר',
  preferred: 'לפני המניות הרגילות',
  minority: 'חלקם של אחרים בחברות הבנות',
  equity: 'מה שנשאר — מקבל אחרון',
};

/** פירמידת התביעות על נכסי החברה: מי מקבל ראשון למעלה, בעלי המניות בבסיס. */
export function ClaimsPyramid({ balance }: { balance: BalanceData }) {
  const { refs, open } = useSource();
  const REF: Partial<Record<ClaimTier, string>> = { debt: 'debt', lease: 'lease', preferred: 'preferred', minority: 'minority', equity: 'equity' };
  const layers = balance.claims.map((c) => ({ ...c, shown: Math.max(0, c.value) }));
  const total = layers.reduce((s, l) => s + l.shown, 0) || 1;
  // גובה יחסי לערך, עם מינימום כדי שכל שכבה תישאר קריאה
  const free = H - MIN_H * layers.length;
  let y = 0;
  const shapes = layers.map((l, i) => {
    const h = MIN_H + (free * l.shown) / total;
    const widthAt = (yy: number) => W * (TOP_W + ((1 - TOP_W) * yy) / H);
    const w0 = widthAt(y);
    const w1 = widthAt(y + h);
    const pts = `${(W - w0) / 2},${y} ${(W + w0) / 2},${y} ${(W + w1) / 2},${y + h - 3} ${(W - w1) / 2},${y + h - 3}`;
    const shape = { ...l, pts, cy: y + h / 2, i };
    y += h;
    return shape;
  });

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="pyramid" style={{ direction: 'ltr' }} role="img" aria-label="פירמידת התביעות על נכסי החברה">
      {shapes.map((s) => (
        <g
          key={s.tier}
          className={`pyramid-layer ${REF[s.tier] && refs[REF[s.tier]!] ? 'clickable' : ''}`}
          style={{ animationDelay: `${s.i * 0.14}s` }}
          onClick={REF[s.tier] && refs[REF[s.tier]!] ? () => open(REF[s.tier]!) : undefined}
        >
          <polygon points={s.pts} className={`tier-${s.tier}`} />
          <text x={W / 2} y={s.cy - 2} textAnchor="middle" className="pyramid-label">
            {s.label}
          </text>
          <text x={W / 2} y={s.cy + 13} textAnchor="middle" className="pyramid-value">
            {fmtCompact(s.value)} · {fmtPct(s.value / balance.totalAssets, 0)}
          </text>
          <title>{TIER_NOTE[s.tier]}</title>
        </g>
      ))}
    </svg>
  );
}

/** ממה בנויים הנכסים: פסים אופקיים יחסיים לסך המאזן. */
export function AssetBars({ balance }: { balance: BalanceData }) {
  const max = Math.max(...balance.assets.map((a) => a.value), 1);
  return (
    <div className="bars">
      {balance.assets.map((a, i) => (
        <div key={a.key} className="bar-row">
          <div className="bar-head">
            <span>{a.label}</span>
            <span>
              <Num k={a.key}>{fmtCompact(a.value)}</Num> <span className="ltr">· {fmtPct(a.value / balance.totalAssets, 0)}</span>
            </span>
          </div>
          <div className="bar-track">
            <div
              className={`bar-fill ${a.key === 'equityMethod' ? 'highlight' : ''}`}
              style={{ width: `${(a.value / max) * 100}%`, animationDelay: `${0.1 + i * 0.08}s` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
