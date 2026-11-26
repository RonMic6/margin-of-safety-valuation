'use client';

import { useMemo, useState } from 'react';
import { fmtCompact, fmtMoney, fmtPct, fmtPrice } from '@/lib/format';
import { activeModel, marginLadder, multipleCurve, priceLine, solveGrowth, solveMargin } from '@/lib/market';
import type { CompanyData } from '@/lib/types';
import { scenarioValues } from '@/lib/valuation';

const W = 1000;
const x1 = (v: number | null | undefined) => (v == null || !Number.isFinite(v) || v <= 0 ? '—' : `${v.toFixed(1)}x`);
const ticks = (lo: number, hi: number, n = 5) => Array.from({ length: n }, (_, i) => lo + ((hi - lo) * i) / (n - 1));

interface Mark {
  key: string;
  label: string;
  growth: number;
  cls: string;
}

/**
 * עקומת המכפיל: לכל קצב צמיחה, המכפיל שמוצדק לשלם. העקומה קמורה בגלל הריבית דריבית.
 * הקו האופקי הוא המכפיל שהשוק משלם; המקום שבו הוא חוצה את העקומה הוא הצמיחה שהשוק מגלם.
 */
function MultipleCurve({
  curve, marketMultiple, impliedGrowth, marks, myMultiple,
}: {
  curve: { growth: number; multiple: number }[];
  marketMultiple: number;
  impliedGrowth: number | null;
  marks: Mark[];
  myMultiple: number | null;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const H = 400;
  const PAD = { top: 26, right: 30, bottom: 46, left: 58 };
  const pts = curve.filter((p) => p.multiple > 0);
  if (pts.length < 2) return <p className="muted">אין מספיק נתונים לציור העקומה.</p>;
  const gLo = pts[0].growth;
  const gHi = pts[pts.length - 1].growth;
  const yHi = Math.min(Math.max(marketMultiple * 1.35, pts[Math.floor(pts.length * 0.75)].multiple, (myMultiple ?? 0) * 1.2), pts[pts.length - 1].multiple * 1.05);
  const X = (g: number) => PAD.left + ((g - gLo) / (gHi - gLo)) * (W - PAD.left - PAD.right);
  const Y = (m: number) => PAD.top + ((yHi - Math.min(m, yHi)) / yHi) * (H - PAD.top - PAD.bottom);
  const at = (g: number) => {
    let best = pts[0];
    for (const p of pts) if (Math.abs(p.growth - g) < Math.abs(best.growth - g)) best = p;
    return best.multiple;
  };
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.growth)},${Y(p.multiple)}`).join(' ');
  const h = hover != null ? pts[hover] : null;

  return (
    <div className="chart-wrap" style={{ position: 'relative' }}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="chart"
        style={{ direction: 'ltr' }}
        role="img"
        aria-label="המכפיל המוצדק לפי קצב הצמיחה"
        onMouseLeave={() => setHover(null)}
        onMouseMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          const vx = ((e.clientX - box.left) / box.width) * W;
          let best = 0;
          pts.forEach((p, i) => {
            if (Math.abs(X(p.growth) - vx) < Math.abs(X(pts[best].growth) - vx)) best = i;
          });
          setHover(best);
        }}
      >
        {ticks(0, yHi).map((t) => (
          <g key={`y${t}`}>
            <line x1={PAD.left} x2={W - PAD.right} y1={Y(t)} y2={Y(t)} className="gridline" />
            <text x={PAD.left - 10} y={Y(t) + 4} textAnchor="end" className="chart-label">{t.toFixed(0)}x</text>
          </g>
        ))}
        {ticks(gLo, gHi).map((t) => (
          <text key={`x${t}`} x={X(t)} y={H - 22} textAnchor="middle" className="chart-label">{fmtPct(t, 0)}</text>
        ))}
        <text x={(PAD.left + W - PAD.right) / 2} y={H - 4} textAnchor="middle" className="chart-label">צמיחת הכנסות שנתית</text>
        <text x={14} y={PAD.top - 10} className="chart-label">מכפיל על ה‑EBITDA של היום</text>

        <path d={`${d} L${X(gHi)},${Y(0)} L${X(gLo)},${Y(0)} Z`} className="curve-area" />
        <path d={d} className="line curve-line draw" pathLength={1} />

        {marketMultiple <= yHi && (
          <g className="mk-line">
            <line x1={PAD.left} x2={W - PAD.right} y1={Y(marketMultiple)} y2={Y(marketMultiple)} className="hline market" />
            <text x={W - PAD.right - 6} y={Y(marketMultiple) - 8} textAnchor="end" className="chart-value market-text">השוק משלם {x1(marketMultiple)}</text>
            {impliedGrowth != null && impliedGrowth >= gLo && impliedGrowth <= gHi && (
              <>
                <line x1={X(impliedGrowth)} x2={X(impliedGrowth)} y1={Y(marketMultiple)} y2={Y(0)} className="vdrop" />
                <circle cx={X(impliedGrowth)} cy={Y(marketMultiple)} r={7} className="point market-point" />
                <text x={X(impliedGrowth)} y={Y(0) + 0} dy={-8} textAnchor="middle" className="chart-value market-text">{fmtPct(impliedGrowth)}</text>
              </>
            )}
          </g>
        )}
        {myMultiple != null && myMultiple <= yHi && (
          <g>
            <line x1={PAD.left} x2={W - PAD.right} y1={Y(myMultiple)} y2={Y(myMultiple)} className="hline mine" />
            <text x={PAD.left + 8} y={Y(myMultiple) - 8} className="chart-value">המכפיל שלי {x1(myMultiple)}</text>
          </g>
        )}
        {marks.filter((m) => m.growth >= gLo && m.growth <= gHi).map((m) => (
          <g key={m.key} className={`mp ${m.cls}`}>
            <circle cx={X(m.growth)} cy={Y(at(m.growth))} r={8} className="point" />
            <text x={X(m.growth) + 12} y={Y(at(m.growth)) + 18} className="chart-value">{m.label} {x1(at(m.growth))}</text>
          </g>
        ))}
        {h && (
          <>
            <line x1={X(h.growth)} x2={X(h.growth)} y1={PAD.top} y2={H - PAD.bottom} className="crosshair" />
            <circle cx={X(h.growth)} cy={Y(h.multiple)} r={5} className="point strong-point" />
          </>
        )}
      </svg>
      {h && (
        <div className="tooltip" style={{ insetInlineStart: `${Math.min(72, Math.max(2, (X(h.growth) / W) * 100 - 10))}%` }} dir="rtl">
          <strong>צמיחה של <span className="ltr">{fmtPct(h.growth)}</span> בשנה</strong>
          <div className="tooltip-row"><span>מכפיל מוצדק</span><span className="ltr">{x1(h.multiple)}</span></div>
          <div className="tooltip-row"><span>מול השוק</span><span className="ltr">{fmtPct(h.multiple / marketMultiple - 1, 0)}</span></div>
        </div>
      )}
    </div>
  );
}

interface Point {
  key: string;
  label: string;
  growth: number;
  margin: number;
  cls: string;
}

/** קו המחיר: מעליו העסק שווה יותר ממה שמשלמים עליו, מתחתיו פחות. */
function PriceLine({ line, points }: { line: { growth: number; margin: number }[]; points: Point[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const H = 400;
  const PAD = { top: 24, right: 28, bottom: 46, left: 62 };
  const gs = [...line.map((p) => p.growth), ...points.map((p) => p.growth)];
  const ms = [...line.map((p) => p.margin), ...points.map((p) => p.margin)];
  const gLo = Math.min(...gs);
  const gHi = Math.max(...gs);
  const mLo = Math.min(0, ...ms);
  const mHi = Math.min(0.95, Math.max(...ms) * 1.1);
  const X = (g: number) => PAD.left + ((g - gLo) / (gHi - gLo || 1)) * (W - PAD.left - PAD.right);
  const Y = (m: number) => PAD.top + ((mHi - m) / (mHi - mLo || 1)) * (H - PAD.top - PAD.bottom);
  const inside = line.filter((p) => p.margin <= mHi && p.margin >= mLo);
  if (inside.length < 2) return <p className="muted">אין צירוף סביר של צמיחה ומרווח שמצדיק את המחיר בהנחות האלה.</p>;
  const d = inside.map((p, i) => `${i ? 'L' : 'M'}${X(p.growth)},${Y(p.margin)}`).join(' ');
  const above = `${d} L${X(inside[inside.length - 1].growth)},${PAD.top} L${X(inside[0].growth)},${PAD.top} Z`;
  const h = hover != null ? inside[hover] : null;

  return (
    <div className="chart-wrap" style={{ position: 'relative' }}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="chart"
        style={{ direction: 'ltr' }}
        role="img"
        aria-label="קו המחיר: צירופי צמיחה ומרווח שמצדיקים את מחיר השוק"
        onMouseLeave={() => setHover(null)}
        onMouseMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          const vx = ((e.clientX - box.left) / box.width) * W;
          let best = 0;
          inside.forEach((p, i) => {
            if (Math.abs(X(p.growth) - vx) < Math.abs(X(inside[best].growth) - vx)) best = i;
          });
          setHover(best);
        }}
      >
        <path d={above} className="zone-above" />
        {ticks(mLo, mHi).map((t) => (
          <g key={`y${t}`}>
            <line x1={PAD.left} x2={W - PAD.right} y1={Y(t)} y2={Y(t)} className="gridline" />
            <text x={PAD.left - 10} y={Y(t) + 4} textAnchor="end" className="chart-label">{fmtPct(t, 0)}</text>
          </g>
        ))}
        {ticks(gLo, gHi).map((t) => (
          <text key={`x${t}`} x={X(t)} y={H - 22} textAnchor="middle" className="chart-label">{fmtPct(t, 0)}</text>
        ))}
        <text x={(PAD.left + W - PAD.right) / 2} y={H - 4} textAnchor="middle" className="chart-label">צמיחת הכנסות שנתית</text>
        <text x={16} y={PAD.top - 8} className="chart-label">מרווח EBITDA</text>
        <text x={W - PAD.right - 8} y={PAD.top + 18} textAnchor="end" className="zone-text">כאן העסק שווה יותר מהמחיר</text>
        <text x={PAD.left + 10} y={H - PAD.bottom - 12} className="zone-text">כאן הוא שווה פחות</text>
        <path d={d} className="line price-line draw" pathLength={1} />
        {h && (
          <>
            <line x1={X(h.growth)} x2={X(h.growth)} y1={PAD.top} y2={H - PAD.bottom} className="crosshair" />
            <circle cx={X(h.growth)} cy={Y(h.margin)} r={5} className="point price-point" />
          </>
        )}
        {points.map((p) => (
          <g key={p.key} className={`mp ${p.cls}`}>
            <circle cx={X(p.growth)} cy={Y(p.margin)} r={8} className="point" />
            <text x={X(p.growth) + 13} y={Y(p.margin) + 4} className="chart-value">{p.label}</text>
          </g>
        ))}
      </svg>
      {h && (
        <div className="tooltip" style={{ insetInlineStart: `${Math.min(72, Math.max(2, (X(h.growth) / W) * 100 - 10))}%` }} dir="rtl">
          <strong>צירוף שמצדיק את המחיר</strong>
          <div className="tooltip-row"><span>צמיחה</span><span className="ltr">{fmtPct(h.growth)}</span></div>
          <div className="tooltip-row"><span>מרווח EBITDA</span><span className="ltr">{fmtPct(h.margin)}</span></div>
        </div>
      )}
    </div>
  );
}

export default function MarketView({ data, marketCap, enterpriseValue }: { data: CompanyData; marketCap: number; enterpriseValue: number }) {
  const [years, setYears] = useState(10);
  const [required, setRequired] = useState(0.1);
  const [terminal, setTerminal] = useState(0.025);
  const am = useMemo(() => activeModel(data, years, required, terminal), [data, years, required, terminal]);
  const ev = enterpriseValue;

  // ---- חברה שמוערכת לפי יחידת קיבולת ----
  const cap = data.engine === 'perUnit' ? data.capacity : undefined;
  const totalUnits = cap ? cap.tiers.reduce((x, t) => x + t.units, 0) : 0;
  const weightedUnits = cap ? cap.tiers.reduce((x, t) => x + t.units * t.probability, 0) : 0;
  const myValue = cap ? cap.tiers.reduce((x, t) => x + t.units * t.valuePerUnit * t.probability, 0) : 0;
  const perUnit = (n: number) => (n > 0 ? `$${fmtMoney(ev / n, 2)}M` : '—');
  const capCard = cap ? (
    <section className="card market-hero">
      <div className="eyebrow">מה השוק מתמחר, לפי {cap.unit}</div>
      {totalUnits > 0 ? (
        <>
          <h2 className="market-title">
            השוק משלם <span className="ltr amber">{perUnit(weightedUnits)}</span> על כל {cap.unit}, אחרי שקלול הסיכוי של כל שכבה.
          </h2>
          <div className="kpi-row">
            <div className="kpi"><div className="label">לכל {cap.unit} פעיל בלבד</div><div className="value"><span className="ltr">{perUnit(cap.tiers[0]?.units ?? 0)}</span></div><div className="sub">{cap.tiers[0]?.name}: <span className="ltr">{fmtMoney(cap.tiers[0]?.units ?? 0)}</span></div></div>
            <div className="kpi"><div className="label">לכל {cap.unit}, כולל הכול</div><div className="value"><span className="ltr">{perUnit(totalUnits)}</span></div><div className="sub">סך הקיבולת <span className="ltr">{fmtMoney(totalUnits)}</span></div></div>
            <div className="kpi"><div className="label">השווי ליחידה שאתה מניח</div><div className="value"><span className="ltr">{weightedUnits > 0 ? `$${fmtMoney(myValue / weightedUnits, 2)}M` : '—'}</span></div><div className="sub">ממוצע משוקלל של השכבות</div></div>
            <div className="kpi"><div className="label">השוק מול ההנחה שלך</div><div className="value"><span className="ltr">{myValue > 0 ? `${(ev / myValue).toFixed(2)}x` : '—'}</span></div><div className="sub">{myValue > 0 ? (ev > myValue ? 'השוק משלם יותר ממה שאתה מניח' : 'השוק משלם פחות ממה שאתה מניח') : 'חסר שווי ליחידה'}</div></div>
          </div>
        </>
      ) : (
        <p className="muted">עדיין לא הוזנה קיבולת. מלא אותה בלשונית "מדדי מפתח", ואז יופיע כאן כמה השוק משלם על כל {cap.unit}.</p>
      )}
    </section>
  ) : null;

  if (!am) return <>{capCard}<div className="card empty-state"><h2>מה השוק מתמחר</h2><p className="muted">צריך קודם לייבא את דוחות החברה. לחץ "רענון נתונים".</p></div></>;
  if (!(data.market.price > 0) || !(ev > 0)) {
    return <>{capCard}<div className="card empty-state"><h2>מה השוק מתמחר</h2><p className="muted">חסר מחיר שוק. לחץ "רענון נתונים" כדי למשוך אותו.</p></div></>;
  }

  const { fn, model, historicalGrowth, normalMargin, currentMargin, own, myGrowth, myMargin } = am;
  const inc = data.statements!.income;
  const ebitda0 = own ? data.base.ebitda : model.ebitda;
  const profitable = normalMargin > 0.02;
  const SUSTAINABLE = 0.3;
  const hotHistory = historicalGrowth != null && historicalGrowth > SUSTAINABLE;
  const refGrowth = historicalGrowth != null ? Math.min(historicalGrowth, SUSTAINABLE) : null;
  // המרווח שלפיו נמדדת הצמיחה: ההנחה של המשתמש אם זה המודל שלו, אחרת המרווח הרגיל מהדוחות
  const refMargin = own && myMargin != null ? myMargin : profitable ? normalMargin : 0.35;
  const gImplied = profitable || own ? solveGrowth(fn, ev, refMargin) : null;
  const mImplied = refGrowth != null ? solveMargin(fn, ev, refGrowth) : null;
  const ladder = marginLadder(normalMargin).map((margin) => ({ margin, growth: solveGrowth(fn, ev, margin) }));
  const driver = (k: string) => data.drivers.find((d) => d.key === k);
  const mgmtG = driver('revenueGrowth')?.management ?? null;
  const mgmtM = driver('targetEbitdaMargin')?.management ?? null;

  // ---- עקומת המכפיל ----
  const marketMultiple = ebitda0 > 0 ? ev / ebitda0 : null;
  const base = scenarioValues(data, 'base');
  const myMultiple = data.engine === 'ebitdaMultiple' && base.multiple != null ? base.multiple * (1 + (base.ebitdaGrowth ?? 0)) : null;
  const gMarks: Mark[] = [];
  if (refGrowth != null) gMarks.push({ key: 'hist', label: hotHistory ? `${fmtPct(SUSTAINABLE, 0)}:` : 'כמו בעבר:', growth: refGrowth, cls: 'mp-hist' });
  if (mgmtG != null) gMarks.push({ key: 'mgmt', label: 'ההנהלה:', growth: mgmtG, cls: 'mp-mgmt' });
  if (myGrowth != null) gMarks.push({ key: 'mine', label: 'ההנחה שלי:', growth: myGrowth, cls: 'mp-mine' });
  const curveHi = Math.min(0.5, Math.max(0.25, (gImplied ?? 0) + 0.08, ...gMarks.map((m) => m.growth + 0.05)));
  const curve = marketMultiple != null ? multipleCurve(fn, ebitda0, refMargin, -0.02, curveHi) : [];
  const multipleAt = (g: number) => (ebitda0 > 0 ? fn(g, refMargin) / ebitda0 : null);
  const myMultipleGrowth = myMultiple != null ? solveGrowth(fn, myMultiple * ebitda0, refMargin) : null;

  // ---- קו המחיר ----
  const points: Point[] = [];
  if (historicalGrowth != null && !hotHistory && normalMargin > -0.2) points.push({ key: 'hist', label: 'מה שהיה', growth: historicalGrowth, margin: normalMargin, cls: 'mp-hist' });
  if (mgmtG != null && mgmtM != null) points.push({ key: 'mgmt', label: 'ההנהלה', growth: mgmtG, margin: mgmtM, cls: 'mp-mgmt' });
  if (myGrowth != null && myMargin != null) points.push({ key: 'mine', label: 'התרחיש שלי', growth: myGrowth, margin: myMargin, cls: 'mp-mine' });
  const gVals = [0, 0.2, ...(gImplied != null ? [gImplied] : []), ...ladder.flatMap((l) => (l.growth != null ? [l.growth] : [])), ...points.map((p) => p.growth)];
  const line = priceLine(fn, ev, Math.max(-0.1, Math.min(...gVals) - 0.03), Math.min(0.7, Math.max(...gVals) + 0.05));

  const cf = data.statements!.cashflow;
  const fcf = cf ? cf.cfo - cf.capex : null;
  const rows = [
    { label: 'צמיחת הכנסות שנתית', market: gImplied, hist: historicalGrowth, mgmt: mgmtG, mine: myGrowth, note: `במרווח EBITDA של ${fmtPct(refMargin)}` },
    { label: 'מרווח EBITDA', market: mImplied, hist: normalMargin, mgmt: mgmtM, mine: myMargin, note: refGrowth != null ? `בצמיחה של ${fmtPct(refGrowth)} בשנה` : 'אין צמיחה היסטורית' },
  ];
  const cmp = (market: number | null, other: number | null) =>
    market == null || other == null ? '' : market > other + 0.005 ? 'above' : market < other - 0.005 ? 'below' : 'near';

  return (
    <>
      {capCard}

      <section className="card market-hero">
        <div className="eyebrow">מה השוק מתמחר</div>
        <h2 className="market-title">
          במחיר של <span className="ltr">{fmtPrice(data.market.price)}</span> למניה, משלמים <span className="ltr">{fmtCompact(ev)}</span> על העסק כולו
          {marketMultiple != null && <>, שהם <span className="ltr amber">{x1(marketMultiple)}</span> ה‑EBITDA</>}.
        </h2>
        <div className="market-claims">
          <div className="claim">
            <span className="claim-if">
              {profitable || own ? <>במרווח EBITDA של <span className="ltr">{fmtPct(refMargin)}</span>{own ? ' (ההנחה שלך)' : ' (כמו בשנים האחרונות)'}</> : <>החברה עדיין לא רווחית (מרווח <span className="ltr">{fmtPct(normalMargin)}</span>)</>}
            </span>
            {profitable || own ? (
              <strong>המחיר מגלם צמיחה של <span className="ltr big">{fmtPct(gImplied)}</span> בשנה במשך {am.years} שנים</strong>
            ) : (
              <strong>המחיר נשען כולו על מעבר לרווחיות. בלי זה, שום קצב צמיחה לא מצדיק אותו.</strong>
            )}
            <span className="claim-vs">
              {historicalGrowth != null ? <>בפועל ההכנסות צמחו <span className="ltr">{fmtPct(historicalGrowth)}</span> בשנה</> : 'אין נתון היסטורי להשוואה'}
              {myGrowth != null && <> · אתה מניח <span className="ltr">{fmtPct(myGrowth)}</span></>}
            </span>
          </div>
          <div className="claim">
            <span className="claim-if">
              {refGrowth == null ? 'אין נתון צמיחה היסטורי' : hotHistory ? (
                <>בצמיחה של <span className="ltr">{fmtPct(refGrowth, 0)}</span> בשנה (בעבר <span className="ltr">{fmtPct(historicalGrowth, 0)}</span>, קצב שלא נמשך עשור)</>
              ) : (
                <>בצמיחה כמו בעבר (<span className="ltr">{fmtPct(refGrowth)}</span>)</>
              )}
            </span>
            <strong>המחיר מגלם מרווח EBITDA של <span className="ltr big">{fmtPct(mImplied)}</span></strong>
            <span className="claim-vs">
              הממוצע בשלוש השנים האחרונות <span className="ltr">{fmtPct(normalMargin)}</span>, ובשנה האחרונה <span className="ltr">{fmtPct(currentMargin)}</span>
            </span>
          </div>
        </div>
        <div className="ladder">
          <span className="muted small">צירופים שמצדיקים את המחיר:</span>
          {ladder.map((l) => (
            <span key={l.margin} className="ladder-cell">מרווח <b className="ltr">{fmtPct(l.margin, 0)}</b> ← צמיחה <b className="ltr amber">{fmtPct(l.growth)}</b></span>
          ))}
        </div>
      </section>

      {marketMultiple != null && curve.length > 1 && (
        <section className="card">
          <div className="card-head">
            <div>
              <h2>איזה מכפיל מתאים לאיזו צמיחה</h2>
              <span className="muted small">המכפיל אינו הנחה נפרדת. הוא נגזר מהצמיחה, ובגלל הריבית דריבית כל נקודת צמיחה נוספת שווה יותר מקודמתה.</span>
            </div>
          </div>
          <div className="market-claims" style={{ marginBottom: 14 }}>
            <div className="claim">
              <span className="claim-if">השוק משלם</span>
              <strong><span className="ltr big">{x1(marketMultiple)}</span> שמתאים לצמיחה של <span className="ltr big">{fmtPct(gImplied)}</span></strong>
              <span className="claim-vs">זו הצמיחה שבה העקומה חוצה את המכפיל של השוק</span>
            </div>
            {myMultiple != null ? (
              <div className="claim">
                <span className="claim-if">המכפיל שאתה מניח בהערכת השווי</span>
                <strong><span className="ltr big white">{x1(myMultiple)}</span> שמתאים לצמיחה של <span className="ltr big white">{fmtPct(myMultipleGrowth)}</span></strong>
                <span className="claim-vs">{myMultipleGrowth != null && gImplied != null ? (Math.abs(myMultipleGrowth - gImplied) < 0.005 ? 'כמעט זהה למה שהשוק מגלם, ולכן הערך שלך קרוב למחיר' : myMultipleGrowth < gImplied ? 'אתה מניח צמיחה נמוכה ממה שהשוק מגלם, ולכן הערך שלך נמוך מהמחיר' : 'אתה מניח צמיחה גבוהה ממה שהשוק מגלם, ולכן הערך שלך גבוה מהמחיר') : 'על ה‑EBITDA של היום'}</span>
              </div>
            ) : myGrowth != null ? (
              <div className="claim">
                <span className="claim-if">לצמיחה שאתה מניח (<span className="ltr">{fmtPct(myGrowth)}</span>)</span>
                <strong>מתאים מכפיל של <span className="ltr big white">{x1(multipleAt(myGrowth))}</span></strong>
                <span className="claim-vs">{gImplied != null ? (Math.abs(myGrowth - gImplied) < 0.005 ? 'כמעט זהה למה שהשוק משלם, ולכן הערך שלך קרוב למחיר' : myGrowth < gImplied ? 'פחות ממה שהשוק משלם, ולכן הערך שלך נמוך מהמחיר' : 'יותר ממה שהשוק משלם, ולכן הערך שלך גבוה מהמחיר') : ''}</span>
              </div>
            ) : (
              refGrowth != null && (
                <div className="claim">
                  <span className="claim-if">לצמיחה של <span className="ltr">{fmtPct(refGrowth)}</span>{hotHistory ? '' : ' (כמו בעבר)'}</span>
                  <strong>מתאים מכפיל של <span className="ltr big white">{x1(multipleAt(refGrowth))}</span></strong>
                  <span className="claim-vs">מול <span className="ltr">{x1(marketMultiple)}</span> שהשוק משלם</span>
                </div>
              )
            )}
          </div>
          <MultipleCurve curve={curve} marketMultiple={marketMultiple} impliedGrowth={gImplied} marks={gMarks} myMultiple={myMultiple} />
          <div className="ladder">
            <span className="muted small">המכפיל לפי צמיחה:</span>
            {[0, 0.05, 0.1, 0.15, 0.2, 0.25].map((g) => (
              <span key={g} className="ladder-cell">צמיחה <b className="ltr">{fmtPct(g, 0)}</b> ← <b className="ltr">{x1(multipleAt(g))}</b></span>
            ))}
          </div>
          <p className="muted small" style={{ marginTop: 12 }}>
            העקומה מחושבת במרווח EBITDA של <span className="ltr">{fmtPct(refMargin)}</span> ובתשואה נדרשת של <span className="ltr">{fmtPct(am.requiredReturn)}</span>, על פני {am.years} שנים. מרווח או תשואה אחרים מזיזים את כל העקומה.
          </p>
        </section>
      )}

      <section className="card">
        <div className="card-head">
          <h2>המחיר של היום במספרים</h2>
          <span className="muted small">לפי הדוח השנתי האחרון</span>
        </div>
        <div className="kpi-row">
          <div className="kpi"><div className="label">שווי שוק</div><div className="value"><span className="ltr">{fmtCompact(marketCap)}</span></div><div className="sub">מחיר × מניות בדילול מלא</div></div>
          <div className="kpi"><div className="label">שווי פעילות</div><div className="value"><span className="ltr">{fmtCompact(ev)}</span></div><div className="sub">בתוספת חוב, בניכוי מזומן</div></div>
          <div className="kpi"><div className="label">חלקי EBITDA</div><div className="value"><span className="ltr">{x1(marketMultiple)}</span></div><div className="sub">EBITDA <span className="ltr">{fmtCompact(ebitda0)}</span></div></div>
          <div className="kpi"><div className="label">חלקי הכנסות</div><div className="value"><span className="ltr">{x1(ev / model.revenue)}</span></div><div className="sub">הכנסות <span className="ltr">{fmtCompact(model.revenue)}</span></div></div>
          <div className="kpi"><div className="label">מכפיל רווח</div><div className="value"><span className="ltr">{x1(inc.netIncome > 0 ? marketCap / inc.netIncome : null)}</span></div><div className="sub">{inc.netIncome > 0 ? <>רווח נקי <span className="ltr">{fmtCompact(inc.netIncome)}</span></> : 'הרווח הנקי שלילי'}</div></div>
          <div className="kpi"><div className="label">תשואת תזרים חופשי</div><div className="value"><span className="ltr">{fmtPct(fcf != null && marketCap > 0 ? fcf / marketCap : null)}</span></div><div className="sub">תזרים חופשי <span className="ltr">{fmtCompact(fcf)}</span></div></div>
        </div>
      </section>

      <section className="card">
        <div className="card-head">
          <div>
            <h2>קו המחיר</h2>
            <span className="muted small">כל נקודה על הקו היא צירוף של צמיחה ומרווח שמצדיק בדיוק את המחיר של היום</span>
          </div>
          <div className="legend" style={{ margin: 0 }}>
            <span><i className="dot l-price" /> המחיר</span>
            <span><i className="dot mp-hist" /> מה שהיה</span>
            <span><i className="dot mp-mgmt" /> ההנהלה</span>
            <span><i className="dot mp-mine" /> התרחיש שלי</span>
          </div>
        </div>
        <PriceLine line={line} points={points} />
        {historicalGrowth != null && !points.some((p) => p.key === 'hist') && (
          <p className="muted small">
            הנקודה ההיסטורית (צמיחה <span className="ltr">{fmtPct(historicalGrowth, 0)}</span>, מרווח <span className="ltr">{fmtPct(normalMargin, 0)}</span>) מחוץ לתרשים: עבר כזה אינו תרחיש שאפשר להמשיך.
          </p>
        )}
        {!points.some((p) => p.key === 'mgmt') && <p className="muted small">נקודת ההנהלה תופיע אחרי שתאשר תחזית צמיחה ומרווח בלשונית "מקורות".</p>}
        {!own && <p className="muted small">נקודת התרחיש שלך מופיעה כשהחברה מוערכת במנוע DCF, שבו יש הנחת צמיחה ומרווח.</p>}
      </section>

      <section className="card">
        <div className="card-head">
          <h2>השוק מול הראיות</h2>
          <span className="muted small">מה המחיר מניח, מול מה שהיה, מה שההנהלה אומרת ומה שאתה מניח</span>
        </div>
        <div className="table-wrap">
          <table className="compare">
            <thead>
              <tr><th></th><th className="num">השוק מגלם</th><th className="num">מהדוחות</th><th className="num">ההנהלה</th><th className="num">התרחיש שלי</th></tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.label}>
                  <td><strong>{r.label}</strong><div className="muted small">{r.note}</div></td>
                  <td className="num"><span className="ltr market-num">{fmtPct(r.market)}</span></td>
                  {[r.hist, r.mgmt, r.mine].map((v, i) => (
                    <td key={i} className="num">
                      <span className="ltr">{fmtPct(v)}</span>
                      {cmp(r.market, v) && <div className={`cmp ${cmp(r.market, v)}`}>{cmp(r.market, v) === 'above' ? 'השוק מעל' : cmp(r.market, v) === 'below' ? 'השוק מתחת' : 'דומה'}</div>}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card">
        <div className="card-head">
          <h2>הנחות החישוב</h2>
          <span className="muted small">{own ? 'אותן הנחות שבהערכת השווי שלך' : 'שלושת המספרים שאינם בדוחות, ואתה קובע אותם'}</span>
        </div>
        {own ? (
          <p>
            החברה מוערכת ב‑DCF, ולכן הלשונית הזו משתמשת בדיוק במודל שלך: שיעור היוון <span className="ltr">{fmtPct(am.requiredReturn)}</span>, {am.years} שנות תחזית,
            ואותן הנחות השקעה ומס. כך הערך שלך והמחיר נמדדים על אותה משוואה, ואם ההנחה שלך מעל קו המחיר, הערך שלך גבוה מהמחיר. לשינוי ההנחות: לשונית "הערכת שווי".
          </p>
        ) : (
          <>
            <div className="market-controls">
              <label className="slider">
                <span className="slider-head"><span>תשואה שנתית נדרשת</span><strong className="ltr">{fmtPct(required)}</strong></span>
                <input type="range" dir="ltr" min={0.06} max={0.16} step={0.005} value={required} onChange={(e) => setRequired(Number(e.target.value))} />
              </label>
              <label className="slider">
                <span className="slider-head"><span>שנות תחזית</span><strong className="ltr">{years}</strong></span>
                <input type="range" dir="ltr" min={5} max={15} step={1} value={years} onChange={(e) => setYears(Number(e.target.value))} />
              </label>
              <label className="slider">
                <span className="slider-head"><span>צמיחה אחרי תקופת התחזית</span><strong className="ltr">{fmtPct(terminal)}</strong></span>
                <input type="range" dir="ltr" min={0} max={0.04} step={0.0025} value={terminal} onChange={(e) => setTerminal(Number(e.target.value))} />
              </label>
            </div>
            <p className="muted small">
              החישוב הוא היוון תזרים: מוצאים איזו צמיחה (או מרווח) נותנת בדיוק את שווי הפעילות של היום. השקעות (<span className="ltr">{fmtPct(model.capexPct)}</span> מההכנסות),
              פחת (<span className="ltr">{fmtPct(model.daPct)}</span>) ומס (<span className="ltr">{fmtPct(model.taxRate)}</span>) נלקחים מהדוחות. המרווח נע בהדרגה אל היעד, וההשקעות והפחת
              נעים בהדרגה אל רמה של עסק בשל (<span className="ltr">{fmtPct(model.maintenancePct)}</span> מההכנסות).
            </p>
          </>
        )}
      </section>
    </>
  );
}
