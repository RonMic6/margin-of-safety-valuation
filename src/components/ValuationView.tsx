'use client';

import { useState } from 'react';
import CompoundLab from './CompoundLab';
import ValuationSteps from './ValuationSteps';
import Waterfall from './Waterfall';
import { DRIVER_META, ENGINE_DRIVERS } from '@/lib/defaults';
import { fmtDriver, fmtPct, fmtPrice } from '@/lib/format';
import type { WaterfallStep } from '@/lib/statements';
import type { CompanyData, DriverKey, ScenarioKey } from '@/lib/types';
import type { ExpectedReturn, Valuation } from '@/lib/valuation';

interface Results {
  bear: Valuation;
  base: Valuation;
  bull: Valuation;
  ret: ExpectedReturn;
  implied: Record<DriverKey, number | null>;
}

/** מחיר מול ערך: טווח התרחישים על ציר אחד, עם קו המחיר של היום. */
function PriceVsValue({ data, r }: { data: CompanyData; r: Results }) {
  const price = data.market.price;
  const vals = [r.bear.perShare, r.base.perShare, r.bull.perShare].filter((v) => Number.isFinite(v));
  if (!vals.length) return <p className="muted">חסרים נתונים לחישוב ערך למניה.</p>;
  const lo = Math.min(0, ...vals, price || 0);
  const hi = Math.max(...vals, price || 0) * 1.12 || 1;
  const pos = (v: number) => `${((v - lo) / (hi - lo)) * 100}%`;
  const from = Math.min(r.bear.perShare, r.bull.perShare);
  const to = Math.max(r.bear.perShare, r.bull.perShare);
  const mos = r.base.marginOfSafety;

  return (
    <div className="pv">
      <div className="pv-head">
        <div>
          <div className="eyebrow">מחיר מול ערך</div>
          <div className="pv-verdict">
            {mos == null ? (
              'הזן מחיר שוק כדי לראות מרווח ביטחון'
            ) : mos >= 0 ? (
              <>מרווח ביטחון של <span className="ltr pos">{fmtPct(mos)}</span></>
            ) : (
              <>המחיר גבוה מהערך ב‑<span className="ltr neg">{fmtPct(price / r.base.perShare - 1)}</span></>
            )}
          </div>
        </div>
        <div className="pv-figs">
          <div><span className="label">ערך למניה</span><strong className="ltr">{fmtPrice(r.base.perShare)}</strong></div>
          <div><span className="label">מחיר</span><strong className="ltr">{fmtPrice(price || null)}</strong></div>
        </div>
      </div>
      <div className="pv-track" dir="ltr">
        {lo < 0 && <i className="pv-zero" style={{ left: pos(0) }} />}
        <div className="pv-range" style={{ left: pos(from), width: `calc(${pos(to)} - ${pos(from)})` }} />
        {([['שמרני', r.bear.perShare], ['בסיס', r.base.perShare], ['אופטימי', r.bull.perShare]] as [string, number][]).map(([label, v]) =>
          Number.isFinite(v) ? (
            <div key={label} className={`pv-mark ${label === 'בסיס' ? 'main' : ''}`} style={{ left: pos(v) }}>
              <i />
              <span dir="rtl">{label} <b className="ltr">{fmtPrice(v)}</b></span>
            </div>
          ) : null,
        )}
        {price > 0 && (
          <div className="pv-price" style={{ left: pos(price) }}>
            <span dir="rtl">מחיר <b className="ltr">{fmtPrice(price)}</b></span>
          </div>
        )}
      </div>
    </div>
  );
}

const MARKS = [
  { key: 'historical', label: 'היסטורי', cls: 'mk-hist' },
  { key: 'management', label: 'הנהלה', cls: 'mk-mgmt' },
  { key: 'mine', label: 'התרחיש שלי', cls: 'mk-mine' },
  { key: 'market', label: 'השוק מגלם', cls: 'mk-market' },
] as const;

/** שלוש השכבות על ציר: מה היה, מה ההנהלה אומרת, מה אני מניח, ומה המחיר מגלם. */
function ImpliedTracks({ data, r }: { data: CompanyData; r: Results }) {
  const keys = ENGINE_DRIVERS[data.engine].filter((k) => DRIVER_META[k].solveRange);
  return (
    <>
      <div className="legend">
        {MARKS.map((m) => (
          <span key={m.key}><i className={`mk ${m.cls}`} /> {m.label}</span>
        ))}
      </div>
      {keys.map((k) => {
        const d = data.drivers.find((x) => x.key === k);
        if (!d) return null;
        const f = DRIVER_META[k].format;
        const points = { historical: d.historical, management: d.management, mine: d.scenarios.base, market: r.implied[k] };
        const nums = Object.values(points).filter((v): v is number => v != null && Number.isFinite(v));
        const lo = Math.min(...nums);
        const hi = Math.max(...nums);
        const pad = (hi - lo) * 0.18 || Math.abs(hi) * 0.2 || 0.01;
        const pos = (v: number) => `${((v - (lo - pad)) / (hi - lo + 2 * pad)) * 100}%`;
        return (
          <div key={k} className="track-row">
            <div className="track-label">{DRIVER_META[k].label}</div>
            <div className="track" dir="ltr">
              {MARKS.map((m) => {
                const v = points[m.key];
                return v != null && Number.isFinite(v) ? (
                  <i key={m.key} className={`mk ${m.cls}`} style={{ left: pos(v) }} title={`${m.label}: ${fmtDriver(v, f)}`} />
                ) : null;
              })}
            </div>
            <div className="track-values">
              <span>שלי <b className="ltr">{fmtDriver(points.mine, f)}</b></span>
              <span>שוק <b className="ltr">{fmtDriver(points.market, f)}</b></span>
            </div>
          </div>
        );
      })}
      {!(data.market.price > 0) && <p className="muted small">הזן מחיר שוק כדי לראות מה השוק מגלם.</p>}
    </>
  );
}

export default function ValuationView({
  data,
  results,
  marketCap,
  enterpriseValue,
  onDriver,
  onGoto,
}: {
  data: CompanyData;
  results: Results;
  marketCap: number;
  enterpriseValue: number;
  onDriver: (key: DriverKey, scenario: ScenarioKey, value: number) => void;
  onGoto: (tab: 'valueMap' | 'report' | 'kpis') => void;
}) {
  const [scenario, setScenario] = useState<ScenarioKey>('base');
  const steps: WaterfallStep[] = results.base.bridge.lines.map((l) => ({
    label: l.label,
    value: l.amount,
    kind: l.kind === 'ev' || l.kind === 'equity' ? 'total' : 'delta',
  }));
  return (
    <>
      <ValuationSteps
        data={data}
        results={{ bear: results.bear, base: results.base, bull: results.bull }}
        implied={results.implied}
        scenario={scenario}
        onScenario={setScenario}
        onDriver={onDriver}
        onGoto={onGoto}
      />

      <section className="card reveal hero-card">
        <PriceVsValue data={data} r={results} />
      </section>

      <CompoundLab data={data} marketCap={marketCap} enterpriseValue={enterpriseValue} />

      <section className="card reveal accent-teal">
        <div className="card-head">
          <h2>משווי הפעילות לבעלי המניות</h2>
          <span className="muted small">תרחיש בסיס, מיליוני דולר</span>
        </div>
        {Number.isFinite(results.base.ev) ? <Waterfall steps={steps} label="הגשר משווי הפעילות לשווי לבעלי המניות" tone="teal" /> : <p className="muted">אין שווי פעילות בתרחיש הבסיס.</p>}
      </section>

      <section className="card reveal accent-blue">
        <div className="card-head">
          <h2>מה אני מניח, ומה השוק מגלם</h2>
          <span className="muted small">כל מניע על ציר משלו</span>
        </div>
        <ImpliedTracks data={data} r={results} />
      </section>
    </>
  );
}
