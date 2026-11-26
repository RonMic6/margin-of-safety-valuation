'use client';

import { useMemo, useState } from 'react';
import { type LabInputs, type Metric, impliedGrowth, impliedOpMargin, labResult } from '@/lib/compound';
import { fmtCompact, fmtPct } from '@/lib/format';
import type { CompanyData } from '@/lib/types';

const METRICS: { key: Metric; label: string; unit: string; basis: string }[] = [
  { key: 'ebitda', label: 'EV/EBITDA', unit: 'EBITDA', basis: 'שווי הפעילות' },
  { key: 'ebit', label: 'EV/EBIT', unit: 'רווח תפעולי', basis: 'שווי הפעילות' },
  { key: 'pe', label: 'P/E', unit: 'רווח נקי', basis: 'שווי השוק' },
];
const W = 1000;
const H = 300;
const PAD = { top: 20, right: 96, bottom: 28, left: 10 };
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const x1 = (v: number | null) => (v == null || !Number.isFinite(v) ? '—' : `${v.toFixed(1)}x`);

function Slider({
  label, value, min, max, step, onChange, format, disabled = false, hint,
}: {
  label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void;
  format: (v: number) => string; disabled?: boolean; hint?: string;
}) {
  return (
    <label className={`slider ${disabled ? 'locked' : ''}`}>
      <span className="slider-head">
        <span>{label}</span>
        <strong className="ltr">{format(value)}</strong>
      </span>
      <input type="range" dir="ltr" min={min} max={max} step={step} value={clamp(value, min, max)} disabled={disabled} onChange={(e) => onChange(Number(e.target.value))} />
      {hint && <span className="slider-hint">{hint}</span>}
    </label>
  );
}

/** מעבדת הריבית דריבית: איך צמיחה ומרווחים מצטברים לרווח, ומה זה אומר על המכפיל שאפשר לשלם היום. */
export default function CompoundLab({ data, marketCap, enterpriseValue }: { data: CompanyData; marketCap: number; enterpriseValue: number }) {
  const inc = data.statements?.income;
  const base = useMemo(() => {
    const revenue0 = inc?.revenue || data.base.revenue;
    const da = inc?.da ?? 0;
    const op = inc?.operatingIncome ?? (data.base.ebitda ? data.base.ebitda - da : null);
    const hist = data.statements?.history?.filter((h) => h.revenue && h.revenue > 0) ?? [];
    const cagr = hist.length > 1 ? Math.pow(hist[hist.length - 1].revenue! / hist[0].revenue!, 1 / (hist.length - 1)) - 1 : null;
    return {
      revenue0,
      grossMargin0: inc?.costOfRevenue != null && revenue0 > 0 ? (revenue0 - inc.costOfRevenue) / revenue0 : 0.5,
      opMargin0: op != null && revenue0 > 0 ? op / revenue0 : 0.15,
      daPct: revenue0 > 0 ? da / revenue0 : 0,
      interest: inc?.interest ?? 0,
      cagr,
    };
  }, [inc, data.base, data.statements?.history]);

  const marketValueOf = (m: Metric) => (m === 'pe' ? marketCap : enterpriseValue);
  const startMultiple = (m: Metric) => {
    const probe = labResult({ ...base, taxRate: 0.21, years: 1, growth: 0, grossMarginEnd: base.grossMargin0, opMarginEnd: base.opMargin0, requiredReturn: 0.1, exitMultiple: 10, metric: m }, marketValueOf(m));
    return probe.todayMultiple != null ? clamp(Math.round(probe.todayMultiple * 2) / 2, 3, 40) : 10;
  };

  const [mode, setMode] = useState<'value' | 'implied'>('value');
  const [metric, setMetric] = useState<Metric>('ebitda');
  const [years, setYears] = useState(10);
  const [growth, setGrowth] = useState(() => clamp(Math.round((base.cagr ?? 0.05) * 200) / 200, -0.1, 0.4));
  const [gmEnd, setGmEnd] = useState(base.grossMargin0);
  const [omEnd, setOmEnd] = useState(base.opMargin0);
  const [required, setRequired] = useState(0.1);
  const [exitMultiple, setExitMultiple] = useState(() => startMultiple('ebitda'));
  const [hover, setHover] = useState<number | null>(null);

  const marketValue = marketValueOf(metric);
  const meta = METRICS.find((m) => m.key === metric)!;
  const inputs: LabInputs = { ...base, taxRate: 0.21, years, growth, grossMarginEnd: Math.max(gmEnd, omEnd), opMarginEnd: omEnd, requiredReturn: required, exitMultiple, metric };
  const solvedGrowth = mode === 'implied' ? impliedGrowth(inputs, marketValue) : null;
  const active = mode === 'implied' && solvedGrowth != null ? { ...inputs, growth: solvedGrowth } : inputs;
  const r = labResult(active, marketValue);
  const marginAtHistory = mode === 'implied' && base.cagr != null ? impliedOpMargin({ ...inputs, growth: base.cagr }, marketValue) : null;

  // ---- גרף ההצטברות: בסיס, אפקט הצמיחה, אפקט המרווח ----
  const n = r.rows.length - 1;
  const growthOnly = r.rows.map((row) => (r.m0 > 0 ? r.m0 * Math.pow(1 + active.growth, row.year) : null));
  const ys = [0, ...r.rows.map((row) => row.metric), ...growthOnly.filter((v): v is number => v != null)];
  const lo = Math.min(...ys);
  const hi = Math.max(...ys) * 1.06 || 1;
  const X = (t: number) => PAD.left + ((W - PAD.left - PAD.right) * t) / n;
  const Y = (v: number) => PAD.top + ((hi - v) / (hi - lo || 1)) * (H - PAD.top - PAD.bottom);
  const path = (vals: number[]) => vals.map((v, t) => `${t ? 'L' : 'M'}${X(t)},${Y(v)}`).join(' ');
  const band = (top: number[], bottom: number[]) => `${path(top)} ${bottom.map((v, t) => `L${X(n - t)},${Y(bottom[n - t])}`).join(' ')} Z`;
  const actual = r.rows.map((row) => row.metric);
  const decomposed = r.m0 > 0;
  const baseLine = r.rows.map(() => r.m0);
  const gOnly = growthOnly as number[];
  const marginUp = decomposed && actual[n] >= gOnly[n];
  const hv = hover != null ? r.rows[hover] : null;

  const verdict = (() => {
    if (!(marketValue > 0)) return 'חסר מחיר שוק. לחץ "רענון נתונים" כדי למשוך אותו.';
    if (mode === 'implied') {
      if (solvedGrowth == null) return 'בהנחות האלה אין צמיחה סבירה שמצדיקה את המחיר.';
      return `כדי שהמחיר של היום יניב ${fmtPct(required, 0)} בשנה, ההכנסות צריכות לצמוח ${fmtPct(solvedGrowth)} בשנה במשך ${years} שנים.`;
    }
    if (r.expectedReturn == null) return 'בהנחות האלה המדד שלילי בסוף התקופה, ולכן אין שווי יציאה.';
    return `בהנחות האלה, קנייה ב${meta.basis} של היום מניבה ${fmtPct(r.expectedReturn)} בשנה, מול תשואה נדרשת של ${fmtPct(required, 0)}.`;
  })();

  const partTotal = r.expectedReturn;
  const parts = [
    { label: 'צמיחת הכנסות', value: r.parts.growth, cls: 'p-growth' },
    { label: 'שינוי במרווח', value: r.parts.margin, cls: 'p-margin' },
    { label: 'שינוי במכפיל', value: r.parts.multiple, cls: 'p-multiple' },
  ];
  const maxPart = Math.max(0.01, ...parts.map((p) => Math.abs(p.value ?? 0)), Math.abs(partTotal ?? 0), required);

  return (
    <section className="card reveal lab accent-violet">
      <div className="card-head">
        <div>
          <div className="eyebrow">מעבדת הריבית דריבית</div>
          <h2>איך צמיחה ומרווחים הופכים למכפיל</h2>
        </div>
        <div className="row">
          <div className="tabs small-tabs" role="tablist" aria-label="כיוון החישוב">
            <button role="tab" aria-selected={mode === 'value'} className={`tab ${mode === 'value' ? 'active' : ''}`} onClick={() => setMode('value')}>כמה זה שווה</button>
            <button role="tab" aria-selected={mode === 'implied'} className={`tab ${mode === 'implied' ? 'active' : ''}`} onClick={() => setMode('implied')}>מה מגולם במחיר</button>
          </div>
          <div className="tabs small-tabs" role="tablist" aria-label="סוג המכפיל">
            {METRICS.map((m) => (
              <button
                key={m.key}
                role="tab"
                aria-selected={metric === m.key}
                className={`tab ltr ${metric === m.key ? 'active' : ''}`}
                onClick={() => {
                  setMetric(m.key);
                  setExitMultiple(startMultiple(m.key));
                }}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <p className="verdict">{verdict}</p>

      <div className="lab-grid">
        <div className="lab-controls">
          <Slider label="טווח בשנים" value={years} min={1} max={20} step={1} onChange={setYears} format={(v) => `${v}`} />
          <Slider
            label="צמיחת הכנסות שנתית"
            value={active.growth}
            min={-0.1}
            max={0.4}
            step={0.005}
            onChange={setGrowth}
            format={(v) => fmtPct(v)}
            disabled={mode === 'implied'}
            hint={mode === 'implied' ? 'מחושב מהמחיר' : base.cagr != null ? `צמיחה היסטורית ${fmtPct(base.cagr)}` : undefined}
          />
          <Slider label="מרווח גולמי בסוף התקופה" value={Math.max(gmEnd, omEnd)} min={0} max={0.95} step={0.005} onChange={setGmEnd} format={(v) => fmtPct(v)} hint={`היום ${fmtPct(base.grossMargin0)}`} />
          <Slider label="מרווח תפעולי בסוף התקופה" value={omEnd} min={-0.2} max={0.6} step={0.005} onChange={setOmEnd} format={(v) => fmtPct(v)} hint={`היום ${fmtPct(base.opMargin0)}`} />
          <Slider label="תשואה שנתית נדרשת" value={required} min={0.04} max={0.2} step={0.005} onChange={setRequired} format={(v) => fmtPct(v)} />
          <Slider label="מכפיל בסוף התקופה" value={exitMultiple} min={2} max={40} step={0.5} onChange={setExitMultiple} format={(v) => `${v.toFixed(1)}x`} hint={r.todayMultiple != null ? `השוק משלם היום ${x1(r.todayMultiple)}` : 'היום אין מכפיל: המדד שלילי'} />
        </div>

        <div className="lab-main">
          {/* שרשרת המכפיל: המכפיל של העתיד, כפול מה שהרווח יצמח, חלקי מחיר הזמן */}
          <div className="chain" dir="rtl" aria-label="פירוק המכפיל המוצדק">
            <div className="link"><span className="link-label">מכפיל בסוף</span><strong className="ltr">{x1(exitMultiple)}</strong></div>
            <span className="op">×</span>
            <div className="link l-growth"><span className="link-label">צמיחה מצטברת</span><strong className="ltr">×{r.growthFactor.toFixed(2)}</strong></div>
            <span className="op">×</span>
            <div className="link l-margin"><span className="link-label">שינוי במרווח</span><strong className="ltr">{r.marginFactor != null ? `×${r.marginFactor.toFixed(2)}` : '—'}</strong></div>
            <span className="op">÷</span>
            <div className="link l-time"><span className="link-label">מחיר הזמן</span><strong className="ltr">÷{r.discountFactor.toFixed(2)}</strong></div>
            <span className="op">=</span>
            <div className="link result"><span className="link-label">מכפיל מוצדק היום</span><strong className="ltr">{x1(r.justifiedMultiple)}</strong></div>
            <div className={`link market ${r.justifiedMultiple != null && r.todayMultiple != null ? (r.justifiedMultiple >= r.todayMultiple ? 'good' : 'bad') : ''}`}>
              <span className="link-label">השוק משלם</span>
              <strong className="ltr">{x1(r.todayMultiple)}</strong>
            </div>
          </div>
          {!decomposed && (
            <p className="muted small">
              ה{meta.unit} של היום שלילי, ולכן אין מכפיל ואין פירוק. במקום זה: שווי מוצדק היום <span className="ltr">{fmtCompact(r.presentValue)}</span> מול{' '}
              {meta.basis} של <span className="ltr">{fmtCompact(marketValue)}</span>.
            </p>
          )}

          <div className="legend">
            <span><i className="dot l-base" /> הרווח של היום</span>
            <span><i className="dot l-growth" /> מה שהצמיחה מוסיפה</span>
            <span><i className={`dot ${marginUp ? 'l-margin' : 'l-down'}`} /> {marginUp ? 'מה שהמרווח מוסיף' : 'מה שהמרווח גורע'}</span>
          </div>
          <div className="chart-wrap" style={{ position: 'relative' }}>
            <svg viewBox={`0 0 ${W} ${H}`} className="chart" style={{ direction: 'ltr' }} role="img" aria-label={`${meta.unit} לאורך ${years} שנים`} onMouseLeave={() => setHover(null)}>
              <line x1={PAD.left} x2={W - PAD.right} y1={Y(0)} y2={Y(0)} className="axis" />
              {decomposed && (
                <>
                  <path d={band(baseLine, r.rows.map(() => 0))} className="area l-base" />
                  <path d={band(gOnly, baseLine)} className="area l-growth" />
                  <path d={marginUp ? band(actual, gOnly) : band(gOnly, actual)} className={`area ${marginUp ? 'l-margin' : 'l-down'}`} />
                  <path d={path(gOnly)} className="line thin l-growth" />
                </>
              )}
              <path d={path(actual)} className="line strong-line" />
              {hover != null && <line x1={X(hover)} x2={X(hover)} y1={PAD.top} y2={H - PAD.bottom} className="crosshair" />}
              {hover != null && <circle cx={X(hover)} cy={Y(actual[hover])} r={5} className="point strong-point" />}
              <text x={X(n) + 10} y={Y(actual[n]) + 4} className="chart-value">{fmtCompact(actual[n])}</text>
              {decomposed && <text x={X(n) + 10} y={Y(actual[n]) + 20} className="chart-label">פי {(actual[n] / r.m0).toFixed(1)} מהיום</text>}
              {r.rows.map((row) => (
                <g key={row.year}>
                  <rect x={X(row.year) - (W / (n + 1)) / 2} y={0} width={W / (n + 1)} height={H} fill="transparent" onMouseEnter={() => setHover(row.year)} />
                  {(n <= 10 || row.year % 2 === 0) && <text x={X(row.year)} y={H - 8} textAnchor="middle" className="chart-label">{row.year === 0 ? 'היום' : row.year}</text>}
                </g>
              ))}
            </svg>
            {hv && (
              <div className="tooltip" style={{ insetInlineStart: `${Math.min(74, Math.max(2, (X(hv.year) / W) * 100 - 10))}%` }} dir="rtl">
                <strong>{hv.year === 0 ? 'היום' : `שנה ${hv.year}`}</strong>
                <div className="tooltip-row"><span>הכנסות</span><span className="ltr">{fmtCompact(hv.revenue)}</span></div>
                <div className="tooltip-row"><span>{meta.unit}</span><span className="ltr">{fmtCompact(hv.metric)}</span></div>
                <div className="tooltip-row"><span>מרווח</span><span className="ltr">{fmtPct(hv.revenue > 0 ? hv.metric / hv.revenue : null)}</span></div>
              </div>
            )}
          </div>

          <h3>ממה מורכבת התשואה השנתית</h3>
          <div className="parts">
            {parts.map((p) => (
              <div key={p.label} className="part">
                <span className="part-label">{p.label}</span>
                <div className="part-track">
                  {p.value != null && <div className={`part-fill ${p.value >= 0 ? p.cls : 'l-down'}`} style={{ width: `${(Math.abs(p.value) / maxPart) * 100}%` }} />}
                </div>
                <strong className="ltr">{p.value != null ? `${p.value >= 0 ? '+' : ''}${fmtPct(p.value)}` : '—'}</strong>
              </div>
            ))}
            <div className="part total">
              <span className="part-label">תשואה שנתית כוללת</span>
              <div className="part-track">
                {partTotal != null && <div className={`part-fill ${partTotal >= required ? 'p-total' : 'l-down'}`} style={{ width: `${(Math.abs(partTotal) / maxPart) * 100}%` }} />}
                <i className="required-mark" style={{ insetInlineStart: `${(required / maxPart) * 100}%` }} title="התשואה הנדרשת" />
              </div>
              <strong className="ltr">{fmtPct(partTotal)}</strong>
            </div>
          </div>

          {mode === 'implied' && marginAtHistory != null && base.cagr != null && (
            <p className="muted small">
              דרך אחרת להצדיק את המחיר: בצמיחה ההיסטורית של <span className="ltr">{fmtPct(base.cagr)}</span>, המרווח התפעולי צריך להגיע ל‑
              <span className="ltr">{fmtPct(marginAtHistory)}</span> (היום <span className="ltr">{fmtPct(base.opMargin0)}</span>).
            </p>
          )}
          <p className="muted small">
            החישוב מניח שהמרווחים נעים בקו ישר אל היעד, מס של 21% וריבית קבועה. התשואה היא של שינוי השווי בלבד, בלי מזומן שמחולק בדרך. במכפילי EV
            התשואה היא על שווי הפעילות, לא על המניה.
          </p>
        </div>
      </div>
    </section>
  );
}
