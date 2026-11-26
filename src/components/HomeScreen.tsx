'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { fmtPct, fmtPrice } from '@/lib/format';
import type { ListRow } from './CompanyList';

export interface HomeRow extends ListRow { running: boolean }

/** צבעי המערכת של iOS, כזוגות לגרדיאנט עדין מלמעלה למטה. */
const PALETTE: [string, string][] = [
  ['#5ac8fa', '#007aff'], ['#7d7aff', '#5856d6'], ['#da8fff', '#af52de'], ['#ff6482', '#ff2d55'], ['#ff6961', '#ff3b30'],
  ['#ffb340', '#ff9500'], ['#6ee27f', '#34c759'], ['#66d4cf', '#30b0c7'], ['#70d7ff', '#32ade6'], ['#aeaeb2', '#636366'],
  ['#ffd426', '#ffb800'], ['#63e6e2', '#00c7be'],
];
/** צבע קבוע לכל חברה, נגזר מהטיקר, כדי שהאייקון שלה ייראה אותו דבר בכל פעם. */
function colors(ticker: string): [string, string] {
  let h = 0;
  for (const ch of ticker) h = (h * 31 + ch.charCodeAt(0)) % 9973;
  return PALETTE[h % PALETTE.length];
}

/** ההערכה שמוצגת על האייקון: של המשתמש אם קבע, אחרת של ההנהלה, אחרת לפי הדוחות. */
function headline(r: HomeRow): { value: number | null; label: string } {
  if (r.mineSet && r.mine != null) return { value: r.mine, label: 'ההנחות שלי' };
  if (r.managementRead && r.management != null) return { value: r.management, label: 'לפי ההנהלה' };
  return { value: r.financials, label: 'לפי הדוחות' };
}
const gapOf = (r: HomeRow): number | null => {
  const v = headline(r).value;
  return v != null && r.price ? (v <= 0 ? -1 : v / r.price - 1) : null;
};

function Icon({ r, size = 'lg' }: { r: HomeRow; size?: 'lg' | 'sm' }) {
  const [top, bottom] = colors(r.ticker);
  return (
    <span className={`app-icon ${size} ${r.running ? 'running' : ''}`} style={{ background: `linear-gradient(180deg, ${top}, ${bottom})` }} aria-hidden>
      <span className="ltr" style={{ fontSize: size === 'sm' ? undefined : r.ticker.length > 4 ? 13 : r.ticker.length > 3 ? 15 : 18 }}>{size === 'sm' ? r.ticker.slice(0, 2) : r.ticker}</span>
    </span>
  );
}

function AppTile({ r, editing, onEdit }: { r: HomeRow; editing: boolean; onEdit: (r: HomeRow) => void }) {
  const gap = gapOf(r);
  const body = (
    <>
      <span className="app-icon-wrap">
        <Icon r={r} />
        {gap != null && !editing && <span className={`app-badge ltr ${gap >= 0 ? 'pos' : 'neg'}`}>{gap >= 0 ? '+' : ''}{fmtPct(gap, 0)}</span>}
        {r.held && <span className="app-held" title="מחזיק" />}
        {editing && <span className="app-x" aria-hidden>×</span>}
      </span>
      <span className="app-name" dir="auto">{r.name || r.ticker}</span>
    </>
  );
  return editing ? (
    <button type="button" className="app wiggle" onClick={() => onEdit(r)} aria-label={`עריכת ${r.ticker}`}>{body}</button>
  ) : (
    <Link href={`/company/${r.id}`} className="app" title={`${r.ticker} · ${headline(r).label}: ${headline(r).value != null && (headline(r).value as number) > 0 ? fmtPrice(headline(r).value) : 'אין ערך'} מול מחיר ${fmtPrice(r.price)}`}>{body}</Link>
  );
}

/** מסך הבית: החברות מסודרות ב"בתים" (תיקיות) כמו באייפון, וכל חברה היא אייקון שנכנסים דרכו. */
export default function HomeScreen({ rows }: { rows: HomeRow[] }) {
  const router = useRouter();
  const [open, setOpen] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [sheet, setSheet] = useState<HomeRow | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const sectors = [...new Set(rows.map((r) => r.sector))].sort((a, b) => a.localeCompare(b, 'he'));
  const held = rows.filter((r) => r.held);

  // Escape סוגר את החלון העליון
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (sheet) { setSheet(null); setConfirmDelete(false); } else if (open) setOpen(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sheet, open]);

  const call = async (id: number, init: RequestInit): Promise<boolean> => {
    setBusy(true);
    setError('');
    try {
      const res = await fetch(`/api/companies/${id}`, init);
      if (!res.ok) throw new Error();
      router.refresh();
      return true;
    } catch {
      setError('הפעולה נכשלה. נסה שוב.');
      return false;
    } finally {
      setBusy(false);
    }
  };
  const patch = (id: number, body: object) => call(id, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const closeSheet = () => { setSheet(null); setConfirmDelete(false); setError(''); };

  const inFolder = open ? rows.filter((r) => r.sector === open) : [];

  return (
    <div className="home">
      <div className="home-bar">
        <span className="muted small">{rows.length} חברות ב‑{sectors.length} בתים</span>
        <button type="button" className={`btn ${editing ? '' : 'ghost'}`} onClick={() => setEditing((e) => !e)}>{editing ? 'סיום' : 'עריכה'}</button>
      </div>
      {editing && <p className="muted small home-hint">לחץ על חברה כדי להעביר אותה לבית אחר, לסמן שאתה מחזיק בה, או למחוק אותה.</p>}

      {held.length > 0 && (
        <section className="dock" aria-label="החברות שאני מחזיק">
          <span className="dock-title">מחזיק</span>
          <div className="dock-apps">{held.map((r) => <AppTile key={r.id} r={r} editing={editing} onEdit={setSheet} />)}</div>
        </section>
      )}

      <div className="folders">
        {sectors.map((s) => {
          const list = rows.filter((r) => r.sector === s);
          return (
            <button key={s} type="button" className="folder" onClick={() => setOpen(s)} aria-label={`${s}, ${list.length} חברות`}>
              <span className="folder-box">
                {list.slice(0, 9).map((r) => <Icon key={r.id} r={r} size="sm" />)}
              </span>
              <span className="folder-name" dir="auto">{s}</span>
              <span className="muted small ltr">{list.length}</span>
            </button>
          );
        })}
      </div>

      {open && (
        <div className="overlay" onClick={() => setOpen(null)} role="presentation">
          <div className="folder-open" role="dialog" aria-modal="true" aria-label={open} onClick={(e) => e.stopPropagation()}>
            <div className="folder-open-head">
              <h2 dir="auto">{open}</h2>
              <div className="row">
                <button type="button" className={`btn small ${editing ? '' : 'ghost'}`} onClick={() => setEditing((e) => !e)}>{editing ? 'סיום' : 'עריכה'}</button>
                <button type="button" className="btn small ghost" onClick={() => setOpen(null)}>סגור</button>
              </div>
            </div>
            {inFolder.length === 0 ? <p className="muted">הבית הזה ריק.</p> : (
              <div className="apps">{inFolder.map((r) => <AppTile key={r.id} r={r} editing={editing} onEdit={setSheet} />)}</div>
            )}
          </div>
        </div>
      )}

      {sheet && (
        <div className="overlay top" onClick={closeSheet} role="presentation">
          <div className="sheet" role="dialog" aria-modal="true" aria-label={`עריכת ${sheet.ticker}`} onClick={(e) => e.stopPropagation()}>
            <div className="sheet-head">
              <Icon r={sheet} />
              <div>
                <strong className="ltr">{sheet.ticker}</strong>
                <span className="muted small" dir="auto">{sheet.name}</span>
              </div>
            </div>

            {confirmDelete ? (
              <div className="sheet-danger">
                <p>למחוק את <span className="ltr">{sheet.ticker}</span>? כל הנתונים, הריצות, המקורות וההיסטוריה של החברה יימחקו, ואי אפשר לשחזר אותם.</p>
                <div className="row">
                  <button type="button" className="btn danger" disabled={busy} onClick={async () => { if (await call(sheet.id, { method: 'DELETE' })) closeSheet(); }}>{busy ? 'מוחק…' : 'מחק לצמיתות'}</button>
                  <button type="button" className="btn ghost" disabled={busy} onClick={() => setConfirmDelete(false)}>ביטול</button>
                </div>
              </div>
            ) : (
              <>
                <div className="sheet-block">
                  <span className="sheet-label">העברה לבית</span>
                  <div className="chips">
                    {sectors.map((s) => (
                      <button key={s} type="button" className={`chip ${s === sheet.sector ? 'on' : ''}`} disabled={busy || s === sheet.sector} dir="auto"
                        onClick={async () => { if (await patch(sheet.id, { sector: s })) closeSheet(); }}>{s}</button>
                    ))}
                  </div>
                  <form className="sheet-new" onSubmit={async (e) => {
                    e.preventDefault();
                    const v = String(new FormData(e.currentTarget).get('sector') ?? '').trim();
                    if (v && (await patch(sheet.id, { sector: v }))) closeSheet();
                  }}>
                    <input name="sector" placeholder="או בית חדש: הקלד שם" maxLength={40} dir="auto" />
                    <button type="submit" className="btn small ghost" disabled={busy}>צור והעבר</button>
                  </form>
                </div>
                <div className="sheet-actions">
                  <button type="button" className="btn ghost" disabled={busy} onClick={async () => { if (await patch(sheet.id, { held: !sheet.held })) closeSheet(); }}>
                    {sheet.held ? 'הסר סימון "מחזיק"' : 'סמן שאני מחזיק'}
                  </button>
                  <Link href={`/company/${sheet.id}`} className="btn ghost">פתח את החברה</Link>
                  <button type="button" className="btn ghost danger-text" disabled={busy} onClick={() => setConfirmDelete(true)}>מחיקה…</button>
                </div>
              </>
            )}
            {error && <p className="neg small">{error}</p>}
            <button type="button" className="link small sheet-close" onClick={closeSheet}>סגור</button>
          </div>
        </div>
      )}
    </div>
  );
}
