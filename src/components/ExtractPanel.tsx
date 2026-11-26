'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { DRIVER_META } from '@/lib/defaults';
import type { Extraction } from '@/lib/extract/schema';
import { applyExtraction, defaultSelection } from '@/lib/extraction';
import { fmtCompact, fmtDriver, fmtShares } from '@/lib/format';
import type { ArchiveItem, CompanyData, DriverKey, FindingSelection, InboxItem, SideData, SourceMeta } from '@/lib/types';

const CONFIDENCE = { high: 'ביטחון גבוה', medium: 'ביטחון בינוני', low: 'ביטחון נמוך' } as const;
const TYPE = { numeric: 'תחזית מספרית', soft: 'יעד רך', qualitative: 'איכותית' } as const;
const CATEGORY = { equityMethod: 'חברה כלולה', nonOperating: 'נכס לא תפעולי', liability: 'התחייבות' } as const;
const STATUS = { included: 'בחישוב המדולל', excluded: 'מחוץ לחישוב', outstanding: 'במחזור' } as const;
const SOURCE_TYPE = { transcript: 'תמליל שיחה', presentation: 'מצגת משקיעים', report: 'דוח', release: 'הודעת תוצאות', other: 'מסמך' } as const;

const EMPTY: SideData = { inbox: [], archive: [], uploads: [] };
const page = (p: number | null) => (p != null ? <span className="page ltr">עמ' {p}</span> : null);
const day = (iso: string) => iso.slice(0, 10);

/** תיבת הממצאים, הארכיון וההעלאות מנוהלים בשרת; מושכים אותם בנפרד ומרעננים כל כמה שניות. */
function useSide(id: number) {
  const [side, setSide] = useState<SideData>(EMPTY);
  const refresh = useCallback(async () => {
    try {
      const res = await fetch(`/api/companies/${id}/inbox`, { cache: 'no-store' });
      if (res.ok) setSide(await res.json());
    } catch {
      /* השרת לא זמין כרגע; ננסה שוב בסבב הבא */
    }
  }, [id]);
  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 5000);
    return () => clearInterval(t);
  }, [refresh]);
  return { side, refresh };
}

function SourceLine({ source }: { source: SourceMeta }) {
  return (
    <div className="finding-top">
      <span className="tag">{SOURCE_TYPE[source.type]}</span>
      {source.date && <span className="tag ltr">{source.date}</span>}
      <span className="tag">{source.origin === 'upload' ? 'הועלה ידנית' : 'נמצא ברשת'}</span>
      {source.url && (
        <a href={source.url} target="_blank" rel="noreferrer" className="small">
          למקור ↗
        </a>
      )}
    </div>
  );
}

/** רשימת הממצאים של מקור אחד. עם onToggle היא ניתנת לסימון; בלעדיו היא לקריאה בלבד (ארכיון). */
function Findings({
  ex,
  sel,
  data,
  onChange,
}: {
  ex: Extraction;
  sel: FindingSelection;
  data: CompanyData;
  onChange?: (sel: FindingSelection) => void;
}) {
  const readOnly = !onChange;
  const noStatements = !data.statements;
  const toggle = (group: 'guidance' | 'valueItems' | 'dilutive', i: number) =>
    onChange?.({ ...sel, [group]: sel[group].includes(i) ? sel[group].filter((x) => x !== i) : [...sel[group], i] });
  const box = (checked: boolean, onClick: () => void, disabled = false) =>
    readOnly ? <span className={`mark ${checked ? 'on' : ''}`}>{checked ? '✓' : '–'}</span> : <input type="checkbox" checked={checked} disabled={disabled} onChange={onClick} />;

  return (
    <>
      {ex.segments.length > 0 && (
        <div className="group">
          <label className="check-head">
            {box(sel.segments, () => onChange?.({ ...sel, segments: !sel.segments }), noStatements)}
            <h3>פילוח הכנסות למגזרים</h3>
          </label>
          {!readOnly && noStatements && <p className="muted small">כדי להחיל מגזרים צריך קודם לייבא את הדוח בלשונית "הדוח החזותי".</p>}
          {ex.segments.map((s, i) => (
            <div key={i} className="finding">
              <span dir="auto">{s.name}</span>
              <span className="ltr strong">{fmtCompact(s.revenue)}</span>
              {page(s.page)}
            </div>
          ))}
        </div>
      )}

      {ex.guidance.length > 0 && (
        <div className="group">
          <h3>תחזיות ואמירות הנהלה</h3>
          {ex.guidance.map((g, i) => {
            const meta = g.driver !== 'other' ? DRIVER_META[g.driver as DriverKey] : null;
            return (
              <label key={i} className={`finding block ${g.confidence}`}>
                {box(sel.guidance.includes(i), () => toggle('guidance', i))}
                <div>
                  <div className="finding-top">
                    <strong>{meta ? meta.label : 'אחר (נרשם בהערות)'}</strong>
                    {g.value != null && meta && <span className="ltr strong">{fmtDriver(g.value, meta.format)}</span>}
                    <span className="tag">{TYPE[g.type]}</span>
                    <span className={`tag conf-${g.confidence}`}>{CONFIDENCE[g.confidence]}</span>
                    {g.period && <span className="tag ltr">{g.period}</span>}
                    {page(g.page)}
                  </div>
                  {g.quote && <blockquote dir="auto">{g.quote}</blockquote>}
                  {g.note && <div className="muted small">{g.note}</div>}
                </div>
              </label>
            );
          })}
        </div>
      )}

      {ex.valueItems.length > 0 && (
        <div className="group">
          <h3>פריטים לגשר לבעלי המניות</h3>
          {ex.valueItems.map((v, i) => (
            <label key={i} className="finding block">
              {box(sel.valueItems.includes(i), () => toggle('valueItems', i))}
              <div>
                <div className="finding-top">
                  <strong dir="auto">{v.name}</strong>
                  <span className="ltr strong">{fmtCompact(v.value)}</span>
                  <span className="tag">{CATEGORY[v.category]}</span>
                  {page(v.page)}
                </div>
                {v.note && <div className="muted small">{v.note}</div>}
              </div>
            </label>
          ))}
        </div>
      )}

      {ex.dilutive.length > 0 && (
        <div className="group">
          <h3>מכשירים מדללים</h3>
          {!readOnly && noStatements && <p className="muted small">כדי להחיל מכשירים מדללים צריך קודם לייבא את הדוח.</p>}
          {ex.dilutive.map((d, i) => (
            <label key={i} className="finding block">
              {box(sel.dilutive.includes(i), () => toggle('dilutive', i), noStatements)}
              <div className="finding-top">
                <strong dir="auto">{d.label}</strong>
                <span className="ltr strong amber">{fmtShares(d.shares)}</span>
                <span className="tag">{STATUS[d.status]}</span>
                {page(d.page)}
              </div>
            </label>
          ))}
        </div>
      )}
    </>
  );
}

function PendingItem({
  item,
  data,
  onDecide,
}: {
  item: InboxItem;
  data: CompanyData;
  onDecide: (status: 'applied' | 'dismissed', sel: FindingSelection) => Promise<void>;
}) {
  const [sel, setSel] = useState<FindingSelection>(() => defaultSelection(item.extraction));
  const [busy, setBusy] = useState(false);
  const count = (sel.segments ? 1 : 0) + sel.guidance.length + sel.valueItems.length + sel.dilutive.length;
  const decide = async (status: 'applied' | 'dismissed') => {
    setBusy(true);
    await onDecide(status, sel);
  };
  return (
    <div className="card reveal">
      <div className="card-head">
        <h2 dir="auto">{item.source.title}</h2>
        <SourceLine source={item.source} />
      </div>
      <p>{item.extraction.summary}</p>
      <Findings ex={item.extraction} sel={sel} data={data} onChange={setSel} />
      <div className="apply-bar">
        <span className="muted">{count} ממצאים מסומנים. מה שלא מסומן לא ייכנס למודל.</span>
        <div className="row">
          <button className="btn ghost" disabled={busy} onClick={() => decide('dismissed')}>
            דחה הכול
          </button>
          <button className="btn" disabled={busy || count === 0} onClick={() => decide('applied')}>
            החל והעבר לארכיון
          </button>
        </div>
      </div>
    </div>
  );
}

/** לשונית "מקורות": ממצאים שממתינים לאישור, והעלאה ידנית של מה שלא נמצא ברשת. */
export default function ExtractPanel({ id, data, onApply }: { id: number; data: CompanyData; onApply: (next: CompanyData) => void }) {
  const { side, refresh } = useSide(id);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function upload(file: File) {
    setBusy(true);
    setError('');
    const form = new FormData();
    form.set('file', file);
    try {
      const res = await fetch(`/api/companies/${id}/uploads`, { method: 'POST', body: form });
      if (!res.ok) throw new Error((await res.json()).error || 'ההעלאה נכשלה');
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'ההעלאה נכשלה');
    } finally {
      setBusy(false);
    }
  }

  async function decide(item: InboxItem, status: 'applied' | 'dismissed', sel: FindingSelection) {
    if (status === 'applied') onApply(applyExtraction(data, item.extraction, sel, item.source.title));
    await fetch(`/api/companies/${id}/inbox/${item.id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status, selection: sel }),
    });
    await refresh();
  }

  const pending = side.uploads.filter((u) => u.status === 'pending');

  return (
    <>
      <div className="card">
        <div className="card-head">
          <h2>מקורות</h2>
          <span className="muted small">תמלילי שיחות, מצגות משקיעים והודעות תוצאות</span>
        </div>
        <p>
          כדי להביא את החומר העדכני, כתוב ל‑Claude: <strong className="ltr">עדכן את {data.ticker}</strong>. הוא מחפש את השיחה והמצגת
          האחרונות, קורא אותן, והממצאים מופיעים כאן לאישורך. שום דבר לא נכנס למודל בלי שסימנת אותו.
        </p>
        <div
          className="dropzone"
          onClick={() => input.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (e.dataTransfer.files[0]) upload(e.dataTransfer.files[0]);
          }}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => e.key === 'Enter' && input.current?.click()}
        >
          <input ref={input} type="file" hidden onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
          <strong>{busy ? 'מעלה…' : 'משהו חסר? גרור לכאן קובץ או לחץ לבחירה'}</strong>
          <span className="muted small">הקובץ נשמר בתיקיית הפרויקט וינותח בפעם הבאה שתבקש עדכון</span>
        </div>
        {error && <div className="notice warn" style={{ marginTop: 12 }}>{error}</div>}
        {pending.length > 0 && (
          <div style={{ marginTop: 14 }}>
            <h3>ממתינים לניתוח</h3>
            {pending.map((u) => (
              <div key={u.id} className="finding">
                <span className="ltr">{u.fileName}</span>
                <span className="muted small ltr">{(u.size / 1024 / 1024).toFixed(1)} MB</span>
                <span className="tag">הועלה {day(u.uploadedAt)}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {side.inbox.length === 0 ? (
        <p className="muted" style={{ textAlign: 'center', padding: 24 }}>אין ממצאים שממתינים לאישור.</p>
      ) : (
        side.inbox.map((item) => <PendingItem key={item.id} item={item} data={data} onDecide={(s, sel) => decide(item, s, sel)} />)
      )}
    </>
  );
}

/** לשונית "ארכיון": כל מקור שנותח, מה נמצא בו, ומה מתוכו נכנס למודל. */
export function ArchivePanel({ id, data }: { id: number; data: CompanyData }) {
  const { side } = useSide(id);
  if (side.archive.length === 0) {
    return (
      <div className="card empty-state">
        <h2>הארכיון ריק</h2>
        <p className="muted">מקור עובר לכאן אחרי שניתחת אותו והחלטת מה מתוכו נכנס למודל.</p>
      </div>
    );
  }
  return (
    <>
      {side.archive.map((item: ArchiveItem) => {
        const n = (item.applied.segments ? 1 : 0) + item.applied.guidance.length + item.applied.valueItems.length + item.applied.dilutive.length;
        return (
          <details key={item.id} className="card archive-item">
            <summary>
              <div>
                <strong dir="auto">{item.source.title}</strong>
                <SourceLine source={item.source} />
              </div>
              <span className={`tag ${item.status === 'applied' ? 'conf-high' : 'conf-low'}`}>
                {item.status === 'applied' ? `הוחלו ${n} ממצאים` : 'נדחה'} · {day(item.decidedAt)}
              </span>
            </summary>
            <p style={{ marginTop: 14 }}>{item.extraction.summary}</p>
            <Findings ex={item.extraction} sel={item.applied} data={data} />
          </details>
        );
      })}
    </>
  );
}
