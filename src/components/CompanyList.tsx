'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { fmtPct, fmtPrice } from '@/lib/format';

export interface ListRow {
  id: number;
  ticker: string;
  name: string;
  sector: string; // הסקטור המוצג: מה שהמשתמש קבע, אחרת הענף לפי ה‑SEC
  held: boolean;
  price: number | null;
  impliedGrowth: number | null;
  marketMultiple: number | null;
  financials: number | null;
  management: number | null;
  managementRead: boolean;
  mine: number | null;
  mineSet: boolean;
  hasData: boolean;
}

type Filter = 'all' | 'held' | 'watch';
const NO_SECTOR = 'ללא סקטור';

function Value({ v, price }: { v: number | null; price: number | null }) {
  if (v == null) return <span className="muted">—</span>;
  if (v <= 0) return <span className="neg cl-none">אין ערך</span>;
  const gap = price && price > 0 ? v / price - 1 : null;
  return (
    <>
      <b className="ltr">{fmtPrice(v)}</b>
      {gap != null && <span className={`ltr cl-gap ${gap >= 0 ? 'pos' : 'neg'}`}>{gap >= 0 ? '+' : ''}{fmtPct(gap, 0)}</span>}
    </>
  );
}

/** החברות שלי: מחולקות לסקטורים, עם סימון החזקה, שלוש ההערכות בכל שורה, ומחיקה. */
export default function CompanyList({ rows }: { rows: ListRow[] }) {
  const router = useRouter();
  const [filter, setFilter] = useState<Filter>('all');
  const [editing, setEditing] = useState<number | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const refreshAll = async () => {
    setRefreshing(true);
    setError(null);
    try {
      const res = await fetch('/api/refresh-all', { method: 'POST' });
      if (!res.ok) throw new Error();
      router.refresh();
    } catch {
      setError('הרענון נכשל. בדוק את החיבור לרשת.');
    } finally {
      setRefreshing(false);
    }
  };

  const call = async (id: number, init: RequestInit) => {
    setBusy(id);
    setError(null);
    try {
      const res = await fetch(`/api/companies/${id}`, init);
      if (!res.ok) throw new Error();
      router.refresh();
    } catch {
      setError('הפעולה נכשלה. נסה שוב.');
    } finally {
      setBusy(null);
    }
  };
  const patch = (id: number, body: object) =>
    call(id, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  // אישור המחיקה מוצג בתוך השורה עצמה. חלון האישור של הדפדפן נחסם בחלונית של האפליקציה, ולכן המחיקה לא עבדה
  const [confirming, setConfirming] = useState<number | null>(null);
  const remove = (r: ListRow) => setConfirming(r.id);

  const heldCount = rows.filter((r) => r.held).length;
  const shown = rows.filter((r) => (filter === 'all' ? true : filter === 'held' ? r.held : !r.held));
  const sectors = [...new Set(rows.map((r) => r.sector))].filter((s) => s !== NO_SECTOR).sort((a, b) => a.localeCompare(b, 'he'));
  const groups = [...new Set(shown.map((r) => r.sector))].sort((a, b) => (a === NO_SECTOR ? 1 : b === NO_SECTOR ? -1 : a.localeCompare(b, 'he')));
  const filters: [Filter, string][] = [['all', `הכול ${rows.length}`], ['held', `מחזיק ${heldCount}`], ['watch', `במעקב ${rows.length - heldCount}`]];

  return (
    <div className="cl">
      <div className="cl-bar">
        <div className="segmented" role="tablist" aria-label="סינון">
          {filters.map(([k, label]) => (
            <button key={k} type="button" role="tab" aria-selected={filter === k} className={filter === k ? 'active' : ''} onClick={() => setFilter(k)}>{label}</button>
          ))}
        </div>
        <button type="button" className="btn ghost" onClick={refreshAll} disabled={refreshing} title="מושך מחיר ודוחות לכל החברות. בלי מודל שפה.">
          {refreshing ? 'מושך נתונים…' : 'משיכת נתונים לכל החברות'}
        </button>
        {error && <span className="neg small">{error}</span>}
      </div>

      <div className="cl-head" aria-hidden>
        <span />
        <span>חברה</span>
        <span>מחיר</span>
        <span><i>1</i>השוק מתמחר</span>
        <span><i>2</i>לפי הדוחות</span>
        <span><i>3</i>לפי ההנהלה</span>
        <span><i>4</i>ההנחות שלי</span>
        <span />
      </div>

      {shown.length === 0 && <p className="muted cl-empty">אין חברות בסינון הזה.</p>}

      {groups.map((g) => {
        const list = shown.filter((r) => r.sector === g);
        return (
          <section key={g} className="cl-group">
            <h3><span dir="auto">{g}</span><span className="muted ltr">{list.length}</span></h3>
            {list.map((r) => (
              <div key={r.id} className={`cl-row ${busy === r.id ? 'busy' : ''}`}>
                <button
                  type="button" className={`cl-held ${r.held ? 'on' : ''}`} aria-pressed={r.held}
                  title={r.held ? 'מחזיק. לחיצה מסירה את הסימון' : 'סמן שאני מחזיק'}
                  onClick={() => patch(r.id, { held: !r.held })}
                >
                  <i aria-hidden />
                  <span>{r.held ? 'מחזיק' : 'לא מחזיק'}</span>
                </button>

                <div className="cl-name">
                  <Link href={`/company/${r.id}`}><strong className="ltr">{r.ticker}</strong></Link>
                  <span dir="auto">{r.name}</span>
                  {editing === r.id ? (
                    <form
                      className="cl-sector-form"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const v = String(new FormData(e.currentTarget).get('sector') ?? '');
                        setEditing(null);
                        void patch(r.id, { sector: v });
                      }}
                    >
                      <input name="sector" list="cl-sectors" defaultValue={r.sector === NO_SECTOR ? '' : r.sector} placeholder="שם הסקטור" autoFocus maxLength={40} dir="auto" />
                      <button type="submit" className="btn small">שמור</button>
                      <button type="button" className="link small" onClick={() => setEditing(null)}>ביטול</button>
                    </form>
                  ) : (
                    <button type="button" className="link small cl-sector" onClick={() => setEditing(r.id)}>שינוי סקטור</button>
                  )}
                </div>

                <div className="cl-cell" data-label="מחיר"><b className="ltr">{fmtPrice(r.price)}</b></div>

                <div className="cl-cell" data-label="השוק מתמחר">
                  {!r.hasData ? <span className="muted">אין דוחות</span> : r.impliedGrowth == null ? (
                    <span className="muted small">לא רווחית, המחיר נשען על העתיד</span>
                  ) : (
                    <>
                      <b className="ltr">{fmtPct(r.impliedGrowth)}</b>
                      <span className="muted small">צמיחה{r.marketMultiple != null && <> · מכפיל <span className="ltr">{r.marketMultiple.toFixed(1)}x</span></>}</span>
                    </>
                  )}
                </div>

                <div className="cl-cell" data-label="לפי הדוחות"><Value v={r.financials} price={r.price} /></div>

                <div className="cl-cell" data-label="לפי ההנהלה">
                  {r.managementRead ? <Value v={r.management} price={r.price} /> : <span className="muted small">השיחה עוד לא נקראה</span>}
                </div>

                <div className="cl-cell" data-label="ההנחות שלי">
                  {r.mineSet ? <Value v={r.mine} price={r.price} /> : <span className="muted small">לא נקבעו</span>}
                </div>

                {confirming === r.id && (
                  <div className="cl-confirm" role="alertdialog" aria-label={`אישור מחיקת ${r.ticker}`}>
                    <span>למחוק את <span className="ltr">{r.ticker}</span>? כל הנתונים וההיסטוריה שלה יימחקו, ואי אפשר לשחזר.</span>
                    <button type="button" className="btn danger small" onClick={() => { setConfirming(null); void call(r.id, { method: 'DELETE' }); }}>מחק לצמיתות</button>
                    <button type="button" className="btn ghost small" onClick={() => setConfirming(null)}>ביטול</button>
                  </div>
                )}
                <button type="button" className="cl-del" title={`מחיקת ${r.ticker}`} aria-label={`מחיקת ${r.ticker}`} onClick={() => remove(r)}>
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />
                  </svg>
                </button>
              </div>
            ))}
          </section>
        );
      })}

      <datalist id="cl-sectors">{sectors.map((s) => <option key={s} value={s} />)}</datalist>
    </div>
  );
}
