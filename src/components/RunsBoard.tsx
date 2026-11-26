'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { fmtPrice } from '@/lib/format';

interface Run {
  companyId: number; ticker: string; name: string; price: number | null;
  id: string; kind: 'outlook' | 'deals' | 'valuation'; status: 'queued' | 'running' | 'done' | 'pending';
  text: string; stage: string | null; priority: number;
  createdAt: string; startedAt: string | null; finishedAt: string | null; result: string; perShare: number | null;
}
interface Board { now: string; running: Run[]; queued: Run[]; recent: Run[]; avgMs: number }

const KIND: Record<Run['kind'], string> = { valuation: 'הערכת שווי', outlook: 'ריצה מלאה', deals: 'מיפוי חוזים' };
const clock = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' }) : '—');
const mins = (ms: number) => { const m = Math.max(0, Math.round(ms / 60000)); return m < 60 ? `${m} דק׳` : `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')} שע׳`; };
const mmss = (ms: number) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const isDefault = (t: string) => /^(הערך את שווי החברה בשיטה|קרא את שיחת המשקיעים האחרונה|מפה את כל החוזים)/.test(t);

/** לוח הריצות: מה Opus עושה עכשיו, מה מחכה בתור ובאיזה סדר, ומה הסתיים. מכאן אפשר למחוק, לערוך ולהקדים ריצה שממתינה. */
export default function RunsBoard() {
  const [b, setB] = useState<Board | null>(null);
  const [tick, setTick] = useState(Date.now());
  const [edit, setEdit] = useState<{ id: string; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/runs', { cache: 'no-store' });
      if (r.ok) { setB((await r.json()) as Board); setErr(''); } else setErr('הלוח לא נטען. מנסה שוב.');
    } catch { setErr('האתר לא עונה. ייתכן שהשרת נעצר.'); }
  }, []);
  useEffect(() => { void load(); const a = setInterval(() => void load(), 10000), c = setInterval(() => setTick(Date.now()), 1000); return () => { clearInterval(a); clearInterval(c); }; }, [load]);

  const act = async (r: Run, method: 'DELETE' | 'PATCH', body?: object) => {
    setBusy(r.id);
    try {
      const res = await fetch(`/api/companies/${r.companyId}/run${method === 'DELETE' ? `?requestId=${r.id}` : ''}`, { method, headers: { 'Content-Type': 'application/json' }, body: method === 'PATCH' ? JSON.stringify({ requestId: r.id, ...body }) : undefined });
      if (!res.ok) setErr('הפעולה לא בוצעה. ייתכן שהריצה כבר התחילה או הסתיימה.');
    } catch { setErr('הפעולה לא בוצעה.'); }
    await load();
    setBusy(null);
  };
  const clearQueue = async () => {
    if (!b || !window.confirm(`למחוק את כל ${b.queued.length} הריצות שממתינות? הריצה שרצה עכשיו תמשיך.`)) return;
    for (const r of b.queued) await fetch(`/api/companies/${r.companyId}/run?requestId=${r.id}`, { method: 'DELETE' });
    await load();
  };

  if (!b) return <section className="rb"><p className="muted">{err || 'טוען…'}</p></section>;
  const failed = b.recent.filter((r) => r.status === 'pending');
  const done = b.recent.filter((r) => r.status === 'done');
  const cur = b.running[0];
  const elapsed = cur?.startedAt ? tick - Date.parse(cur.startedAt) : 0;
  const left = Math.max(0, b.avgMs - elapsed) * (cur ? 1 : 0) + b.queued.length * b.avgMs;
  const total = done.length + failed.length + b.running.length + b.queued.length;

  return (
    <section className="rb">
      <header className="rb-head">
        <div>
          <h1>לוח הריצות</h1>
          <p className="muted small">Opus מטפל בריצה אחת בכל רגע. ריצה מתחילה רק כשמבקשים אותה, אף פעם לא לבד. הלוח רק מציג, ומתעדכן כל עשר שניות.</p>
        </div>
        {err && <p className="neg small">{err}</p>}
      </header>

      <div className="rb-stats">
        <div className={`rb-stat ${cur ? 'live' : ''}`}><span>רץ עכשיו</span><b>{cur ? cur.ticker : 'כלום'}</b></div>
        <div className="rb-stat"><span>ממתינות בתור</span><b className="ltr">{b.queued.length}</b></div>
        <div className="rb-stat"><span>הושלמו (36 שעות)</span><b className="ltr">{done.length}</b></div>
        <div className={`rb-stat ${failed.length ? 'bad' : ''}`}><span>נכשלו</span><b className="ltr">{failed.length}</b></div>
        <div className="rb-stat"><span>זמן ממוצע לריצה</span><b>{mins(b.avgMs)}</b></div>
        <div className="rb-stat"><span>צפי לסיום התור</span><b>{b.queued.length || cur ? `${mins(left)} · ${clock(new Date(tick + left).toISOString())}` : '—'}</b></div>
      </div>
      {total > 0 && (
        <div className="rb-progress" dir="ltr" title={`${done.length} הושלמו, ${failed.length} נכשלו, ${b.running.length} רצה, ${b.queued.length} ממתינות`}>
          <i className="done" style={{ flex: done.length }} /><i className="bad" style={{ flex: failed.length }} /><i className="live" style={{ flex: b.running.length }} /><i className="wait" style={{ flex: b.queued.length }} />
        </div>
      )}

      <h2>רץ עכשיו</h2>
      {cur ? (
        <div className="rb-now">
          <span className="rb-pulse" aria-hidden />
          <div className="rb-now-main">
            <Link href={`/company/${cur.companyId}`} className="rb-ticker">{cur.ticker}</Link>
            <span className="muted">{cur.name}</span>
            <span className="rb-chip">{KIND[cur.kind]}</span>
            <p dir="auto">{cur.stage ?? 'מתחיל'}{!isDefault(cur.text) && <span className="muted"> · ההנחיה שלך: {cur.text}</span>}</p>
          </div>
          <div className="rb-now-time"><b className="ltr">{mmss(elapsed)}</b><span className="muted small">התחילה ב‑<span className="ltr">{clock(cur.startedAt)}</span></span></div>
          <div className="rb-bar" dir="ltr"><i style={{ width: `${Math.min(97, (elapsed / b.avgMs) * 100)}%` }} /></div>
          <button type="button" className="btn ghost small" disabled={busy === cur.id} onClick={() => { if (window.confirm(`לעצור את הריצה של ${cur.ticker}? מה שנעשה בה עד עכשיו יאבד.`)) void act(cur, 'DELETE'); }}>עצור</button>
        </div>
      ) : <p className="muted">אין ריצה פעילה כרגע.</p>}

      <div className="rb-h2"><h2>בתור <span className="muted ltr">({b.queued.length})</span></h2>{b.queued.length > 1 && <button type="button" className="link small" onClick={() => void clearQueue()}>מחק את כל התור</button>}</div>
      {b.queued.length === 0 ? <p className="muted">התור ריק.</p> : (
        <ol className="rb-list">
          {b.queued.map((r, i) => {
            const start = tick + Math.max(0, b.avgMs - elapsed) * (cur ? 1 : 0) + i * b.avgMs;
            const editing = edit?.id === r.id;
            return (
              <li key={r.id} className="rb-row">
                <span className="rb-pos ltr">{i + 1}</span>
                <div className="rb-row-main">
                  <Link href={`/company/${r.companyId}`} className="rb-ticker">{r.ticker}</Link>
                  <span className="muted small">{r.name}</span>
                  <span className="rb-chip">{KIND[r.kind]}</span>
                  {r.priority > 0 && <span className="rb-chip hot">הוקדמה</span>}
                  {editing ? (
                    <form className="rb-edit" onSubmit={(e) => { e.preventDefault(); void act(r, 'PATCH', { text: edit.text }).then(() => setEdit(null)); }}>
                      <textarea value={edit.text} dir="auto" rows={3} maxLength={6000} onChange={(e) => setEdit({ id: r.id, text: e.target.value })} aria-label="ההנחיה לריצה" />
                      <button type="submit" className="btn small" disabled={!edit.text.trim()}>שמור</button>
                      <button type="button" className="btn ghost small" onClick={() => setEdit(null)}>בטל</button>
                    </form>
                  ) : <p className={isDefault(r.text) ? 'muted small' : 'small'} dir="auto">{isDefault(r.text) ? 'בלי הנחיה מיוחדת' : r.text}</p>}
                </div>
                <span className="muted small rb-eta">צפי להתחלה <span className="ltr">{clock(new Date(start).toISOString())}</span></span>
                {!editing && (
                  <span className="rb-actions">
                    {i > 0 && <button type="button" className="link small" disabled={busy === r.id} onClick={() => void act(r, 'PATCH', { top: true })}>הקדם לראש</button>}
                    <button type="button" className="link small" onClick={() => setEdit({ id: r.id, text: isDefault(r.text) ? '' : r.text })}>ערוך</button>
                    <button type="button" className="link small neg" disabled={busy === r.id} onClick={() => void act(r, 'DELETE')}>מחק</button>
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      )}

      {failed.length > 0 && (
        <>
          <h2>נכשלו <span className="muted ltr">({failed.length})</span></h2>
          <ul className="rb-list">
            {failed.map((r) => (
              <li key={r.id} className="rb-row bad">
                <div className="rb-row-main">
                  <Link href={`/company/${r.companyId}`} className="rb-ticker">{r.ticker}</Link>
                  <span className="rb-chip">{KIND[r.kind]}</span>
                  <span className="muted small ltr">{clock(r.startedAt ?? r.createdAt)}</span>
                  <p className="small" dir="auto">{r.result || 'לא הושלמה.'}</p>
                </div>
                <span className="rb-actions">
                  <button type="button" className="link small" disabled={busy === r.id} onClick={() => void act(r, 'PATCH', { retry: true })}>הרץ שוב</button>
                  <button type="button" className="link small neg" disabled={busy === r.id} onClick={() => void act(r, 'DELETE')}>מחק</button>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}

      <h2>הסתיימו <span className="muted ltr">({done.length})</span></h2>
      {done.length === 0 ? <p className="muted">עוד אין ריצות שהסתיימו.</p> : (
        <div className="rb-done">
          {done.map((r) => {
            const up = r.perShare != null && r.price ? r.perShare / r.price - 1 : null;
            return (
              <Link key={r.id} href={`/company/${r.companyId}`} className="rb-card" title={r.result}>
                <span className="rb-ticker">{r.ticker}</span>
                <span className="muted small ltr">{clock(r.finishedAt)}{r.startedAt && r.finishedAt ? ` · ${mins(Date.parse(r.finishedAt) - Date.parse(r.startedAt))}` : ''}</span>
                {r.perShare != null ? (
                  <b className="ltr">{fmtPrice(r.perShare)}{up != null && <small className={up >= 0 ? 'pos' : 'neg'}> {up >= 0 ? '+' : ''}{Math.round(up * 100)}%</small>}</b>
                ) : <span className="muted small">{KIND[r.kind]}</span>}
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}
