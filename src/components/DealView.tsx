'use client';

import { useMemo, useState } from 'react';
import { type Box, type BoxResult, type DealModel, type GrowthParams, type LayerResult, COLO_AFTER_DEFAULT, type SimpleParams, capRateFloor, simpleDefaults, simpleValuation, valueDeals } from '@/lib/deals';
import { fmtCompact, fmtPct, fmtPrice } from '@/lib/format';
import type { StoredDealModel } from '@/lib/types';

const STATUS: Record<Box['status'], string> = { signedFunded: 'חתום וממומן', signedUnfunded: 'חתום, לא ממומן', pipeline: 'פייפליין' };
const TAG: Record<string, string> = { fact: 'עובדה', guidance: 'הנחיה', estimate: 'הערכה' };
const x2 = (v: number | null) => (v == null || !Number.isFinite(v) ? '—' : v.toFixed(2));
const pct1 = (v: number | null) => (v == null || !Number.isFinite(v) ? '—' : fmtPct(v));
const share = (v: number) => (Number.isFinite(v) ? (v > 0 ? fmtPrice(v) : 'אין ערך') : '—');
const mw = (v: number) => `${Math.round(v).toLocaleString('en-US')}`;

/** שדות שאפשר לערוך ידנית בכל קופסה. null בשדה שיש לו ברירת מחדל פירושו "לפי המתודולוגיה". */
const COMMON_FIELDS: [keyof Box & string, string, boolean][] = [
  ['mwIT', 'הספק, MW IT', false], ['pue', 'PUE', true], ['termYears', 'תקופת חוזה, שנים', false], ['startInYears', 'שנים עד תחילת חיוב', false],
  ['capexTotal', 'קאפקס כולל, $M', false], ['capexSpent', 'קאפקס ששולם, $M', false], ['ownership', 'חלק החברה (0 עד 1)', false],
  ['discountRate', 'תשואה נדרשת', true], ['taxRate', 'מס', true],
];
const GPU_FIELDS: [string, string, boolean][] = [
  ['revPerMwIT', 'הכנסה שנתית למגוואט IT, $M', false], ['prepayPct', 'מקדמה, שיעור מהחוזה', false], ['prepayCreditAfterYears', 'קיזוז מקדמה אחרי שנה', false],
  ['opexPct', 'הוצאות תפעול, שיעור מההכנסה', true], ['hostingPerMwIT', 'אירוח למגוואט IT לשנה, $M', true], ['residualPct', 'ערך שייר GPU', true],
];
const COLO_FIELDS: [string, string, boolean][] = [
  ['rentPerMwIT', 'שכירות בסיס למגוואט IT לשנה, $M', false], ['noiMargin', 'שולי NOI', true], ['escalator', 'מדרגת עלייה שנתית', false], ['maintCapexPct', 'קאפקס תחזוקה, שיעור מה‑NOI', true],
];

function NumField({ label, value, nullable, onChange }: { label: string; value: number | null; nullable: boolean; onChange: (v: number | null) => void }) {
  return (
    <label className="dv-field">
      <span>{label}</span>
      <input
        type="number" step="any" className="ltr" value={value ?? ''} placeholder={nullable ? 'ברירת מחדל' : ''}
        onChange={(e) => onChange(e.target.value === '' ? (nullable ? null : 0) : Number(e.target.value))}
      />
    </label>
  );
}

function BridgeRow({ label, sign, floor, base, growth, strong }: { label: string; sign: string; floor: number; base: number; growth: number; strong?: boolean }) {
  return (
    <tr className={strong ? 'strong' : ''}>
      <td>{label}</td>
      <td className="num"><span className="muted">{sign}</span></td>
      <td className="num"><span className="ltr">{fmtCompact(floor)}</span></td>
      <td className="num"><span className="ltr">{fmtCompact(base)}</span></td>
      <td className="num"><span className="ltr">{fmtCompact(growth)}</span></td>
    </tr>
  );
}

const EMPTY_GROWTH: GrowthParams = { discountRate: null, colo: null, future: null, software: null, overheadPctOfRevenue: null };
const COLO_DEFAULT = COLO_AFTER_DEFAULT;
const FUTURE_DEFAULT = { mwPerYear: 0, firstYear: 2, years: 5, revPerMwIT: 12, capexPerMwIT: 34, termYears: 6, renewYears: 2, renewPricePct: 0.5, opexPerMwIT: 3.2 };
const SOFTWARE_DEFAULT = { arr: 0, growth: 0.5, years: 5, margin: 0.3, terminalGrowth: 0.03 };

/** הערכה בשיטת סכום הדילים: רצפה, בסיס ומחיר, הקופסאות, הגשר, פער המימון, הרגישות ובדיקות השפיות. כל החישוב בקוד. */
export default function DealView({ id, stored, price, onSaved }: { id: number; stored: StoredDealModel; price: number; onSaved: (next: StoredDealModel | undefined) => void }) {
  const [draft, setDraft] = useState<DealModel | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const model = draft ?? stored.model;
  const [mix, setMix] = useState({ debtShare: 0.75, debtCost: 0.08, equityCost: 0.17 });
  const v = useMemo(() => valueDeals(model, price, { debtShare: mix.debtShare, debtCost: mix.debtCost }), [model, price, mix.debtShare, mix.debtCost]);
  const { floor, base, growth } = v;
  const g = model.growth ?? EMPTY_GROWTH;
  const editGrowth = (patch: Partial<GrowthParams>) => editTop({ growth: { ...g, ...patch } });
  const su = useMemo(() => simpleDefaults(model), [model]);
  const sv = useMemo(() => simpleValuation(model, price, su), [model, price, su]);
  const editSimple = (patch: Partial<SimpleParams>) => editTop({ simple: { ...(model.simple ?? {}), ...patch } });
  const [floorCap, setFloorCap] = useState(0.09);
  const cf = useMemo(() => capRateFloor(model, price, floorCap, { debtShare: mix.debtShare, debtCost: mix.debtCost }), [model, price, floorCap, mix.debtShare, mix.debtCost]);
  const failed = v.checks.filter((c) => !c.ok);

  const editBox = (boxId: string, patch: Record<string, unknown>) =>
    setDraft((d) => ({ ...(d ?? stored.model), boxes: (d ?? stored.model).boxes.map((b) => (b.id === boxId ? ({ ...b, ...patch } as Box) : b)) }));
  const editTop = (patch: Partial<DealModel>) => setDraft((d) => ({ ...(d ?? stored.model), ...patch }));

  const save = async () => {
    if (!draft) return;
    setSaving(true);
    setError('');
    try {
      const res = await fetch(`/api/companies/${id}/deals`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model: draft, sources: stored.sources, missing: stored.missing, summary: stored.summary, by: 'user' }) });
      const j = await res.json();
      if (!res.ok) throw new Error((j.issues ?? []).slice(0, 3).map((i: { path: string[]; message: string }) => `${i.path.join('.')}: ${i.message}`).join(' ; ') || 'שמירה נכשלה');
      onSaved(j.dealModel);
      setDraft(null);
    } catch (e) {
      setError(`השמירה נכשלה. ${e instanceof Error ? e.message : ''}`);
    } finally {
      setSaving(false);
    }
  };

  const boxRow = (b: BoxResult, inFloor: boolean) => (
    <tr key={b.id}>
      <td><strong dir="auto">{b.name}</strong><span className="dv-sub">{b.kind === 'gpu' ? 'ענן GPU' : 'קולוקיישן'} · {STATUS[b.status]}{inFloor ? '' : ' · רק בבסיס'}</span></td>
      <td className="num"><span className="ltr">{mw(b.mwIT)} / {mw(b.mwGross)}</span></td>
      <td className="num"><span className="ltr">${b.revPerMwIT.toFixed(2)}M / ${b.revPerMwGross.toFixed(2)}M</span></td>
      <td className="num"><span className="ltr">${b.capexPerMwIT.toFixed(1)}M / ${b.capexPerMwGross.toFixed(1)}M</span></td>
      <td className="num"><span className="ltr">{pct1(b.projectIrr)}</span></td>
      <td className="num">
        <span className={`ltr ${b.leveredIrr == null || (b.leveredDebtShare ?? 0) > 0.9 ? 'muted' : b.leveredIrr >= mix.equityCost ? 'pos' : 'neg'}`}>{pct1(b.leveredIrr)}</span>
        {b.leveredDebtShare != null && <span className="dv-sub">{b.leveredBasis === 'own' ? 'החוב של הקופסה' : 'מימון מונח'}, <span className="ltr">{fmtPct(b.leveredDebtShare, 0)}</span> חוב{b.leveredDebtShare > 0.9 ? ' · לא אמין' : ''}</span>}
      </td>
      <td className="num"><span className="ltr">{x2(b.coverage)}</span></td>
      <td className="num"><span className="ltr">{pct1(b.discountRate)}</span></td>
      <td className="num"><strong className="ltr">{fmtCompact(b.equityValue)}</strong></td>
    </tr>
  );
  const floorIds = new Set(floor.boxes.map((b) => b.id));

  return (
    <section className="dv">
      <div className="dv-hero">
        <div className="dv-kpi"><span>רצפה למניה</span><b className="ltr">{share(floor.perShare)}</b><small>חתום וממומן בלבד, בלי שייר ובלי חידוש</small></div>
        <div className="dv-kpi"><span>שווי בסיס למניה</span><b className="ltr">{share(base.perShare)}</b><small>גם חתום שאינו ממומן, חידוש ושייר של 15%</small></div>
        <div className="dv-kpi"><span>תרחיש צמיחה למניה</span><b className="ltr">{share(growth.perShare)}</b><small>גם מה שאחרי החוזים, הצנרת בהסתברות שלה וקופסאות עתידיות</small></div>
        <div className="dv-kpi"><span>מחיר המניה</span><b className="ltr">{fmtPrice(price)}</b><small>{v.priceToFloor != null ? <>פי <span className="ltr">{v.priceToFloor.toFixed(1)}</span> מהרצפה</> : 'אין רצפה חיובית להשוות אליה'}</small></div>
        <div className="dv-kpi">
          <span>כדי להצדיק את המחיר</span>
          {v.impliedGwPerYear != null ? (
            <>
              <b className="ltr">{v.impliedGwPerYear.toFixed(2)} GW</b>
              <small>{v.impliedGwPerYear < 0 ? 'שלילי: השוק נותן לקופסאות הקיימות פחות ממה שהן שוות בהנחות שלך' : <>גיגוואט חדש בשנה, במשך <span className="ltr">{g.future?.years}</span> שנים, בתנאי הקופסאות העתידיות</>}</small>
            </>
          ) : (
            <>
              <b className="ltr">{v.mwToJustifyPrice.mwIT == null ? '—' : v.mwToJustifyPrice.mwIT === 0 ? '0 MW' : `${mw(v.mwToJustifyPrice.mwIT)} MW`}</b>
              <small>{v.mwToJustifyPrice.mwIT == null ? 'הדיל האחרון לא יוצר ערך לפני מימון, ולכן אין כמות שמצדיקה את המחיר' : <>מגוואט IT חדשים שצריכים להיחתם, בכלכלת הדיל האחרון ({v.mwToJustifyPrice.basis})</>}</small>
            </>
          )}
        </div>
      </div>

      {failed.length > 0 && (
        <div className="dv-alert">
          <strong>{failed.length} בדיקות שפיות לא עוברות.</strong> לפי המתודולוגיה, ההערכה אינה סופית עד שהן מתבררות.
          <ul>{failed.map((c) => <li key={c.key}><b>{c.label}:</b> {c.detail}</li>)}</ul>
        </div>
      )}

      {stored.summary && <p className="dv-summary" dir="auto">{stored.summary}</p>}

      <div className="dv-block">
        <h3>המודל הפשוט: שווי לפי מגוואט</h3>
        <p className="muted small">חוזים חתומים מחושבים לפי המספרים שלהם עצמם. מה שעוד לא נחתם מחושב לפי מחירי הצמיחה שבשדות כאן. בשני המקרים יש ערך שייר בסוף החוזה, ומהכול יורדים חוב נטו ומטה. קולוקיישן: NOI חלקי cap rate. שינוי מחשב מחדש מיד, ונשמר ב&quot;שמור&quot; שבתחתית ההנחות.</p>
        <div className="dv-fields">
          {([['revPerMw', 'הכנסה למגוואט לשנה, $M'], ['opexPerMw', 'תפעול למגוואט לשנה, $M'], ['capexPerMw', 'קאפקס למגוואט, $M'], ['prepayPerMw', 'מקדמה למגוואט, $M'], ['termYears', 'שנות חוזה'], ['residualPct', 'ערך שייר, שיעור מהקאפקס'], ['rate', 'שיעור היוון'], ['unsignedGpuMw', 'מגוואט GPU שלא נחתמו'], ['cap', 'cap rate לקולוקיישן']] as [keyof SimpleParams, string][]).map(([k, label]) => (
            <NumField key={k} label={label} nullable={false} value={su[k]} onChange={(x) => editSimple({ [k]: x ?? 0 })} />
          ))}
        </div>
        <div className="row">
          <span className="small">cap rate:</span>
          {[0.05, 0.075, 0.09].map((c) => <button key={c} type="button" className={`btn small ${Math.abs(su.cap - c) < 1e-9 ? '' : 'ghost'}`} onClick={() => editSimple({ cap: c })}><span className="ltr">{fmtPct(c)}</span></button>)}
          {draft && <button type="button" className="btn small" onClick={save} disabled={saving}>{saving ? 'שומר…' : 'שמור'}</button>}
        </div>
        {sv.gpu.signedMw + sv.gpu.unsignedMw > 0 && (
          <div className="table-wrap">
            <table className="dv-table" dir="ltr">
              <thead><tr><th>מגוואט חדש, $M</th>{sv.unit.flows.map((_, t) => <th key={t} className="num">{t}</th>)}</tr></thead>
              <tbody>
                <tr><td>תזרים נטו</td>{sv.unit.flows.map((x, t) => <td key={t} className="num">{x.toFixed(1)}</td>)}</tr>
                <tr><td>PV</td>{sv.unit.pv.map((x, t) => <td key={t} className="num">{x.toFixed(1)}</td>)}</tr>
              </tbody>
            </table>
            <p className="small">NPV למגוואט חדש: <b className={`ltr ${sv.unit.npv >= 0 ? 'pos' : 'neg'}`}>${sv.unit.npv.toFixed(1)}M</b>, כלומר <b className="ltr">${sv.unit.npv.toFixed(1)}B</b> לגיגוואט. IRR: <span className="ltr">{pct1(sv.unit.irr)}</span>. שולי EBITDA: <span className="ltr">{su.revPerMw > 0 ? fmtPct(1 - su.opexPerMw / su.revPerMw, 0) : '—'}</span>.</p>
          </div>
        )}
        <div className="table-wrap">
          <table className="dv-table">
            <thead><tr><th>שורה</th><th className="num">MW IT</th><th className="num">שווי</th></tr></thead>
            <tbody>
              {sv.gpu.signedMw > 0 && <tr><td>GPU חתום, לפי החוזים: EBITDA של <span className="ltr">{fmtCompact(sv.gpu.signedEbitda)}</span> לשנה, שייר של <span className="ltr">{fmtCompact(sv.gpu.signedResidual)}</span>, פחות קאפקס שנותר</td><td className="num"><span className="ltr">{mw(sv.gpu.signedMw)}</span></td><td className="num"><span className="ltr">{fmtCompact(sv.gpu.signedValue)}</span></td></tr>}
              {sv.colo.signed.mwIT > 0 && <tr><td>קולוקיישן חתום: NOI חלקי <span className="ltr">{fmtPct(su.cap)}</span>, פחות קאפקס שנותר</td><td className="num"><span className="ltr">{mw(sv.colo.signed.mwIT)}</span></td><td className="num"><span className="ltr">{fmtCompact(sv.colo.signed.assetValue - sv.colo.signed.capexRemaining)}</span></td></tr>}
              <tr><td>מזומן, פחות חוב (<span className="ltr">{fmtCompact(sv.debt)}</span>), מטה ואחרים</td><td /><td className="num"><span className="ltr">{fmtCompact(sv.cash - sv.debt - sv.overheadPv + sv.otherNet)}</span></td></tr>
              <tr className="strong"><td>חתום בלבד: שווי למניה</td><td className="num"><span className="ltr">{mw(sv.cases.signed.mw)}</span></td><td className="num"><span className="ltr">{share(sv.cases.signed.perShare)}</span></td></tr>
              {sv.gpu.unsignedMw > 0 && <tr><td>GPU שלא נחתם, במחירי הצמיחה</td><td className="num"><span className="ltr">{mw(sv.gpu.unsignedMw)}</span></td><td className="num"><span className="ltr">{fmtCompact(sv.gpu.unsignedValue)}</span></td></tr>}
              {sv.colo.unsigned.mwIT > 0 && <tr><td>קולוקיישן שלא נחתם (צנרת)</td><td className="num"><span className="ltr">{mw(sv.colo.unsigned.mwIT)}</span></td><td className="num"><span className="ltr">{fmtCompact(sv.colo.unsigned.assetValue - sv.colo.unsigned.capexRemaining)}</span></td></tr>}
              <tr className="strong"><td>כולל מה שלא נחתם: שווי למניה</td><td className="num"><span className="ltr">{mw(sv.cases.all.mw)}</span></td><td className="num"><span className="ltr">{share(sv.cases.all.perShare)}</span></td></tr>
              <tr><td>קאפקס שעוד צריך לממן: חתום / הכול</td><td /><td className="num"><span className="ltr">{fmtCompact(sv.cases.signed.capexToFund)} / {fmtCompact(sv.cases.all.capexToFund)}</span></td></tr>
            </tbody>
          </table>
        </div>
        <p className="muted small">מה שלא נחתם נספר כאילו נחתם היום, בלי הסתברות ובלי דחייה בזמן. אין כאן דילול מגיוס הון.</p>
      </div>

      <div className="dv-block">
        <h3>רצפה לפי cap rate</h3>
        <p className="muted small">מבט של נדל&quot;ן: ה‑NOI השנתי של האתרים חלקי cap rate, פחות הקאפקס שנותר ופחות החוב. חל על אתרי קולוקיישן בלבד.</p>
        <div className="row">
          <span className="small">cap rate:</span>
          {[0.05, 0.075, 0.09, 0.1].map((c) => <button key={c} type="button" className={`btn small ${Math.abs(floorCap - c) < 1e-9 ? '' : 'ghost'}`} onClick={() => setFloorCap(c)}><span className="ltr">{fmtPct(c)}</span></button>)}
        </div>
        {cf.signed.boxes.length + cf.unsigned.boxes.length === 0 ? <p className="muted small">אין במודל אתרי קולוקיישן, ולכן אין רצפה כזו.</p> : (
          <div className="table-wrap">
            <table className="dv-table">
              <thead><tr><th>שורה</th><th className="num">חתום</th><th className="num">לא חתום (צנרת)</th><th className="num">ביחד</th></tr></thead>
              <tbody>
                <tr><td>הספק, MW IT / גרוס</td><td className="num"><span className="ltr">{mw(cf.signed.mwIT)} / {mw(cf.signed.mwGross)}</span></td><td className="num"><span className="ltr">{mw(cf.unsigned.mwIT)} / {mw(cf.unsigned.mwGross)}</span></td><td className="num"><span className="ltr">{mw(cf.signed.mwIT + cf.unsigned.mwIT)} / {mw(cf.signed.mwGross + cf.unsigned.mwGross)}</span></td></tr>
                <tr><td>NOI לשנה</td><td className="num"><span className="ltr">{fmtCompact(cf.signed.noi)}</span></td><td className="num"><span className="ltr">{fmtCompact(cf.unsigned.noi)}</span></td><td className="num"><span className="ltr">{fmtCompact(cf.signed.noi + cf.unsigned.noi)}</span></td></tr>
                <tr><td>NOI ממוצע למגוואט, IT / גרוס</td>
                  <td className="num"><span className="ltr">{cf.signed.noiPerMwIT == null ? '—' : `$${cf.signed.noiPerMwIT.toFixed(2)}M / $${cf.signed.noiPerMwGross!.toFixed(2)}M`}</span></td>
                  <td className="num"><span className="ltr">{cf.unsigned.noiPerMwIT == null ? '—' : `$${cf.unsigned.noiPerMwIT.toFixed(2)}M / $${cf.unsigned.noiPerMwGross!.toFixed(2)}M`}</span></td>
                  <td className="num"><span className="ltr">{cf.signed.mwIT + cf.unsigned.mwIT > 0 ? `$${((cf.signed.noi + cf.unsigned.noi) / (cf.signed.mwIT + cf.unsigned.mwIT)).toFixed(2)}M` : '—'}</span></td></tr>
                <tr><td>שווי הנכסים: NOI חלקי <span className="ltr">{fmtPct(cf.cap)}</span></td><td className="num"><span className="ltr">{fmtCompact(cf.signed.assetValue)}</span></td><td className="num"><span className="ltr">{fmtCompact(cf.unsigned.assetValue)}</span></td><td className="num"><span className="ltr">{fmtCompact(cf.cases.all.assetValue)}</span></td></tr>
                <tr><td>פחות קאפקס שנותר</td><td className="num"><span className="ltr">{fmtCompact(cf.signed.capexRemaining)}</span></td><td className="num"><span className="ltr">{fmtCompact(cf.unsigned.capexRemaining)}</span></td><td className="num"><span className="ltr">{fmtCompact(cf.cases.all.capexRemaining)}</span></td></tr>
                <tr><td>ועוד מזומן, פחות חוב (<span className="ltr">{fmtCompact(cf.debt)}</span>), מטה ואחרים</td><td className="num"><span className="ltr">{fmtCompact(cf.cash - cf.debt - cf.overheadPv + cf.otherNet)}</span></td><td /><td className="num"><span className="ltr">{fmtCompact(cf.cash - cf.debt - cf.overheadPv + cf.otherNet)}</span></td></tr>
                <tr className="strong"><td>שווי לבעלי המניות</td><td className="num"><span className="ltr">{fmtCompact(cf.cases.signed.equity)}</span></td><td /><td className="num"><span className="ltr">{fmtCompact(cf.cases.all.equity)}</span></td></tr>
                <tr><td>כסף שצריך לגייס</td><td className="num"><span className="ltr">{fmtCompact(cf.cases.signed.need)}</span></td><td /><td className="num"><span className="ltr">{fmtCompact(cf.cases.all.need)}</span></td></tr>
                <tr><td>מזה בחוב פרויקט (עד <span className="ltr">{fmtPct(mix.debtShare, 0)}</span> מהקאפקס שנותר)</td><td className="num"><span className="ltr">{fmtCompact(cf.cases.signed.debtRaise)}</span></td><td /><td className="num"><span className="ltr">{fmtCompact(cf.cases.all.debtRaise)}</span></td></tr>
                <tr><td>מזה בהון (הנפקת מניות)</td><td className="num"><span className={`ltr ${cf.cases.signed.equityRaise > 0 ? 'neg' : ''}`}>{fmtCompact(cf.cases.signed.equityRaise)}</span></td><td /><td className="num"><span className={`ltr ${cf.cases.all.equityRaise > 0 ? 'neg' : ''}`}>{fmtCompact(cf.cases.all.equityRaise)}</span></td></tr>
                <tr><td>מניות אחרי ההנפקה, מיליונים</td><td className="num"><span className="ltr">{cf.cases.signed.shares.toFixed(1)}</span></td><td /><td className="num"><span className="ltr">{cf.cases.all.shares.toFixed(1)}</span></td></tr>
                <tr className="strong"><td>רצפה למניה לפי cap rate</td><td className="num"><span className="ltr">{share(cf.cases.signed.perShare)}</span></td><td /><td className="num"><span className="ltr">{share(cf.cases.all.perShare)}</span></td></tr>
              </tbody>
            </table>
          </div>
        )}
        <p className="muted small">הצנרת נספרת כאן כאילו כולה נחתמת, בלי הסתברות. הגיוס הוא לתקופת ההקמה: קאפקס שנותר, פירעונות ושריפת מטה, פחות מזומן, חוב שנחתם וטרם נמשך ותזרים חוזי. ההנפקה במחיר השוק פחות 5%.{cf.gpuExcluded.length > 0 && <> לא נכללו <span className="ltr">{cf.gpuExcluded.length}</span> קופסאות GPU (<span className="ltr">{mw(cf.gpuExcluded.reduce((s, b) => s + b.mwIT, 0))} MW IT</span>): ציוד GPU נשחק בתוך שנים ספורות, ולכן לא מהוונים אותו ב‑cap rate.</>}</p>
      </div>

      <div className="dv-block">
        <h3>הקופסאות</h3>
        <p className="muted small">שורה לכל חוזה. הספק, הכנסה וקאפקס מוצגים בשני הבסיסים: IT ואז גרוס. כל התשואות לפי מלוא העלות. IRR לפני מימון הוא התשואה של הפרויקט כולו. IRR ממונף הוא התשואה על ההון העצמי אחרי החוב: עם החוב ששויך לקופסה, ואם לא שויך לה חוב, במימון מונח של <span className="ltr">{fmtPct(mix.debtShare, 0)}</span> חוב בריבית <span className="ltr">{fmtPct(mix.debtCost)}</span> (אפשר לשנות למטה, בסעיף שיעור ההיוון). ירוק: מעל התשואה שאתה דורש על ההון, <span className="ltr">{fmtPct(mix.equityCost, 0)}</span>. קו במקום מספר: התזרים להון מחליף סימן יותר מפעם אחת, או שלא נדרש הון.</p>
        <div className="table-wrap">
          <table className="dv-table">
            <thead><tr><th>חוזה</th><th className="num">MW, IT / גרוס</th><th className="num">הכנסה לשנה למגוואט</th><th className="num">קאפקס למגוואט</th><th className="num">IRR לפני מימון</th><th className="num">IRR ממונף</th><th className="num">כיסוי חוזי</th><th className="num">היוון</th><th className="num">שווי לבעלי המניות</th></tr></thead>
            <tbody>
              {base.boxes.map((b) => boxRow(floorIds.has(b.id) ? floor.boxes.find((x) => x.id === b.id)! : b, floorIds.has(b.id)))}
              {base.boxes.length === 0 && <tr><td colSpan={9} className="muted">אין חוזים חתומים במודל.</td></tr>}
            </tbody>
          </table>
        </div>
        {model.boxes.some((b) => b.status === 'pipeline') && <p className="muted small">{v.optionality.note}</p>}
      </div>

      <div className="dv-two">
        <div className="dv-block">
          <h3>הגשר לבעלי המניות</h3>
          <table className="dv-table">
            <thead><tr><th>שורה</th><th /><th className="num">רצפה</th><th className="num">בסיס</th><th className="num">צמיחה</th></tr></thead>
            <tbody>
              <BridgeRow label="שווי הקופסאות החתומות" sign="+" floor={floor.boxesValue} base={base.boxesValue} growth={growth.boxesValue - growth.futureValue} />
              <BridgeRow label="צנרת וקופסאות עתידיות" sign="+" floor={0} base={0} growth={growth.futureValue} />
              <BridgeRow label="תוכנה ו‑inference" sign="+" floor={0} base={0} growth={growth.softwarePv} />
              <BridgeRow label="מזומן, כולל מוגבל" sign="+" floor={floor.cash} base={base.cash} growth={growth.cash} />
              <BridgeRow label="חוב שלא שויך לקופסה" sign="−" floor={floor.unassignedDebt} base={base.unassignedDebt} growth={growth.unassignedDebt} />
              <BridgeRow label="עלויות מטה מהוונות" sign="−" floor={floor.overheadPv} base={base.overheadPv} growth={growth.overheadPv} />
              <BridgeRow label="נכסים שמחוץ לקופסאות" sign="+" floor={floor.otherAssets} base={base.otherAssets} growth={growth.otherAssets} />
              <BridgeRow label="התחייבויות אחרות" sign="−" floor={floor.otherLiabilities} base={base.otherLiabilities} growth={growth.otherLiabilities} />
              <BridgeRow label="תמורה מהנפקה לסגירת פער" sign="+" floor={floor.gap.gap} base={base.gap.gap} growth={growth.gap.gap} />
              <BridgeRow label="שווי לבעלי המניות" sign="=" floor={floor.equity} base={base.equity} growth={growth.equity} strong />
              <tr><td>מניות בדילול מלא, מיליונים</td><td className="num muted">÷</td><td className="num"><span className="ltr">{floor.shares.toFixed(1)}</span></td><td className="num"><span className="ltr">{base.shares.toFixed(1)}</span></td><td className="num"><span className="ltr">{growth.shares.toFixed(1)}</span></td></tr>
              <tr className="strong"><td>שווי למניה</td><td /><td className="num"><span className="ltr">{share(floor.perShare)}</span></td><td className="num"><span className="ltr">{share(base.perShare)}</span></td><td className="num"><span className="ltr">{share(growth.perShare)}</span></td></tr>
            </tbody>
          </table>
        </div>

        <div className="dv-block">
          <h3>מקורות ושימושים בתקופת ההקמה</h3>
          <table className="dv-table">
            <thead><tr><th>שורה</th><th className="num">רצפה</th><th className="num">בסיס</th></tr></thead>
            <tbody>
              {([
                ['קאפקס שנותר', (l: LayerResult) => l.gap.remainingCapex], ['פירעונות חוב', () => model.debtMaturitiesInBuild], ['שריפת מזומן של המטה', (l: LayerResult) => l.gap.corporateBurn],
                ['סך השימושים', (l: LayerResult) => l.gap.uses], ['מזומן', (l: LayerResult) => l.cash], ['חוב שנחתם וטרם נמשך', (l: LayerResult) => l.gap.committedUndrawnDebt],
                ['מקדמות שמועדן חוזי', (l: LayerResult) => l.gap.prepaymentsDue], ['תזרים תפעולי חוזי', (l: LayerResult) => l.gap.operatingCashFlow], ['סך המקורות', (l: LayerResult) => l.gap.sources],
              ] as [string, (l: LayerResult) => number][]).map(([label, f]) => (
                <tr key={label} className={label.startsWith('סך') ? 'strong' : ''}><td>{label}</td><td className="num"><span className="ltr">{fmtCompact(f(floor))}</span></td><td className="num"><span className="ltr">{fmtCompact(f(base))}</span></td></tr>
              ))}
              <tr className="strong"><td>פער מימון</td><td className="num"><span className={`ltr ${floor.gap.gap > 0 ? 'neg' : 'pos'}`}>{fmtCompact(floor.gap.gap)}</span></td><td className="num"><span className={`ltr ${base.gap.gap > 0 ? 'neg' : 'pos'}`}>{fmtCompact(base.gap.gap)}</span></td></tr>
            </tbody>
          </table>
          {(floor.newShares > 0 || base.newShares > 0) && <p className="muted small">הפער נסגר בהנפקת מניות במחיר השוק פחות דיסקאונט (10% ברצפה, 5% בבסיס): <span className="ltr">{floor.newShares.toFixed(1)}M</span> מניות ברצפה ו‑<span className="ltr">{base.newShares.toFixed(1)}M</span> בבסיס.</p>}
        </div>
      </div>

      <div className="dv-two">
        <div className="dv-block">
          <h3>רגישות הרצפה</h3>
          <table className="dv-table">
            <tbody>
              <tr className="strong"><td>רצפה</td><td className="num"><span className="ltr">{share(floor.perShare)}</span></td></tr>
              {v.sensitivity.map((s) => <tr key={s.label}><td>{s.label}</td><td className="num"><span className="ltr">{share(s.floorPerShare)}</span></td></tr>)}
              {v.concentration && <tr><td>בלי הלקוח הגדול (<span dir="auto">{v.concentration.customer}</span>, <span className="ltr">{fmtPct(v.concentration.share, 0)}</span> מהקופסאות)</td><td className="num"><span className="ltr">{share(v.concentration.floorWithout)}</span></td></tr>}
            </tbody>
          </table>
          <p className="muted small">אופציונליות, מוצגת בנפרד ואינה ברצפה: <span className="ltr">{mw(v.optionality.freeMwGross)} MW</span> גרוס מאושרים שאין עליהם חוזה.</p>
        </div>

        <div className="dv-block">
          <h3>בדיקות שפיות</h3>
          <ul className="dv-checks">
            {v.checks.map((c) => <li key={c.key} className={c.ok ? 'ok' : 'bad'}><b>{c.ok ? 'עובר' : 'נכשל'}</b><span><strong>{c.label}.</strong> {c.detail}</span></li>)}
          </ul>
        </div>
      </div>

      <div className="dv-block">
        <h3>תרחיש הצמיחה: ההנחות</h3>
        <p className="muted small">כל ההנחות כאן הן הערכות שלך. הן משפיעות רק על עמודת "צמיחה", ולא על הרצפה או על הבסיס. שינוי מחשב מחדש מיד, ונשמר בלחיצה על "שמור" בתחתית.</p>

        <h4>שיעור ההיוון, בלי בטא</h4>
        <div className="dv-fields">
          <NumField label="חלק החוב בקופסה (0 עד 1)" nullable={false} value={mix.debtShare} onChange={(x) => setMix((m0) => ({ ...m0, debtShare: x ?? 0 }))} />
          <NumField label="ריבית החוב" nullable={false} value={mix.debtCost} onChange={(x) => setMix((m0) => ({ ...m0, debtCost: x ?? 0 }))} />
          <NumField label="תשואה נדרשת להון" nullable={false} value={mix.equityCost} onChange={(x) => setMix((m0) => ({ ...m0, equityCost: x ?? 0 }))} />
          <NumField label="שיעור ההיוון לתרחיש" nullable value={g.discountRate} onChange={(x) => editGrowth({ discountRate: x })} />
        </div>
        <div className="row">
          <button type="button" className="btn ghost small" onClick={() => editGrowth({ discountRate: +(mix.debtShare * mix.debtCost + (1 - mix.debtShare) * mix.equityCost).toFixed(4) })}>
            החל את השיעור המחושב: <span className="ltr">{fmtPct(mix.debtShare * mix.debtCost + (1 - mix.debtShare) * mix.equityCost)}</span>
          </button>
          <span className="muted small">שדה ריק: כל קופסה מהוונת בשיעור של החברה שלה.</span>
        </div>

        <h4>אתר קולוקיישן אחרי החוזה</h4>
        <div className="dv-fields">
          {([['exitCap', 'cap rate אחרי החוזה'], ['reletPct', 'NOI בהשכרה מחדש, שיעור מהחוזי'], ['retrofitPerMwIT', 'השקעה מחודשת למגוואט IT, $M'], ['extProb', 'סיכוי שהשוכר יאריך'], ['extYears', 'אורך ההארכה, שנים']] as [keyof typeof COLO_DEFAULT, string][]).map(([k, label]) => (
            <NumField key={k} label={label} nullable={false} value={(g.colo ?? COLO_DEFAULT)[k]} onChange={(x) => editGrowth({ colo: { ...(g.colo ?? COLO_DEFAULT), [k]: x ?? 0 } })} />
          ))}
        </div>

        {v.capScenarios && (
          <div className="row">
            <span className="small">תרחיש הצמיחה למניה לפי cap rate:</span>
            {v.capScenarios.map((s) => {
              const on = Math.abs((g.colo ?? COLO_DEFAULT).exitCap - s.cap) < 1e-9 && !!g.colo;
              return (
                <button key={s.cap} type="button" className={`btn small ${on ? '' : 'ghost'}`} onClick={() => editGrowth({ colo: { ...(g.colo ?? COLO_DEFAULT), exitCap: s.cap } })}>
                  <span className="ltr">{fmtPct(s.cap)}</span> ← <span className="ltr">{share(s.perShare)}</span>
                </button>
              );
            })}
            <span className="muted small">לחיצה מחילה את ה‑cap rate על המודל, ונשמרת ב"שמור את ההנחות".</span>
          </div>
        )}

        <h4>קופסאות עתידיות</h4>
        <div className="dv-fields">
          {([['mwPerYear', 'מגוואט IT חדשים בשנה'], ['firstYear', 'שנה ראשונה (1 = השנה הקרובה)'], ['years', 'כמה שנים בונים'], ['revPerMwIT', 'הכנסה למגוואט IT לשנה, $M'], ['capexPerMwIT', 'קאפקס למגוואט IT, $M'], ['opexPerMwIT', 'עלות הפעלה למגוואט IT לשנה, $M'], ['termYears', 'משך חוזה, שנים'], ['renewYears', 'שנות חידוש'], ['renewPricePct', 'מחיר החידוש, שיעור מהמקורי']] as [keyof typeof FUTURE_DEFAULT, string][]).map(([k, label]) => (
            <NumField key={k} label={label} nullable={false} value={(g.future ?? FUTURE_DEFAULT)[k]} onChange={(x) => editGrowth({ future: { ...(g.future ?? FUTURE_DEFAULT), [k]: x ?? 0 } })} />
          ))}
        </div>
        {v.futureIrr != null && (
          <p className="small">
            ה‑IRR של קופסה עתידית: <b className={`ltr ${v.futureIrr > (g.discountRate ?? 0) ? 'pos' : 'neg'}`}>{fmtPct(v.futureIrr)}</b>
            {g.discountRate != null && <> מול שיעור היוון של <span className="ltr">{fmtPct(g.discountRate)}</span>. כשה‑IRR שווה לשיעור ההיוון, השכבה הזו שווה אפס, לא משנה כמה בונים.</>}
            {v.futureLeveredIrr != null && <> ממונף (<span className="ltr">{fmtPct(mix.debtShare, 0)}</span> חוב ב‑<span className="ltr">{fmtPct(mix.debtCost)}</span>): <b className={`ltr ${v.futureLeveredIrr >= mix.equityCost ? 'pos' : 'neg'}`}>{fmtPct(v.futureLeveredIrr)}</b> מול <span className="ltr">{fmtPct(mix.equityCost, 0)}</span> שאתה דורש על ההון.</>}
          </p>
        )}

        <h4>תוכנה ו‑inference, ומטה</h4>
        <div className="dv-fields">
          {([['arr', 'ARR היום, $M'], ['growth', 'צמיחה שנתית'], ['years', 'שנות צמיחה'], ['margin', 'שולי תרומה עודפים'], ['terminalGrowth', 'צמיחה לטווח ארוך']] as [keyof typeof SOFTWARE_DEFAULT, string][]).map(([k, label]) => (
            <NumField key={k} label={label} nullable={false} value={(g.software ?? SOFTWARE_DEFAULT)[k]} onChange={(x) => editGrowth({ software: { ...(g.software ?? SOFTWARE_DEFAULT), [k]: x ?? 0 } })} />
          ))}
          <NumField label="מטה כשיעור מההכנסות" nullable value={g.overheadPctOfRevenue} onChange={(x) => editGrowth({ overheadPctOfRevenue: x })} />
        </div>

        {v.growthGrid && (
          <>
            <h4>רגישות: שווי למניה לפי שיעור היוון וקצב הקופסאות העתידיות</h4>
            <div className="table-wrap">
              <table className="sm-table" dir="ltr">
                <thead><tr><th className="sm-corner"><span>GW בשנה ↓</span><span>שיעור היוון →</span></th>{v.growthGrid.rates.map((r) => <th key={r}><b>{fmtPct(r, 0)}</b></th>)}</tr></thead>
                <tbody>
                  {v.growthGrid.gws.map((gw, i) => (
                    <tr key={gw}>
                      <th><b>{gw.toFixed(1)} GW</b></th>
                      {v.growthGrid!.perShare[i].map((ps, j) => (
                        <td key={j} style={{ background: !Number.isFinite(ps) ? undefined : ps >= price ? 'rgba(43,168,120,0.22)' : 'rgba(214,84,74,0.2)' }}>{share(ps)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="muted small">ירוק: מעל מחיר השוק (<span className="ltr">{fmtPrice(price)}</span>). אדום: מתחתיו.</p>
          </>
        )}
        {draft && (
          <div className="row">
            <button type="button" className="btn" onClick={save} disabled={saving}>{saving ? 'שומר…' : 'שמור את ההנחות'}</button>
            <button type="button" className="btn ghost" onClick={() => { setDraft(null); setError(''); }} disabled={saving}>בטל שינויים</button>
            {error && <span className="neg small">{error}</span>}
          </div>
        )}
      </div>

      <details className="dv-block">
        <summary>התזרים השנתי של כל קופסה</summary>
        {base.boxes.map((b) => (
          <div key={b.id} className="table-wrap">
            <h4 dir="auto">{b.name} <span className="muted small">(שכבת {floorIds.has(b.id) ? 'הרצפה' : 'הבסיס'}, $M)</span></h4>
            <table className="dv-table">
              <thead><tr><th>שנה</th><th className="num">{b.kind === 'gpu' ? 'הכנסה' : 'NOI'}</th><th className="num">EBITDA</th><th className="num">תזרים לפני מימון</th><th className="num">שירות חוב</th><th className="num">לבעלי המניות</th><th className="num">DSCR</th></tr></thead>
              <tbody>
                {(floorIds.has(b.id) ? floor.boxes.find((x) => x.id === b.id)! : b).rows.map((r) => (
                  <tr key={r.year}><td className="ltr">{r.year}</td><td className="num ltr">{Math.round(r.revenue)}</td><td className="num ltr">{Math.round(r.ebitda)}</td><td className="num ltr">{Math.round(r.fcff)}</td><td className="num ltr">{Math.round(r.debtService)}</td><td className={`num ltr ${r.toEquity < 0 ? 'neg' : ''}`}>{Math.round(r.toEquity)}</td><td className="num ltr">{r.dscr == null ? '—' : r.dscr.toFixed(2)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </details>

      <details className="dv-block">
        <summary>מקור כל קלט ({stored.sources.filter((s) => s.tag === 'estimate').length} הערכות, {stored.missing.length} חסרים)</summary>
        {stored.missing.length > 0 && <ul className="dv-missing">{stored.missing.map((m, i) => <li key={i} dir="auto">{m}</li>)}</ul>}
        <table className="dv-table">
          <thead><tr><th>קלט</th><th className="num">ערך</th><th>תיוג</th><th>ציטוט או הערה</th></tr></thead>
          <tbody>
            {stored.sources.map((s, i) => (
              <tr key={i}><td><span className="ltr">{s.boxId ? `${s.boxId} · ` : ''}{s.field}</span></td><td className="num ltr">{s.value ?? '—'}</td><td><span className={`origin ${s.tag === 'estimate' ? 'proposed' : 'stated'}`}>{TAG[s.tag]}</span></td>
                <td dir="auto" className="small">{s.quote ? `"${s.quote}"` : ''} {s.note ?? ''} {s.url && <a href={s.url} target="_blank" rel="noreferrer">מקור</a>}</td></tr>
            ))}
          </tbody>
        </table>
        <p className="muted small">שדה שלא מופיע כאן ויש לו ברירת מחדל במתודולוגיה (PUE, הוצאות תפעול, שכירות פנימית, שייר, שיעורי היוון, מס) מחושב לפי ברירת המחדל של השכבה.</p>
      </details>

      <details className="dv-block" open={!!draft}>
        <summary>עריכה ידנית של הנתונים</summary>
        <p className="muted small">כל שינוי מחשב מחדש את כל המסך מיד. שדה ריק שכתוב בו "ברירת מחדל" משתמש בערך של המתודולוגיה. השינויים נשמרים רק בלחיצה על "שמור".</p>
        <div className="dv-fields">
          <NumField label="מזומן, כולל מוגבל, $M" value={model.cash} nullable={false} onChange={(x) => editTop({ cash: x ?? 0 })} />
          <NumField label="מטה לשנה (כולל תגמול מניות), $M" value={model.overheadAnnual} nullable={false} onChange={(x) => editTop({ overheadAnnual: x ?? 0 })} />
          <NumField label="מניות בדילול מלא, מיליונים" value={model.sharesDiluted} nullable={false} onChange={(x) => editTop({ sharesDiluted: x || 1 })} />
          <NumField label="פירעונות חוב בתקופת ההקמה, $M" value={model.debtMaturitiesInBuild} nullable={false} onChange={(x) => editTop({ debtMaturitiesInBuild: x ?? 0 })} />
          <NumField label="תקופת הקמה, שנים" value={model.buildYears} nullable={false} onChange={(x) => editTop({ buildYears: x ?? 0 })} />
          <NumField label="סך החוב במאזן, $M" value={model.totalDebtOnBalanceSheet} nullable onChange={(x) => editTop({ totalDebtOnBalanceSheet: x })} />
        </div>
        {model.boxes.map((b) => (
          <div key={b.id} className="dv-edit-box">
            <div className="dv-edit-head">
              <strong dir="auto">{b.name}</strong>
              <select value={b.status} onChange={(e) => editBox(b.id, { status: e.target.value })} aria-label="סיווג החוזה">
                {Object.entries(STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
              <label className="dv-check"><input type="checkbox" checked={b.investmentGrade} onChange={(e) => editBox(b.id, { investmentGrade: e.target.checked })} /> לקוח בדירוג השקעה</label>
              <label className="dv-check"><input type="checkbox" checked={b.delivered} onChange={(e) => editBox(b.id, { delivered: e.target.checked })} /> כבר נמסר</label>
              {b.kind === 'gpu' && <label className="dv-check"><input type="checkbox" checked={b.prepayReceived} onChange={(e) => editBox(b.id, { prepayReceived: e.target.checked })} /> המקדמה התקבלה</label>}
            </div>
            <div className="dv-fields">
              {[...COMMON_FIELDS, ...(b.kind === 'gpu' ? GPU_FIELDS : COLO_FIELDS)].map(([k, label, nullable]) => (
                <NumField key={k} label={label} nullable={nullable} value={(b as unknown as Record<string, number | null>)[k]} onChange={(x) => editBox(b.id, { [k]: x })} />
              ))}
              {b.debt && (
                <>
                  <NumField label="חוב הפרויקט, $M" nullable={false} value={b.debt.amount} onChange={(x) => editBox(b.id, { debt: { ...b.debt!, amount: x ?? 0 } })} />
                  <NumField label="מתוכו נמשך, $M" nullable={false} value={b.debt.drawn} onChange={(x) => editBox(b.id, { debt: { ...b.debt!, drawn: x ?? 0 } })} />
                  <NumField label="ריבית" nullable={false} value={b.debt.rate} onChange={(x) => editBox(b.id, { debt: { ...b.debt!, rate: x ?? 0 } })} />
                  <NumField label="סילוק, שנים" nullable={false} value={b.debt.amortYears} onChange={(x) => editBox(b.id, { debt: { ...b.debt!, amortYears: x ?? 0 } })} />
                </>
              )}
            </div>
          </div>
        ))}
        {draft && (
          <div className="row">
            <button type="button" className="btn" onClick={save} disabled={saving}>{saving ? 'שומר…' : 'שמור'}</button>
            <button type="button" className="btn ghost" onClick={() => { setDraft(null); setError(''); }} disabled={saving}>בטל שינויים</button>
            {error && <span className="neg small">{error}</span>}
          </div>
        )}
      </details>

      <p className="muted small dv-foot">
        הערכה בשיטת סכום הדילים, לפי הנתונים ל‑<span className="ltr">{model.asOf}</span>. עודכן ב‑<span className="ltr">{stored.updatedAt.slice(0, 10)}</span> {stored.by === 'user' ? 'בעריכה ידנית' : 'בריצה'}.
        המיפוי נעשה ב‑Opus, וכל החישוב בקוד של האתר.
      </p>
    </section>
  );
}
