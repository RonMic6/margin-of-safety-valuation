'use client';

import { useMemo, useState } from 'react';
import NumInput from './NumInput';
import { defaultDilutionModel, dilutedAt, dilutionFlags } from '@/lib/dilution';
import { fmtPct, fmtPrice, fmtShares } from '@/lib/format';
import type { CompanyData, DilutionInstrument, DilutionModel, InstrumentType } from '@/lib/types';
import { valueCompany } from '@/lib/valuation';

const TYPE_LABEL: Record<InstrumentType, string> = { option: 'אופציות', rsu: 'מניות חסומות', warrant: 'כתבי אופציה', convertible: 'אג"ח להמרה' };
const W = 1000;
const H = 280;
const PAD = { top: 26, right: 18, bottom: 30, left: 64 };
const uid = () => (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2));

/** כמה מניות יהיו בכל מחיר מניה. המדרגות הן המקומות שבהם מכשיר נכנס לכסף. */
function DilutionCurve({ model, price, value }: { model: DilutionModel; price: number; value: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const strikes = model.instruments.map((i) => i.strike).filter((s) => s > 0);
  const maxX = Math.max(price, Number.isFinite(value) ? value : 0, ...strikes, 1) * 1.6;
  const N = 200;
  const pts = useMemo(() => Array.from({ length: N + 1 }, (_, k) => ({ x: (maxX * k) / N, y: dilutedAt(model, (maxX * k) / N).shares })), [model, maxX]);
  const lo = model.baseShares;
  const hi = Math.max(...pts.map((p) => p.y), lo * 1.01);
  const X = (v: number) => PAD.left + ((W - PAD.left - PAD.right) * v) / maxX;
  const Y = (v: number) => PAD.top + ((hi - v) / (hi - lo)) * (H - PAD.top - PAD.bottom);
  const d = pts.map((p, k) => `${k ? 'L' : 'M'}${X(p.x)},${Y(p.y)}`).join(' ');
  const area = `${d} L${X(maxX)},${Y(lo)} L${X(0)},${Y(lo)} Z`;
  const h = hover != null ? pts[hover] : null;
  const marks = [
    { v: price, label: 'מחיר השוק', cls: 'mark-price' },
    { v: value, label: 'הערך שלי', cls: 'mark-value' },
  ].filter((m) => m.v > 0 && Number.isFinite(m.v));

  return (
    <div className="chart-wrap" style={{ position: 'relative' }}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="chart"
        style={{ direction: 'ltr' }}
        role="img"
        aria-label="מספר המניות בדילול מלא לפי מחיר המניה"
        onMouseLeave={() => setHover(null)}
        onMouseMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          const vx = ((e.clientX - box.left) / box.width) * W;
          setHover(Math.max(0, Math.min(N, Math.round(((vx - PAD.left) / (W - PAD.left - PAD.right)) * N))));
        }}
      >
        <line x1={PAD.left} x2={W - PAD.right} y1={Y(lo)} y2={Y(lo)} className="axis" />
        <text x={PAD.left - 8} y={Y(lo) + 4} textAnchor="end" className="chart-label">{fmtShares(lo)}</text>
        <text x={PAD.left - 8} y={Y(hi) + 4} textAnchor="end" className="chart-label">{fmtShares(hi)}</text>
        <path d={area} className="area dil-area" />
        <path d={d} className="line dil-line" />
        {marks.map((m) => (
          <g key={m.label} className={m.cls}>
            <line x1={X(m.v)} x2={X(m.v)} y1={PAD.top - 8} y2={H - PAD.bottom} className="vmark" />
            <circle cx={X(m.v)} cy={Y(dilutedAt(model, m.v).shares)} r={5} className="point" />
            <text x={X(m.v) + 6} y={PAD.top - 12} className="chart-label strong">{m.label} {fmtPrice(m.v)}</text>
          </g>
        ))}
        {h && <line x1={X(h.x)} x2={X(h.x)} y1={PAD.top} y2={H - PAD.bottom} className="crosshair" />}
        {[0, 0.25, 0.5, 0.75, 1].map((t) => (
          <text key={t} x={X(maxX * t)} y={H - 8} textAnchor="middle" className="chart-label">{fmtPrice(maxX * t)}</text>
        ))}
      </svg>
      {h && (
        <div className="tooltip" style={{ insetInlineStart: `${Math.min(74, Math.max(2, (X(h.x) / W) * 100 - 10))}%` }} dir="rtl">
          <strong>במחיר <span className="ltr">{fmtPrice(h.x)}</span></strong>
          <div className="tooltip-row"><span>מניות בדילול מלא</span><span className="ltr">{fmtShares(h.y)}</span></div>
          <div className="tooltip-row"><span>דילול</span><span className="ltr">{fmtPct(h.y / model.baseShares - 1)}</span></div>
        </div>
      )}
    </div>
  );
}

export default function DilutionEngine({ data, onChange }: { data: CompanyData; onChange: (m: DilutionModel) => void }) {
  const model = data.dilutionModel;
  const base = useMemo(() => valueCompany(data), [data]);

  if (!model) {
    return (
      <section className="card reveal accent-amber">
        <h2>מנוע הדילול</h2>
        <p className="muted">מחשב כמה מניות יהיו בפועל בכל מחיר: אופציות, מניות חסומות ואג"ח להמרה.</p>
        <button
          className="btn"
          onClick={() => onChange(data.statements ? defaultDilutionModel(data.statements) : { baseShares: data.market.dilutedShares, instruments: [] })}
        >
          בנה מודל דילול
        </button>
      </section>
    );
  }

  const price = data.market.price;
  const value = base.perShare;
  const atMarket = dilutedAt(model, price);
  const atValue = base.dilution;
  const antidilutive = data.statements?.dilution.instruments.filter((i) => i.status === 'excluded').reduce((s, i) => s + i.shares, 0) ?? 0;
  const flags = dilutionFlags(model, price, antidilutive);
  const set = (p: Partial<DilutionModel>) => onChange({ ...model, ...p });
  const setIns = (id: string, p: Partial<DilutionInstrument>) => set({ instruments: model.instruments.map((i) => (i.id === id ? { ...i, ...p } : i)) });
  const add = (type: InstrumentType) =>
    set({ instruments: [...model.instruments, { id: uid(), type, name: TYPE_LABEL[type], count: 0, strike: 0, face: 0, inDebt: type === 'convertible', source: 'הוזן ידנית' }] });

  return (
    <section className="card reveal accent-amber">
      <div className="card-head">
        <div>
          <div className="eyebrow">מנוע הדילול</div>
          <h2>כמה מניות יהיו באמת, ובאיזה מחיר</h2>
        </div>
        <span className="muted small">הערך למניה בכל האתר מחושב לפי המספר הזה</span>
      </div>

      <div className="kpi-row">
        <div className="kpi">
          <div className="label">מניות במחזור</div>
          <div className="value"><NumInput label="מניות במחזור" value={model.baseShares} onChange={(v) => set({ baseShares: v ?? 0 })} /></div>
          <div className="sub">מיליונים, לפני כל מכשיר</div>
        </div>
        <div className="kpi">
          <div className="label">בדילול מלא, במחיר השוק</div>
          <div className="value"><span className="ltr">{price > 0 ? fmtShares(atMarket.shares) : '—'}</span></div>
          <div className="sub">{price > 0 ? <>תוספת של <span className="ltr">{fmtPct(atMarket.shares / model.baseShares - 1)}</span></> : 'חסר מחיר שוק'}</div>
        </div>
        <div className="kpi">
          <div className="label">בדילול מלא, בערך שלי</div>
          <div className="value"><span className="ltr">{atValue ? fmtShares(atValue.shares) : '—'}</span></div>
          <div className="sub">{atValue ? <>תוספת של <span className="ltr amber">{fmtPct(atValue.shares / model.baseShares - 1)}</span></> : ''}</div>
        </div>
        <div className="kpi">
          <div className="label">ערך למניה אחרי דילול</div>
          <div className="value"><span className="ltr">{fmtPrice(value)}</span></div>
          <div className="sub">
            לפני דילול <span className="ltr">{fmtPrice(Number.isFinite(base.bridge.equity) ? base.bridge.equity / model.baseShares : null)}</span>
            {atValue && atValue.debtRemoved > 0 && <> · חוב שהומר <span className="ltr">{atValue.debtRemoved.toFixed(0)}M</span></>}
          </div>
        </div>
      </div>

      {flags.map((f, i) => (
        <div key={i} className={`notice ${f.level}`}>{f.message}</div>
      ))}

      <h3 style={{ marginTop: 18 }}>מספר המניות לפי מחיר המניה</h3>
      <DilutionCurve model={model} price={price} value={value} />
      <p className="muted small">
        אופציות נספרות בשיטת האוצר: רק ההפרש בין המניות שנוצרות לבין אלה שאפשר לרכוש בחזרה בתמורת המימוש. מניות חסומות נספרות במלואן. אג"ח להמרה
        הופך למניות רק מעל מחיר ההמרה, ואז הקרן שלו יורדת מהחוב.
      </p>

      <h3 style={{ marginTop: 18 }}>המכשירים</h3>
      {model.instruments.length > 0 && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>סוג</th><th>שם</th><th>כמות (מיליונים)</th><th>מחיר מימוש / המרה ($)</th><th>קרן האג"ח ($M)</th><th>נספר כחוב</th><th>תוספת בערך שלי</th><th></th>
              </tr>
            </thead>
            <tbody>
              {model.instruments.map((i) => (
                <tr key={i.id}>
                  <td>
                    <select value={i.type} onChange={(e) => setIns(i.id, { type: e.target.value as InstrumentType })} aria-label="סוג המכשיר">
                      {(Object.keys(TYPE_LABEL) as InstrumentType[]).map((t) => (
                        <option key={t} value={t}>{TYPE_LABEL[t]}</option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <input value={i.name} onChange={(e) => setIns(i.id, { name: e.target.value })} aria-label="שם המכשיר" />
                    {i.source && <div className="muted small">{i.source}</div>}
                  </td>
                  <td><NumInput label="כמות" value={i.count} onChange={(v) => setIns(i.id, { count: v ?? 0 })} /></td>
                  <td>{i.type === 'rsu' ? <span className="muted">—</span> : <NumInput label="מחיר מימוש או המרה" value={i.strike} onChange={(v) => setIns(i.id, { strike: v ?? 0 })} />}</td>
                  <td>{i.type === 'convertible' ? <NumInput label="קרן האג״ח" value={i.face} onChange={(v) => setIns(i.id, { face: v ?? 0 })} /> : <span className="muted">—</span>}</td>
                  <td>
                    {i.type === 'convertible' ? (
                      <input type="checkbox" checked={i.inDebt} onChange={(e) => setIns(i.id, { inDebt: e.target.checked })} aria-label="הקרן נספרת כחוב במפת הערך" />
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </td>
                  <td><span className="ltr">{atValue ? fmtShares(atValue.added[i.id] ?? 0) : '—'}</span></td>
                  <td><button className="link" onClick={() => set({ instruments: model.instruments.filter((x) => x.id !== i.id) })}>הסרה</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="row" style={{ marginTop: 12 }}>
        {(Object.keys(TYPE_LABEL) as InstrumentType[]).map((t) => (
          <button key={t} className="btn ghost" onClick={() => add(t)}>+ {TYPE_LABEL[t]}</button>
        ))}
      </div>
    </section>
  );
}
