'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import CountUp from './CountUp';
import ManagementHistory from './ManagementHistory';
import PricedHistory from './PricedHistory';
import SensitivityMatrix from './SensitivityMatrix';
import { fmtCompact, fmtPct, fmtPrice } from '@/lib/format';
import { type CaseResult, threeValuations } from '@/lib/three';
import type { CompanyData } from '@/lib/types';

const TITLES: Record<CaseResult['key'], { n: number; title: string; sub: string }> = {
  market: { n: 1, title: 'מה השוק מתמחר', sub: 'המחיר של היום' },
  financials: { n: 2, title: 'לפי הדוחות', sub: 'אם העסק ימשיך כמו שהיה' },
  management: { n: 3, title: 'לפי ההנהלה', sub: 'אם התחזיות שלה יתממשו' },
  mine: { n: 4, title: 'לפי ההנחות שלי', sub: 'מה שאני חושב שיקרה' },
};
type MyCase = { growth: number; margin: number; growthPath?: number[] };
const x1 = (v: number | null) => (v == null || !Number.isFinite(v) || v <= 0 ? '—' : `${v.toFixed(1)}x`);

const ORIGIN: Record<string, string> = { stated: 'ההנהלה אמרה', proposed: 'הצעת Opus', statements: 'מהדוחות' };
function OriginTag({ o }: { o?: string }) {
  return o && ORIGIN[o] ? <span className={`origin ${o}`}>{ORIGIN[o]}</span> : null;
}

function GrowthRow({ c }: { c: CaseResult }) {
  const path = c.growthPath ?? [];
  if (!path.length) return <div><dt>צמיחה שנתית <OriginTag o={c.origins?.growth} /></dt><dd className="ltr">{fmtPct(c.growth)}</dd></div>;
  return (
    <div className="growth-path-row">
      <dt>צמיחה לפי שנים <OriginTag o={c.origins?.growth} /></dt>
      <dd className="ltr">{path.map((g) => fmtPct(g, 0)).join(' → ')} → {fmtPct(c.growth, 0)}</dd>
    </div>
  );
}

function Card({ c, price, children }: { c: CaseResult; price: number; children?: React.ReactNode }) {
  const t = TITLES[c.key];
  const gap = c.key !== 'market' && c.perShare != null && price > 0 ? c.perShare / price - 1 : null;
  return (
    <div className={`case case-${c.key} ${c.status}`}>
      <div className="case-head">
        <span className="case-n ltr">{t.n}</span>
        <div>
          <strong>{t.title}</strong>
          <span>{t.sub}</span>
        </div>
      </div>
      {c.status === 'missing' ? (
        <p className="case-missing">{c.note}</p>
      ) : c.key !== 'market' && c.perShare != null && c.perShare <= 0 ? (
        <>
          <div className="case-value none">אין ערך לבעלי המניות</div>
          <p className="case-note">
            {c.ev != null && c.ev <= 0
              ? 'בהנחות האלה העסק לא מייצר מזומן, ולכן אין לו שווי פעילות חיובי.'
              : <>שווי הפעילות (<span className="ltr">{fmtCompact(c.ev)}</span>) נמוך מהחוב ומשאר התביעות שקודמות לבעלי המניות.</>}{' '}
            {c.note}
          </p>
          <dl className="case-facts">
            <GrowthRow c={c} />
            <div><dt>מרווח EBITDA</dt><dd className="ltr">{fmtPct(c.margin)}</dd></div>
          </dl>
        </>
      ) : (
        <>
          <div className="case-value"><CountUp value={c.perShare} format={fmtPrice} /></div>
          <div className="case-gap">
            {c.key === 'market' ? (
              <span className="muted">שווי פעילות <span className="ltr">{fmtCompact(c.ev)}</span></span>
            ) : gap == null ? (
              <span className="muted">אין מחיר להשוואה</span>
            ) : (
              <span className={gap >= 0 ? 'pos' : 'neg'}>
                <span className="ltr">{gap >= 0 ? '+' : ''}{fmtPct(gap, 0)}</span> מול המחיר
              </span>
            )}
          </div>
          <dl className="case-facts">
            <GrowthRow c={c} />
            <div><dt>{c.afterDa ? 'מרווח תפעולי' : 'מרווח EBITDA'} <OriginTag o={c.origins?.margin} /></dt><dd className="ltr">{fmtPct(c.margin)}</dd></div>
            {c.capexPath && c.capexPath.length > 0 && (
              <div className="growth-path-row">
                <dt>השקעות לפי שנים <OriginTag o={c.origins?.capex} /></dt>
                <dd className="ltr">{c.capexPath.map((x) => fmtCompact(x)).join(' → ')}</dd>
              </div>
            )}
            {c.forecastEbitda != null && (
              <div><dt>{c.afterDa ? 'רווח תפעולי חזוי' : 'EBITDA חזוי'}{c.forecastYear ? <> ל‑<span className="ltr">{c.forecastYear}</span></> : ''}</dt><dd className="ltr">{fmtCompact(c.forecastEbitda)}</dd></div>
            )}
            {c.forwardMultiple != null ? (
              <>
                <div><dt>מכפיל מוצדק על {c.afterDa ? 'הרווח התפעולי' : 'ה‑EBITDA'} של היום</dt><dd className="ltr">{x1(c.multiple)}</dd></div>
                <div><dt>מכפיל מוצדק על {c.afterDa ? 'הרווח התפעולי' : 'ה‑EBITDA'} של <span className="ltr">{c.forecastYear}</span></dt><dd className="ltr">{x1(c.forwardMultiple)}</dd></div>
                <div><dt>השוק משלם היום על {c.afterDa ? 'הרווח התפעולי' : 'ה‑EBITDA'} של <span className="ltr">{c.forecastYear}</span></dt><dd className="ltr">{x1(c.marketForwardMultiple ?? null)}</dd></div>
              </>
            ) : (
              <div><dt>מכפיל שנגזר</dt><dd className="ltr">{x1(c.multiple)}</dd></div>
            )}
          </dl>
          {c.note && <p className="case-note">{c.note}</p>}
        </>
      )}
      {children}
    </div>
  );
}

/** שלוש ההערכות של החברה זו לצד זו, על אותה משוואה: השוק, הדוחות וההנהלה. */
export default function ThreeValuations({ data, id }: { data: CompanyData; id?: number }) {
  // ההנחות של המשתמש נשמרות בשרת (שדה נפרד מהמודל), ומוצגות כהערכה רביעית
  const [mine, setMine] = useState<MyCase | null>(data.myCase ?? null);
  const [saveError, setSaveError] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const saveMine = (next: MyCase | null) => {
    setMine(next);
    if (id == null) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      try {
        const res = await fetch(`/api/companies/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ myCase: next }) });
        setSaveError(!res.ok);
      } catch {
        setSaveError(true);
      }
    }, 500);
  };
  const t = useMemo(() => threeValuations({ ...data, myCase: mine ?? undefined }), [data, mine]);
  if (!t) {
    return (
      <section className="three empty">
        <p className="muted">שלוש ההערכות יופיעו כאן אחרי ייבוא הדוחות. לחץ "רענון נתונים".</p>
      </section>
    );
  }
  // נקודת המוצא של המחוונים: הנחות ההנהלה אם נקראו, אחרת מה שעולה מהדוחות
  const seedFrom = t.management.status === 'ok' ? t.management : t.financials;
  const seed = { growth: seedFrom.growth ?? 0, margin: seedFrom.margin ?? 0 };
  const seedLabel = t.management.status === 'ok' ? 'ההנהלה' : 'הדוחות';
  const seedPath = seedFrom.growthPath ?? [];
  const path = mine ? (mine.growthPath ?? []) : seedPath;
  const current = (): MyCase => ({ growth: mine?.growth ?? seed.growth, margin: mine?.margin ?? seed.margin, growthPath: path });
  const setPath = (next: number[]) => saveMine({ ...current(), growthPath: next });
  const mineCard: CaseResult = t.mine ?? { key: 'mine', status: 'missing', perShare: null, ev: null, growth: null, margin: null, multiple: null, baseEbitda: null, note: 'קבע צמיחה לכל שנה, צמיחה לטווח הארוך ומרווח. ההערכה תישמר ותופיע כאן ובעמוד הראשי.' };
  const cases = [t.market, t.financials, t.management, mineCard];
  const price = data.market.price;
  const vals = cases.flatMap((c) => (c.perShare != null && Number.isFinite(c.perShare) ? [c.perShare] : []));
  const lo = Math.min(0, ...vals);
  const hi = Math.max(...vals, 0.01) * 1.1;
  const pos = (v: number) => `${((v - lo) / (hi - lo)) * 100}%`;
  const mc = data.managementCase;
  const pendingSources = data.inbox?.length ?? 0;

  return (
    <section className="three">
      <div className="three-cards">
        {cases.map((c) => (
          <Card key={c.key} c={c} price={price}>
            {c.key === 'mine' && (
              <div className="what-if">
                <div className="what-if-head">
                  <strong>ההנחות שלי</strong>
                  {mine && <button type="button" className="link small" onClick={() => saveMine(null)}>מחיקת ההנחות שלי</button>}
                </div>
                <div className="path">
                  <div className="path-head">
                    <span>צמיחה שנה אחר שנה</span>
                    <span className="muted small">למשל 80 בשנה הקרובה, אחר כך 30, אחר כך 20</span>
                  </div>
                  <div className="path-years">
                    {path.map((g, i) => (
                      <label key={i}>
                        <span className="muted small">שנה <span className="ltr">{i + 1}</span></span>
                        <span className="path-input">
                          <input
                            type="number" step="1" className="ltr" aria-label={`צמיחה בשנה ${i + 1}, באחוזים`}
                            value={Math.round(g * 1000) / 10}
                            onChange={(e) => {
                              const v = Number(e.target.value);
                              if (e.target.value !== '' && Number.isFinite(v)) setPath(path.map((x, j) => (j === i ? Math.max(-0.9, Math.min(5, v / 100)) : x)));
                            }}
                          />
                          <i>%</i>
                        </span>
                      </label>
                    ))}
                    {path.length < 10 && (
                      <button type="button" className="path-btn" onClick={() => setPath([...path, path.length ? path[path.length - 1] : (mine?.growth ?? seed.growth)])}>+ שנה</button>
                    )}
                    {path.length > 0 && <button type="button" className="path-btn" onClick={() => setPath(path.slice(0, -1))}>הסר שנה</button>}
                  </div>
                </div>
                {([
                  ['growth', path.length ? 'צמיחה בשנים שאחר כך' : 'צמיחה שנתית', -0.1, 0.4],
                  ['margin', 'מרווח EBITDA', 0, 0.7],
                ] as ['growth' | 'margin', string, number, number][]).map(([k, label, min, max]) => {
                  const v = mine?.[k] ?? seed[k];
                  return (
                    <label key={k} className="what-if-row">
                      <span>{label}</span>
                      <b className="ltr">{fmtPct(v)}</b>
                      <input
                        type="range" min={Math.min(min, seed[k])} max={Math.max(max, seed[k])} step={0.005} value={v} dir="ltr"
                        onChange={(e) => saveMine({ ...current(), [k]: Number(e.target.value) })}
                      />
                      <span className="muted small">{seedLabel}: <span className="ltr">{fmtPct(seed[k])}</span></span>
                    </label>
                  );
                })}
                {saveError && <span className="neg small">השמירה נכשלה. ההנחות יאבדו ברענון העמוד.</span>}
              </div>
            )}
          </Card>
        ))}
      </div>

      {vals.length > 1 && (
        <div className="three-axis" dir="ltr" aria-hidden>
          {lo < 0 && <i className="axis-zero" style={{ left: pos(0) }} />}
          {cases.map((c) =>
            c.perShare != null && Number.isFinite(c.perShare) ? (
              <div key={c.key} className={`axis-mark case-${c.key}`} style={{ left: pos(c.perShare) }}>
                <i />
                <span>{TITLES[c.key].n}</span>
              </div>
            ) : null,
          )}
        </div>
      )}

      <SensitivityMatrix data={{ ...data, myCase: mine ?? undefined }} />

      {data.snapshots && data.snapshots.length > 0 && <PricedHistory snapshots={data.snapshots} />}

      {mc && (mc.summary || mc.focus.length > 0) && (
        <div className="three-mgmt">
          {mc.summary && <p>{mc.summary}</p>}
          {mc.focus.length > 0 && (
            <div className="focus">
              <span className="muted small">מה ההנהלה רוצה שנסתכל עליו:</span>
              {mc.focus.map((f) => <span key={f} className="focus-chip" dir="auto">{f}</span>)}
            </div>
          )}
          {mc.proposed && (
            <div className="proposal">
              <strong>ההנחות ש‑Opus מציע מתוך השיחה</strong>
              <span className="muted small">אלה לא דברי ההנהלה אלא הערכה מנומקת למה שהיא לא נקבה בו במספר. מספר שההנהלה אמרה גובר עליהן, ואפשר לשנות אותן בכרטיס "לפי ההנחות שלי".</span>
              <div className="proposal-nums">
                {mc.proposed.growthPath.length > 0 && <span>צמיחה לפי שנים <b className="ltr">{mc.proposed.growthPath.map((x) => fmtPct(x, 0)).join(' → ')}</b></span>}
                {mc.proposed.longTermGrowth != null && <span>צמיחה אחר כך <b className="ltr">{fmtPct(mc.proposed.longTermGrowth, 0)}</b></span>}
                {mc.proposed.targetMargin != null && <span>מרווח רווח בבשלות <b className="ltr">{fmtPct(mc.proposed.targetMargin)}</b></span>}
                {mc.proposed.capexPath && mc.proposed.capexPath.length > 0 && <span>השקעות לפי שנים <b className="ltr">{mc.proposed.capexPath.map((x) => fmtCompact(x)).join(' → ')}</b></span>}
                {mc.proposed.matureCapexPct != null && <span>השקעות בבשלות <b className="ltr">{fmtPct(mc.proposed.matureCapexPct, 0)}</b> מההכנסות</span>}
              </div>
              <p dir="auto">{mc.proposed.reasoning}</p>
              {mc.proposed.basis.length > 0 && (
                <details>
                  <summary>על מה זה נשען ({mc.proposed.basis.length} ציטוטים)</summary>
                  <ul>
                    {mc.proposed.basis.map((b, i) => (
                      <li key={i} dir="auto">"{b.quote}"{b.url && <> · <a href={b.url} target="_blank" rel="noreferrer">מקור</a></>}</li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
          )}
          {mc.sources.length > 0 && (
            <div className="muted small">
              מקורות:{' '}
              {mc.sources.map((s, i) => (
                <span key={s.url || s.title}>
                  {i > 0 && ' · '}
                  {s.url ? <a href={s.url} target="_blank" rel="noreferrer" dir="auto">{s.title}</a> : <span dir="auto">{s.title}</span>}
                  {s.date && <span className="ltr"> ({s.date})</span>}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {mc && <ManagementHistory current={mc} history={data.managementHistory ?? []} />}

      <p className="three-foot muted small">
        שלוש ההערכות מחושבות באותה משוואה: היוון של {t.years} שנים בתשואה נדרשת של <span className="ltr">{fmtPct(t.requiredReturn, 0)}</span>, עם אותו גשר לבעלי המניות ואותו דילול.
        ההבדל ביניהן הוא רק בצמיחה, במרווח ובבסיס הרווח.{' '}
        נקודת המוצא היא {t.trailing ? '12 החודשים שהסתיימו ב‑' : 'שנת הכספים שהסתיימה ב‑'}<span className="ltr">{t.baseEnd.split('-').reverse().join('.')}</span>.
        {mc?.bridge ? ' הגשר נלקח מתרחיש ההנהלה, כך שהוא מתאים למדד הרווח שלה.' : pendingSources > 0 ? ` יש ${pendingSources} מקורות עם פריטי מאזן שממתינים לאישור בלשונית "מקורות"; עד אז הגשר עלול להיות חסר.` : ''}
      </p>
    </section>
  );
}
