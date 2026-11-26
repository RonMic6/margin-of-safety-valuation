'use client';

import { useMemo, useState } from 'react';
import { fmtCompact, fmtPct } from '@/lib/format';
import type { Statements } from '@/lib/types';

type Metric = 'ebitda' | 'margin' | 'revenue';
interface Point { label: string; value: number; years: number; ttm?: boolean } // years: מיקום על ציר הזמן, בשנים

const W = 720, H = 300, PAD = { l: 16, r: 16, t: 40, b: 54 };
const NAME: Record<Metric, string> = { ebitda: 'EBITDA', margin: 'מרווח EBITDA', revenue: 'הכנסות' };
const points100 = (d: number) => `${d >= 0 ? '+' : ''}${(d * 100).toFixed(1)}`;

/**
 * היסטוריה שנה אחר שנה מהדוחות, בלי מודל: EBITDA, מרווח ה‑EBITDA מההכנסות, או הכנסות.
 * עמודה לכל שנה, בין כל שתי עמודות השינוי באותה שנה, וסיכום לטווח שהמשתמש בוחר:
 * צמיחה שנתית ממוצעת לסכומים, ומרווח ממוצע ושינוי בנקודות אחוז למרווח.
 */
export default function GrowthHistory({ st }: { st: Statements }) {
  const [metric, setMetric] = useState<Metric>('ebitda');
  const isMargin = metric === 'margin';
  const fmt = (v: number) => (isMargin ? fmtPct(v) : fmtCompact(v));

  const points = useMemo<Point[]>(() => {
    const valueOf = (r: { revenue?: number | null; ebitda?: number | null }): number | null =>
      metric === 'margin' ? (r.ebitda != null && r.revenue != null && r.revenue > 0 ? r.ebitda / r.revenue : null) : (r[metric] ?? null);
    const rows = (st.history ?? []).filter((r) => valueOf(r) != null);
    const y0 = rows.length ? Date.parse(rows[0].end) : 0;
    const at = (end: string) => (Date.parse(end) - y0) / (365.25 * 86400000);
    const out: Point[] = rows.map((r) => ({ label: r.end.slice(0, 4), value: valueOf(r) as number, years: at(r.end) }));
    const t = st.ttm;
    const tv = t ? valueOf(t) : null;
    if (t && tv != null && rows.length && t.end > rows[rows.length - 1].end) out.push({ label: '12 ח׳ אחרונים', value: tv, years: at(t.end), ttm: true });
    return out;
  }, [st, metric]);

  const [from, setFrom] = useState(0);
  const [to, setTo] = useState<number | null>(null);
  const n = points.length;
  const a = Math.min(from, n - 1);
  const b = Math.min(to ?? n - 1, n - 1);
  const lo = Math.min(a, b), hi = Math.max(a, b);

  const tabs = (
    <div className="segmented" role="radiogroup" aria-label="המדד">
      {(['ebitda', 'margin', 'revenue'] as Metric[]).map((m) => (
        <button key={m} type="button" role="radio" aria-checked={metric === m} className={metric === m ? 'active' : ''} onClick={() => { setMetric(m); setFrom(0); setTo(null); }}>
          {NAME[m]}
        </button>
      ))}
    </div>
  );

  if (n < 2) {
    return (
      <section className="gh">
        <div className="gh-head"><h3>היסטוריית צמיחה</h3>{tabs}</div>
        <p className="muted small">אין בדוחות מספיק שנים של {NAME[metric]} כדי להציג היסטוריה.</p>
      </section>
    );
  }

  const max = Math.max(0, ...points.map((p) => p.value));
  const min = Math.min(0, ...points.map((p) => p.value));
  const span = max - min || 1;
  const y = (v: number) => PAD.t + ((max - v) / span) * (H - PAD.t - PAD.b);
  const slot = (W - PAD.l - PAD.r) / n;
  const bw = Math.min(64, slot * 0.5);
  const cx = (i: number) => PAD.l + slot * (i + 0.5);

  /** צמיחה בין שתי נקודות, שנתית. מחושבת רק כששתיהן חיוביות, אחרת אין לה משמעות. */
  const growth = (p: Point, q: Point): number | null => {
    const yrs = q.years - p.years;
    return p.value > 0 && q.value > 0 && yrs > 0.05 ? Math.pow(q.value / p.value, 1 / yrs) - 1 : null;
  };
  /** השינוי בין שתי עמודות סמוכות: למרווח בנקודות אחוז, לסכומים באחוזים. מול 12 החודשים האחרונים, השינוי עצמו ולא קצב שנתי. */
  const step = (p: Point, q: Point): number | null =>
    isMargin ? q.value - p.value : q.ttm ? (p.value > 0 && q.value > 0 ? q.value / p.value - 1 : null) : growth(p, q);
  const stepLabel = (g: number | null) => (g == null ? '—' : isMargin ? points100(g) : `${g >= 0 ? '+' : ''}${fmtPct(g, 0)}`);

  const cagr = growth(points[lo], points[hi]);
  const spanYears = points[hi].years - points[lo].years;
  const inRange = points.slice(lo, hi + 1);
  const avgMargin = inRange.reduce((s, p) => s + p.value, 0) / inRange.length;
  const marginChange = points[hi].value - points[lo].value;
  const pick = (i: number) => {
    // לחיצה ראשונה קובעת התחלה, שנייה קובעת סוף
    if (to == null || from !== to) { setFrom(i); setTo(i); } else { setTo(i); }
  };

  return (
    <section className="gh">
      <div className="gh-head">
        <div>
          <h3>היסטוריית צמיחה</h3>
          <p className="muted small">
            כל עמודה היא שנת כספים מהדוחות. {isMargin ? 'המרווח הוא ה‑EBITDA חלקי ההכנסות. בין העמודות: השינוי במרווח, בנקודות אחוז.' : 'בין העמודות: הצמיחה באותה שנה.'}{' '}
            העמודה האחרונה, אם יש, היא 12 החודשים האחרונים, והשינוי לידה הוא מול השנה המלאה האחרונה.{isMargin ? '' : ' סכומים בדולרים.'}
          </p>
        </div>
        {tabs}
      </div>

      <div className="gh-scroll">
        <svg viewBox={`0 0 ${W} ${H}`} className="gh-chart" role="img" aria-label={`${NAME[metric]} לפי שנים, עם השינוי בין שנה לשנה`} style={{ minWidth: n * 92 }}>
          <line x1={PAD.l} x2={W - PAD.r} y1={y(0)} y2={y(0)} stroke="currentColor" strokeOpacity="0.18" />
          {points.map((p, i) => {
            const top = y(Math.max(0, p.value)), h = Math.max(2, Math.abs(y(p.value) - y(0)));
            const on = i >= lo && i <= hi;
            return (
              <g key={p.label} className="gh-bar" onClick={() => pick(i)} role="button" tabIndex={0} aria-label={`${p.label}: ${fmt(p.value)}`}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(i); } }}>
                <rect x={cx(i) - slot / 2} y={0} width={slot} height={H} fill="transparent" />
                <rect x={cx(i) - bw / 2} y={top} width={bw} height={h} rx="4" fill={isMargin ? '#a877e8' : '#5b8def'} opacity={on ? (p.ttm ? 0.6 : 1) : 0.28} stroke={i === lo || i === hi ? 'currentColor' : 'none'} strokeWidth="1.5" strokeDasharray={p.ttm ? '4 3' : undefined} />
                <text x={cx(i)} y={(p.value >= 0 ? top : top + h + 16) - 7} textAnchor="middle" className="gh-val">{fmt(p.value)}</text>
                <text x={cx(i)} y={H - PAD.b + 22} textAnchor="middle" className="gh-year">{p.label}</text>
              </g>
            );
          })}
          {points.slice(1).map((q, i) => {
            const g = step(points[i], q);
            const xm = (cx(i) + cx(i + 1)) / 2;
            const tone = g == null ? '' : g >= 0 ? 'pos' : 'neg';
            return (
              <g key={q.label} aria-hidden>
                <rect x={xm - 27} y={H - PAD.b + 30} width="54" height="20" rx="10" className={`gh-chip ${tone}`} />
                <text x={xm} y={H - PAD.b + 44} textAnchor="middle" className={`gh-chip-text ${tone}`}>{stepLabel(g)}</text>
                {g == null && <title>לא מחושב: אחד המספרים אפס או שלילי</title>}
              </g>
            );
          })}
        </svg>
      </div>

      <div className="gh-range">
        <label>
          <span className="muted small">מ‑</span>
          <select value={lo} onChange={(e) => { setFrom(Number(e.target.value)); setTo(hi); }}>
            {points.slice(0, -1).map((p, i) => <option key={p.label} value={i}>{p.label}</option>)}
          </select>
        </label>
        <label>
          <span className="muted small">עד</span>
          <select value={hi} onChange={(e) => { setFrom(lo); setTo(Number(e.target.value)); }}>
            {points.map((p, i) => (i > lo ? <option key={p.label} value={i}>{p.label}</option> : null))}
          </select>
        </label>
        <div className="gh-result">
          {lo === hi ? (
            <span className="muted">בחר שנת התחלה ושנת סיום (בלחיצה על העמודות או ברשימות) כדי לראות את הסיכום לטווח.</span>
          ) : isMargin ? (
            <>
              <span>מרווח ממוצע בטווח</span>
              <b className="ltr">{fmtPct(avgMargin)}</b>
              <span className="muted small">
                מ‑<span className="ltr">{fmtPct(points[lo].value)}</span> ל‑<span className="ltr">{fmtPct(points[hi].value)}</span>,{' '}
                {marginChange >= 0 ? 'עלייה' : 'ירידה'} של <span className={`ltr ${marginChange >= 0 ? 'pos' : 'neg'}`}>{Math.abs(marginChange * 100).toFixed(1)}</span> נקודות אחוז
              </span>
            </>
          ) : cagr == null ? (
            <span className="muted">אין צמיחה ממוצעת לטווח הזה, כי {metric === 'ebitda' ? 'ה‑EBITDA' : 'ההכנסות'} בתחילתו או בסופו אינו חיובי.</span>
          ) : (
            <>
              <span>צמיחה שנתית ממוצעת</span>
              <b className={`ltr ${cagr >= 0 ? 'pos' : 'neg'}`}>{cagr >= 0 ? '+' : ''}{fmtPct(cagr)}</b>
              <span className="muted small">
                מ‑<span className="ltr">{fmtCompact(points[lo].value)}</span> ל‑<span className="ltr">{fmtCompact(points[hi].value)}</span> ב‑<span className="ltr">{spanYears.toFixed(spanYears % 1 > 0.05 ? 1 : 0)}</span> שנים
              </span>
            </>
          )}
        </div>
      </div>
      <details className="gh-table">
        <summary>הצג כטבלה</summary>
        <table>
          <thead><tr><th>תקופה</th><th className="num">{NAME[metric]}</th><th className="num">{isMargin ? 'שינוי בנקודות אחוז' : 'צמיחה מהתקופה הקודמת'}</th></tr></thead>
          <tbody>
            {points.map((p, i) => (
              <tr key={p.label}>
                <td>{p.label}</td>
                <td className="num"><span className="ltr">{fmt(p.value)}</span></td>
                <td className="num"><span className="ltr">{i === 0 ? '—' : stepLabel(step(points[i - 1], p))}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </section>
  );
}
