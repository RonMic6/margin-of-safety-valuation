'use client';

import NumInput from './NumInput';
import { ENGINE_LABELS } from '@/lib/defaults';
import { fmtMoney } from '@/lib/format';
import { fmtPct } from '@/lib/format';
import type { CapacityTier, CompanyData, EngineKind, Kpi, SegmentModel } from '@/lib/types';

const uid = () => (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2));

const METHODS: { key: EngineKind; when: string }[] = [
  { key: 'dcf', when: 'עסק תפעולי שאפשר לחזות לו הכנסות, מרווח ותזרים. ברירת המחדל לרוב החברות.' },
  { key: 'ebitdaMultiple', when: 'עסק בשל ויציב, שמקובל לתמחר אותו לפי מכפיל על הרווח התפעולי.' },
  { key: 'sotp', when: 'כמה עסקים שונים תחת קורת גג אחת. כל מגזר מוערך לפי הצמיחה והרווחיות שלו, ואז מסכמים.' },
  { key: 'perUnit', when: 'הנכס הוא הקיבולת עצמה: מגה‑ואט, חדרים, מנויים, חביות. המדד הוא שווי ליחידה.' },
  { key: 'projectNpv', when: 'חברת ייזום או פרויקטים, שכל פרויקט בה מוערך בנפרד ואז מסכמים.' },
];

/** השאלה שהאתר שואל על כל חברה חדשה: איך להעריך אותה, ומה המדד שחשוב בה. */
export function LensCard({ data, onChange }: { data: CompanyData; onChange: (p: Partial<CompanyData>) => void }) {
  const note = data.lens?.note ?? '';
  const choose = (engine: EngineKind) =>
    onChange({
      engine,
      lens: { chosen: true, note },
      capacity: engine === 'perUnit' && !data.capacity ? { unit: 'MW', tiers: [{ id: uid(), name: 'פעיל', units: 0, valuePerUnit: 0, probability: 1 }] } : data.capacity,
    });
  return (
    <section className="card lens-card">
      <div className="eyebrow">{data.lens?.chosen ? 'שיטת ההערכה' : 'לפני שמתחילים'}</div>
      <h2>איך להעריך את {data.name || data.ticker}?</h2>
      <p className="muted">
        לכל חברה מדד אחר שנכון להסתכל דרכו. הבחירה קובעת איך נבנה הערך בלשונית "הערכת שווי", ומה נחפש בדוחות ובשיחות המשקיעים.
      </p>
      <div className="methods">
        {METHODS.map((m) => (
          <button key={m.key} className={`method ${data.lens?.chosen && data.engine === m.key ? 'on' : ''}`} onClick={() => choose(m.key)}>
            <strong>{ENGINE_LABELS[m.key]}</strong>
            <span>{m.when}</span>
          </button>
        ))}
      </div>
      <label className="field" style={{ display: 'block', marginTop: 16 }}>
        <span className="muted small">מה המדד החשוב בחברה הזו, ומה לחפש בשיחות המשקיעים?</span>
        <textarea
          rows={2}
          value={note}
          placeholder="למשל: המדד היחיד שחשוב הוא מגה‑ואט. לעקוב אחרי קיבולת פעילה, קיבולת חתומה, עלות הקמה למגה‑ואט והכנסה למגה‑ואט."
          onChange={(e) => onChange({ lens: { chosen: data.lens?.chosen ?? false, note: e.target.value } })}
        />
      </label>
    </section>
  );
}

export default function KpiPanel({ data, onChange }: { data: CompanyData; onChange: (p: Partial<CompanyData>) => void }) {
  const kpis = data.kpis ?? [];
  const cap = data.capacity;
  const segs = data.segmentModels ?? [];
  const setSeg = (id: string, p: Partial<SegmentModel>) => onChange({ segmentModels: segs.map((x) => (x.id === id ? { ...x, ...p } : x)) });
  const setKpi = (id: string, p: Partial<Kpi>) => onChange({ kpis: kpis.map((k) => (k.id === id ? { ...k, ...p } : k)) });
  const setTier = (id: string, p: Partial<CapacityTier>) => cap && onChange({ capacity: { ...cap, tiers: cap.tiers.map((t) => (t.id === id ? { ...t, ...p } : t)) } });

  return (
    <>
      <LensCard data={data} onChange={onChange} />

      {data.engine === 'perUnit' && cap && (
        <section className="card">
          <div className="card-head">
            <h2>הקיבולת</h2>
            <label className="row small muted">
              יחידת המידה
              <input style={{ width: 90 }} dir="ltr" value={cap.unit} onChange={(e) => onChange({ capacity: { ...cap, unit: e.target.value } })} aria-label="יחידת המידה" />
            </label>
          </div>
          <p className="muted small">
            כל שכבה היא קיבולת בשלב אחר. שווי ליחידה במיליוני דולר; ההסתברות היא הסיכוי שהשכבה תגיע להפעלה.
          </p>
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>שכבה</th><th>יחידות ({cap.unit})</th><th>שווי ליחידה ($M)</th><th>הסתברות</th><th className="num">שווי השכבה</th><th></th></tr>
              </thead>
              <tbody>
                {cap.tiers.map((t) => (
                  <tr key={t.id}>
                    <td><input value={t.name} onChange={(e) => setTier(t.id, { name: e.target.value })} aria-label="שם השכבה" /></td>
                    <td><NumInput label="יחידות" value={t.units} onChange={(v) => setTier(t.id, { units: v ?? 0 })} /></td>
                    <td><NumInput label="שווי ליחידה" value={t.valuePerUnit} onChange={(v) => setTier(t.id, { valuePerUnit: v ?? 0 })} /></td>
                    <td><NumInput label="הסתברות" kind="pct" value={t.probability} onChange={(v) => setTier(t.id, { probability: v ?? 0 })} /></td>
                    <td className="num"><span className="ltr">${fmtMoney(t.units * t.valuePerUnit * t.probability)}M</span></td>
                    <td><button className="link" onClick={() => onChange({ capacity: { ...cap, tiers: cap.tiers.filter((x) => x.id !== t.id) } })}>הסרה</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="row" style={{ marginTop: 12 }}>
            <button className="btn ghost" onClick={() => onChange({ capacity: { ...cap, tiers: [...cap.tiers, { id: uid(), name: '', units: 0, valuePerUnit: 0, probability: 1 }] } })}>
              + שכבה
            </button>
          </div>
        </section>
      )}

      <section className="card">
        <div className="card-head">
          <h2>מגזרי פעילות וסוגי הכנסות</h2>
          <span className="muted small">
            {data.segmentsChecked ? `נבדק מול ביאור המגזרים בדוח ב‑${data.segmentsChecked}` : 'עדיין לא נבדק מול הדוח'}
          </span>
        </div>
        {segs.length === 0 ? (
          <p className="muted">
            {data.segmentsChecked
              ? 'החברה מדווחת כמגזר פעילות אחד.'
              : <>לא ידוע עדיין אם יש לחברה כמה מגזרים. כתוב ל‑Claude <strong>קרא את הביאורים של {data.name || data.ticker}</strong>, והוא יבדוק את ביאור המגזרים וירשום אותם כאן.</>}
          </p>
        ) : (
          <>
            {segs.length > 1 && data.engine !== 'sotp' && (
              <div className="notice warn">
                לחברה יש {segs.length} מגזרים, והיא מוערכת כרגע כגוש אחד. אם המגזרים שונים באופיים, בחר למעלה "סכום מגזרים" כדי להעריך כל אחד בנפרד.
              </div>
            )}
            <div className="table-wrap">
              <table>
                <thead>
                  <tr><th>מגזר</th><th>הכנסות ($M)</th><th>EBITDA ($M)</th><th>מרווח היום</th><th>צמיחה שנתית</th><th>מרווח יעד</th><th>השקעות מההכנסות</th><th></th></tr>
                </thead>
                <tbody>
                  {segs.map((sg) => (
                    <tr key={sg.id}>
                      <td><input value={sg.name} onChange={(e) => setSeg(sg.id, { name: e.target.value })} aria-label="שם המגזר" />{sg.source && <div className="muted small" dir="auto">{sg.source}</div>}</td>
                      <td><NumInput label="הכנסות" value={sg.revenue} onChange={(v) => setSeg(sg.id, { revenue: v ?? 0 })} /></td>
                      <td><NumInput label="EBITDA" value={sg.ebitda} onChange={(v) => setSeg(sg.id, { ebitda: v ?? 0 })} /></td>
                      <td><span className="ltr">{fmtPct(sg.revenue > 0 ? sg.ebitda / sg.revenue : null)}</span></td>
                      <td><NumInput label="צמיחה שנתית" kind="pct" value={sg.growth} onChange={(v) => setSeg(sg.id, { growth: v ?? 0 })} /></td>
                      <td><NumInput label="מרווח יעד" kind="pct" value={sg.margin} onChange={(v) => setSeg(sg.id, { margin: v ?? 0 })} /></td>
                      <td><NumInput label="השקעות מההכנסות" kind="pct" value={sg.capexPct} onChange={(v) => setSeg(sg.id, { capexPct: v ?? 0 })} /></td>
                      <td><button className="link" onClick={() => onChange({ segmentModels: segs.filter((x) => x.id !== sg.id) })}>הסרה</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        <div className="row" style={{ marginTop: 12 }}>
          <button className="btn ghost" onClick={() => onChange({ segmentModels: [...segs, { id: uid(), name: '', revenue: 0, ebitda: 0, growth: 0.05, margin: 0.2, capexPct: 0.05, source: 'הוזן ידנית' }] })}>
            + מגזר
          </button>
        </div>
      </section>

      <section className="card">
        <div className="card-head">
          <h2>מדדי מפתח</h2>
          <span className="muted small">המספרים שההנהלה מדווחת עליהם ושאינם בדוחות הכספיים</span>
        </div>
        {kpis.length === 0 ? (
          <p className="muted">
            עדיין אין מדדים. כתוב ל‑Claude <strong className="ltr">עדכן את {data.ticker}</strong>, והוא ירשום מהשיחה ומהמצגת את המדדים שציינת למעלה. אפשר גם להוסיף ידנית.
          </p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>מדד</th><th>ערך</th><th>יחידה</th><th>תקופה</th><th>מקור והערה</th><th></th></tr>
              </thead>
              <tbody>
                {kpis.map((k) => (
                  <tr key={k.id}>
                    <td><input value={k.name} onChange={(e) => setKpi(k.id, { name: e.target.value })} aria-label="שם המדד" /></td>
                    <td>
                      <NumInput label="ערך" value={k.value} onChange={(v) => setKpi(k.id, { value: v ?? 0 })} />
                      {k.history && k.history.length > 0 && (
                        <div className="muted small ltr">קודם: {k.history.slice(-2).map((h) => `${h.value} (${h.period})`).join(' · ')}</div>
                      )}
                    </td>
                    <td><input style={{ width: 80 }} dir="ltr" value={k.unit} onChange={(e) => setKpi(k.id, { unit: e.target.value })} aria-label="יחידה" /></td>
                    <td><input style={{ width: 110 }} dir="ltr" value={k.period} onChange={(e) => setKpi(k.id, { period: e.target.value })} aria-label="תקופה" /></td>
                    <td>
                      <input value={k.note} placeholder="הערה" onChange={(e) => setKpi(k.id, { note: e.target.value })} aria-label="הערה" />
                      {k.source && <div className="muted small" dir="auto">{k.source}</div>}
                    </td>
                    <td><button className="link" onClick={() => onChange({ kpis: kpis.filter((x) => x.id !== k.id) })}>הסרה</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="row" style={{ marginTop: 12 }}>
          <button className="btn ghost" onClick={() => onChange({ kpis: [...kpis, { id: uid(), name: '', unit: '', value: 0, period: '', source: 'הוזן ידנית', note: '' }] })}>
            + מדד
          </button>
        </div>
      </section>
    </>
  );
}
