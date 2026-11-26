'use client';

import { useState } from 'react';
import { Num } from './SourceDrawer';
import Waterfall from './Waterfall';
import { fmtCompact, fmtPct } from '@/lib/format';
import { buildEbitdaBridge } from '@/lib/statements';
import type { Statements } from '@/lib/types';

const W = 1000;
const H = 260;
const PAD = { top: 22, right: 70, bottom: 30, left: 12 };

const LINES = [
  { key: 'gross', label: 'מרווח גולמי', cls: 'm-gross' },
  { key: 'ebitda', label: 'מרווח EBITDA', cls: 'm-ebitda' },
  { key: 'operating', label: 'מרווח תפעולי', cls: 'm-op' },
  { key: 'net', label: 'מרווח נקי', cls: 'm-net' },
] as const;
type LineKey = (typeof LINES)[number]['key'];

/** מרווחים לאורך השנים, כולם על ציר אחד באחוזים מההכנסות. */
function MarginLines({ st }: { st: Statements }) {
  const [hover, setHover] = useState<number | null>(null);
  const refs = st.refs ?? {};
  const at = (key: string, end: string) => refs[key]?.series.find((x) => x.end === end)?.value;
  const years = (refs.revenue?.series ?? []).map((r) => {
    const cost = at('costOfRevenue', r.end);
    const op = at('operatingIncome', r.end);
    const ebitda = at('ebitda', r.end);
    const ni = at('netIncome', r.end);
    const pct = (v: number | undefined) => (v == null || !(r.value > 0) ? null : v / r.value);
    return {
      year: r.end.slice(0, 4),
      values: { gross: cost == null ? null : pct(r.value - cost), ebitda: pct(ebitda), operating: pct(op), net: pct(ni) } as Record<LineKey, number | null>,
    };
  });
  const lines = LINES.filter((l) => years.filter((y) => y.values[l.key] != null).length > 1);
  if (years.length < 2 || !lines.length) return null;

  const all = years.flatMap((y) => lines.map((l) => y.values[l.key]).filter((v): v is number => v != null));
  const lo = Math.min(0, ...all);
  const hi = Math.max(...all) * 1.08;
  const x = (i: number) => PAD.left + ((W - PAD.left - PAD.right) * i) / (years.length - 1);
  const y = (v: number) => PAD.top + ((hi - v) / (hi - lo || 1)) * (H - PAD.top - PAD.bottom);
  const last = years.length - 1;

  return (
    <>
      <div className="legend">
        {lines.map((l) => (
          <span key={l.key}><i className={`dot ${l.cls}`} /> {l.label}</span>
        ))}
      </div>
      <div className="chart-wrap" style={{ position: 'relative' }}>
        <svg viewBox={`0 0 ${W} ${H}`} className="chart" style={{ direction: 'ltr' }} role="img" aria-label="מרווחי רווחיות לאורך השנים" onMouseLeave={() => setHover(null)}>
          {lo < 0 && <line x1={PAD.left} x2={W - PAD.right} y1={y(0)} y2={y(0)} className="axis" />}
          {hover != null && <line x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={H - PAD.bottom} className="crosshair" />}
          {lines.map((l) => {
            const pts = years.map((yr, i) => ({ i, v: yr.values[l.key] })).filter((p): p is { i: number; v: number } => p.v != null);
            const d = pts.map((p, j) => `${j ? 'L' : 'M'}${x(p.i)},${y(p.v)}`).join(' ');
            const end = pts[pts.length - 1];
            return (
              <g key={l.key} className={l.cls}>
                <path d={d} className="line draw" pathLength={1} />
                {pts.map((p) => (
                  <circle key={p.i} cx={x(p.i)} cy={y(p.v)} r={hover === p.i ? 5 : 3.5} className="point" />
                ))}
                {end.i === last && (
                  <text x={x(last) + 10} y={y(end.v) + 4} className="chart-value">{fmtPct(end.v, 0)}</text>
                )}
              </g>
            );
          })}
          {years.map((yr, i) => (
            <g key={yr.year}>
              <rect x={x(i) - (W / years.length) / 2} y={0} width={W / years.length} height={H} fill="transparent" onMouseEnter={() => setHover(i)} />
              <text x={x(i)} y={H - 8} textAnchor="middle" className="chart-label">{yr.year}</text>
            </g>
          ))}
        </svg>
        {hover != null && (
          <div className="tooltip" style={{ insetInlineStart: `${Math.min(76, Math.max(2, (x(hover) / W) * 100 - 9))}%` }} dir="rtl">
            <strong className="ltr">{years[hover].year}</strong>
            {lines.map((l) => (
              <div key={l.key} className="tooltip-row">
                <span><i className={`dot ${l.cls}`} /> {l.label}</span>
                <span className="ltr">{fmtPct(years[hover].values[l.key])}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}

export default function EbitdaView({ st, enterpriseValue, netDebt }: { st: Statements; enterpriseValue: number | null; netDebt: number }) {
  const inc = st.income;
  const steps = buildEbitdaBridge(inc);
  const ebitda = inc.ebitda ?? (steps ? steps[steps.length - 1].value : null);
  if (!steps || ebitda == null) {
    return (
      <section className="card reveal accent-violet">
        <h2>EBITDA</h2>
        <p className="muted">בנתוני החברה לא דווחה שורת פחת והפחתות, ולכן אי אפשר לחשב EBITDA. לחץ "רענון נתונים" אם הדוח יובא לפני העדכון האחרון.</p>
      </section>
    );
  }
  const gross = inc.costOfRevenue != null ? inc.revenue - inc.costOfRevenue : null;
  const ratio = (a: number | null, b: number) => (a == null || !(b > 0) ? null : a / b);
  const multiple = enterpriseValue != null && ebitda > 0 ? enterpriseValue / ebitda : null;
  const leverage = ebitda > 0 ? netDebt / ebitda : null;

  return (
    <section className="card reveal accent-violet">
      <div className="card-head">
        <h2>מהרווח הנקי ל‑EBITDA</h2>
        <span className="muted small">שנת {st.source.fy} · לחץ על מספר כדי לראות את המקור שלו בדוח</span>
      </div>

      <div className="kpi-row">
        <div className="kpi">
          <div className="label">EBITDA</div>
          <div className="value"><Num k="ebitda">{fmtCompact(ebitda)}</Num></div>
          <div className="sub"><span className="ltr">{fmtPct(ratio(ebitda, inc.revenue))}</span> מההכנסות</div>
        </div>
        <div className="kpi">
          <div className="label">רווח גולמי</div>
          <div className="value"><Num k="costOfRevenue">{fmtCompact(gross)}</Num></div>
          <div className="sub"><span className="ltr">{fmtPct(ratio(gross, inc.revenue))}</span> מההכנסות</div>
        </div>
        <div className="kpi">
          <div className="label">רווח תפעולי</div>
          <div className="value"><Num k="operatingIncome">{fmtCompact(inc.operatingIncome ?? null)}</Num></div>
          <div className="sub"><span className="ltr">{fmtPct(ratio(inc.operatingIncome ?? null, inc.revenue))}</span> מההכנסות</div>
        </div>
        <div className="kpi">
          <div className="label">שווי פעילות חלקי EBITDA</div>
          <div className="value"><span className="ltr">{multiple != null ? `${multiple.toFixed(1)}x` : '—'}</span></div>
          <div className="sub">{enterpriseValue != null ? <>שווי פעילות לפי השוק <span className="ltr">{fmtCompact(enterpriseValue)}</span></> : 'חסר מחיר שוק'}</div>
        </div>
        <div className="kpi">
          <div className="label">חוב נטו חלקי EBITDA</div>
          <div className={`value ${leverage != null && leverage > 4 ? 'amber' : ''}`}><span className="ltr">{leverage != null ? `${leverage.toFixed(1)}x` : '—'}</span></div>
          <div className="sub">חוב נטו <span className="ltr">{fmtCompact(netDebt)}</span></div>
        </div>
      </div>

      <Waterfall steps={steps} label="הגשר מהרווח הנקי ל‑EBITDA" tone="violet" />
      <p className="muted small">
        זהו EBITDA לפי הדוח, בלי התאמות של ההנהלה. EBITDA "מתואם" שחברות מציגות מוסיף בחזרה גם תגמול במניות והוצאות חד‑פעמיות, ולכן הוא גבוה יותר.
      </p>

      <h3 style={{ marginTop: 22 }}>המרווחים לאורך השנים</h3>
      <MarginLines st={st} />
    </section>
  );
}
