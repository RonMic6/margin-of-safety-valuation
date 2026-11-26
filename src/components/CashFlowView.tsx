'use client';

import { useState } from 'react';
import { Num } from './SourceDrawer';
import Waterfall from './Waterfall';
import { fmtCompact, fmtPct } from '@/lib/format';
import { buildCashWaterfall, cashMetrics } from '@/lib/statements';
import type { CashFlowData, HistoryRow, Statements } from '@/lib/types';

const W = 1000;

const SERIES = [
  { key: 'netIncome', label: 'רווח נקי', cls: 's-ni' },
  { key: 'cfo', label: 'תזרים שוטף', cls: 's-cfo' },
  { key: 'fcf', label: 'תזרים חופשי', cls: 's-fcf' },
] as const;

/** רווח נקי מול תזרים לאורך השנים: האם הרווח המדווח באמת הופך למזומן. */
function History({ rows }: { rows: HistoryRow[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const H = 300;
  const TOP = 16;
  const BOTTOM = 34;
  const values = rows.flatMap((r) => SERIES.map((s) => r[s.key] ?? 0));
  const lo = Math.min(0, ...values);
  const hi = Math.max(0, ...values);
  const span = hi - lo || 1;
  const y = (v: number) => TOP + ((hi - v) / span) * (H - TOP - BOTTOM);
  const slot = W / rows.length;
  const bw = Math.min(26, (slot * 0.6) / 3);
  const gap = 2;
  const h = hover != null ? rows[hover] : null;

  return (
    <>
      <div className="legend">
        {SERIES.map((s) => (
          <span key={s.key}>
            <i className={`dot ${s.cls}`} /> {s.label}
          </span>
        ))}
      </div>
      <div className="chart-wrap" style={{ position: 'relative' }}>
        <svg viewBox={`0 0 ${W} ${H}`} className="chart" style={{ direction: 'ltr' }} role="img" aria-label="רווח נקי מול תזרים לאורך השנים">
          <line x1={0} x2={W} y1={y(0)} y2={y(0)} className="axis" />
          {rows.map((r, i) => {
            const x0 = slot * i + (slot - (bw * 3 + gap * 2)) / 2;
            return (
              <g key={r.period} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
                <rect x={slot * i} y={0} width={slot} height={H} className={`hit ${hover === i ? 'on' : ''}`} />
                {SERIES.map((s, j) => {
                  const v = r[s.key];
                  if (v == null) return null;
                  const top = Math.min(y(0), y(v));
                  return (
                    <rect
                      key={s.key}
                      x={x0 + j * (bw + gap)}
                      y={top}
                      width={bw}
                      height={Math.max(1.5, Math.abs(y(v) - y(0)))}
                      rx={3}
                      className={`${s.cls} grow-y`}
                      style={{ animationDelay: `${i * 0.07}s`, transformOrigin: `0 ${y(0)}px` }}
                    />
                  );
                })}
                <text x={slot * i + slot / 2} y={H - 10} textAnchor="middle" className="chart-label">
                  {r.period.replace('FY', '')}
                </text>
              </g>
            );
          })}
        </svg>
        {h && (
          <div className="tooltip" style={{ insetInlineStart: `${Math.min(78, Math.max(2, ((hover! + 0.5) / rows.length) * 100 - 9))}%` }} dir="rtl">
            <strong className="ltr">{h.period}</strong>
            {SERIES.map((s) => (
              <div key={s.key} className="tooltip-row">
                <span>
                  <i className={`dot ${s.cls}`} /> {s.label}
                </span>
                <span className="ltr">{fmtCompact(h[s.key])}</span>
              </div>
            ))}
          </div>
        )}
      </div>
      <details className="segments">
        <summary>הצג כטבלה</summary>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>שנה</th>
                <th className="num">הכנסות</th>
                {SERIES.map((s) => (
                  <th key={s.key} className="num">{s.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.period}>
                  <td className="ltr">{r.period}</td>
                  <td className="num"><span className="ltr">{fmtCompact(r.revenue)}</span></td>
                  {SERIES.map((s) => (
                    <td key={s.key} className="num"><span className="ltr">{fmtCompact(r[s.key])}</span></td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </>
  );
}

export default function CashFlowView({ st, marketCap }: { st: Statements; marketCap: number }) {
  const [period, setPeriod] = useState<'ytd' | 'year'>(st.cashflowYtd ? 'ytd' : 'year');
  const cf = period === 'ytd' && st.cashflowYtd ? st.cashflowYtd : st.cashflow;
  if (!cf) return null;
  const m = cashMetrics(cf, marketCap);

  return (
    <>
      <section className="card reveal accent-teal">
        <div className="card-head">
          <h2>לאן הלך המזומן</h2>
          {st.cashflow && st.cashflowYtd && (
            <div className="tabs small-tabs" role="tablist">
              <button role="tab" aria-selected={period === 'ytd'} className={`tab ${period === 'ytd' ? 'active' : ''}`} onClick={() => setPeriod('ytd')}>
                {st.cashflowYtd.label}
              </button>
              <button role="tab" aria-selected={period === 'year'} className={`tab ${period === 'year' ? 'active' : ''}`} onClick={() => setPeriod('year')}>
                שנת {st.cashflow.end.slice(0, 4)}
              </button>
            </div>
          )}
        </div>

        <div className="kpi-row">
          <div className="kpi">
            <div className="label">תזרים חופשי</div>
            <div className={`value ${m.fcf < 0 ? 'neg' : ''}`}>{period === 'year' ? <Num k="fcf">{fmtCompact(m.fcf)}</Num> : <span className="ltr">{fmtCompact(m.fcf)}</span>}</div>
            <div className="sub">
              {m.fcfMargin != null && (
                <>
                  <span className="ltr">{fmtPct(m.fcfMargin)}</span> מההכנסות
                </>
              )}
            </div>
          </div>
          <div className="kpi">
            <div className="label">תזרים חופשי מול רווח נקי</div>
            <div className="value"><span className="ltr">{m.conversion != null ? `${m.conversion.toFixed(1)}x` : '—'}</span></div>
            <div className="sub">
              רווח נקי <span className="ltr">{fmtCompact(cf.netIncome)}</span>
            </div>
          </div>
          <div className="kpi">
            <div className="label">אחרי תגמול מבוסס מניות</div>
            <div className="value"><span className="ltr">{fmtCompact(m.fcfAfterSbc)}</span></div>
            <div className="sub">
              {cf.sbc != null ? (
                <>
                  תגמול במניות {period === 'year' ? <Num k="sbc">{fmtCompact(cf.sbc)}</Num> : <span className="ltr">{fmtCompact(cf.sbc)}</span>}
                </>
              ) : (
                'לא דווח בנתונים'
              )}
            </div>
          </div>
          <div className="kpi">
            <div className="label">תשואת תזרים חופשי</div>
            <div className="value"><span className="ltr">{fmtPct(m.fcfYield)}</span></div>
            <div className="sub">
              {marketCap > 0 ? (
                <>
                  קצב שנתי <span className="ltr">{fmtCompact(m.annualized)}</span> מול שווי שוק <span className="ltr">{fmtCompact(marketCap)}</span>
                </>
              ) : (
                'חסר מחיר שוק'
              )}
            </div>
          </div>
        </div>

        <Waterfall steps={buildCashWaterfall(cf)} label={`מפל תזרים המזומנים, ${cf.label}`} tone="teal" />
        <p className="muted small">
          תזרים חופשי הוא תזרים שוטף פחות השקעות הוניות (כולל תוכנה). "רכישות חברות" כולל תשלומי תמורה מותנית. "אחר, נטו" הוא ההפרש שמשלים
          לשינוי המדווח במזומן, למשל השקעות לזמן קצר והפרשי שער.
        </p>
      </section>

      {st.history && st.history.length > 1 && (
        <section className="card reveal accent-teal">
          <div className="card-head">
            <h2>האם הרווח הופך למזומן</h2>
            <span className="muted small">רווח נקי מול תזרים, לפי שנים</span>
          </div>
          <History rows={st.history} />
        </section>
      )}
    </>
  );
}
