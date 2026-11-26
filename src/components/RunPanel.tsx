'use client';

import { useState } from 'react';
import type { AgentRequest, RunKind, RunMode } from '@/lib/types';


const STATUS: Record<AgentRequest['status'], string> = {
  queued: 'ממתין לתורו',
  running: 'רץ עכשיו',
  done: 'הושלם',
  pending: 'לא הושלמה',
};
const time = (iso?: string) => (iso ? `${iso.slice(8, 10)}.${iso.slice(5, 7)} ${new Date(iso).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })}` : '');

/** ריצה לחברה: כפתור אחד שמושך נתונים וקורא את שיחת המשקיעים, ותיבה לבקשה חופשית ("תוסיף את מצגת המשקיעים"). */
export default function RunPanel({ id, requests, onRun, onChanged, stale }: { id?: number; requests: AgentRequest[]; onRun: (text?: string, mode?: RunMode, kind?: RunKind) => Promise<boolean>; onChanged?: (requests: AgentRequest[]) => void; stale?: boolean }) {
  const [edit, setEdit] = useState<{ id: string; text: string } | null>(null);
  const remove = async (r: AgentRequest) => {
    if (id == null) return;
    if (r.status === 'running' && !window.confirm('לעצור את הריצה? מה שנעשה בה עד עכשיו יאבד.')) return;
    const res = await fetch(`/api/companies/${id}/run?requestId=${r.id}`, { method: 'DELETE' });
    if (res.ok && r.status !== 'running') onChanged?.(requests.filter((x) => x.id !== r.id));
    else if (!res.ok) setError('הפעולה לא בוצעה. ייתכן שהריצה כבר הסתיימה.');
  };
  const patch = async (r: AgentRequest, body: { text?: string; top?: boolean; retry?: boolean }) => {
    if (id == null) return;
    const res = await fetch(`/api/companies/${id}/run`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ requestId: r.id, ...body }) });
    if (!res.ok) { setError('הפעולה לא בוצעה. ייתכן שהריצה כבר התחילה.'); return; }
    if (body.text) onChanged?.(requests.map((x) => (x.id === r.id ? { ...x, text: body.text! } : x)));
    if (body.retry) onChanged?.(requests.map((x) => (x.id === r.id ? { ...x, status: 'queued' as const, result: undefined } : x)));
    setEdit(null);
  };
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const active = requests.some((r) => r.status === 'queued' || r.status === 'running');
  const shown = [...requests].reverse().slice(0, 6);
  const latest = shown[0];

  const send = async (t?: string, kind?: RunKind) => {
    setSending(true);
    setError('');
    const ok = await onRun(t, undefined, kind);
    if (ok) setText('');
    else setError('הבקשה לא נשלחה. נסה שוב.');
    setSending(false);
  };

  return (
    <section className="run">
      <form
        className="run-bar"
        onSubmit={(e) => {
          e.preventDefault();
          void send(text.trim() || undefined, 'valuation');
        }}
      >
        <button type="button" className="btn" disabled={sending || active} onClick={() => void send(text.trim() || undefined, 'valuation')} title="Opus קורא את הדוחות והחוזים ומעריך שווי בשיטה שהוא בוחר">
          {active ? 'ריצה בתהליך…' : 'הערכת שווי של Opus'}
        </button>
        <button type="button" className="btn ghost" disabled={sending || active} onClick={() => void send()}>ריצה מלאה</button>
        <input
          type="text" value={text} onChange={(e) => setText(e.target.value)} maxLength={6000} dir="auto"
          placeholder="מה להגיד ל‑Opus: תעשה לפי cap rate של 7%, חתמו דיל חדש עם Microsoft על 200 MW…"
          aria-label="בקשה חופשית לריצה"
        />
        
      </form>
      <p className="muted small run-hint">
        "הערכת שווי של Opus": Opus קורא דוחות, חוזים ומצגות, בוחר שיטה, ומחזיר שווי למניה עם ההנחות שלו. מה שכתוב בתיבה עובר אליו כהנחיה, וההערכה הקודמת שלו היא נקודת המוצא. אורך כעשר דקות. "ריצה מלאה" קוראת את שיחת המשקיעים ומעדכנת את תחזית ההנהלה. מחירים ודוחות מתעדכנים לבד כל יום, בלי ריצה.
      </p>
      {stale && !active && <p className="run-stale small">יצא דוח חדש מאז הקריאה האחרונה של שיחת המשקיעים. כדי לעדכן את תחזית ההנהלה, הפעל ריצה מלאה.</p>}
      {error && <p className="neg small">{error}</p>}
      {latest && (
        <details className="run-history" open={active}>
          <summary>
            <span className={`run-status ${latest.status}`}>{STATUS[latest.status]}{latest.status === 'running' && latest.stage ? `: ${latest.stage}` : ''}</span>
            <span className="muted small">הריצה האחרונה · <span className="ltr">{time(latest.finishedAt ?? latest.startedAt ?? latest.createdAt)}</span> · הצג את הדוח ואת הריצות הקודמות</span>
          </summary>
        <ul className="run-list">
          {shown.map((r) => (
            <li key={r.id} className={`run-item ${r.status}`}>
              <div className="run-item-head">
                <span className={`run-status ${r.status}`}>{STATUS[r.status]}{r.status === 'running' && r.stage ? `: ${r.stage}` : ''}</span>
                <span className="muted small ltr">{time(r.finishedAt ?? r.startedAt ?? r.createdAt)}</span>
              </div>
              {edit?.id === r.id ? (
                <form className="rb-edit" onSubmit={(e) => { e.preventDefault(); void patch(r, { text: edit.text }); }}>
                  <textarea value={edit.text} dir="auto" rows={3} maxLength={6000} onChange={(e) => setEdit({ id: r.id, text: e.target.value })} aria-label="ההנחיה לריצה" />
                  <button type="submit" className="btn small" disabled={!edit.text.trim()}>שמור</button>
                  <button type="button" className="btn ghost small" onClick={() => setEdit(null)}>בטל</button>
                </form>
              ) : <p className="run-text" dir="auto">{r.text}</p>}
              {id != null && r.status !== 'done' && edit?.id !== r.id && (
                <span className="rb-actions">
                  {r.status === 'queued' && <button type="button" className="link small" onClick={() => void patch(r, { top: true })}>הקדם לראש התור</button>}
                  {r.status === 'queued' && <button type="button" className="link small" onClick={() => setEdit({ id: r.id, text: r.text })}>ערוך</button>}
                  {r.status === 'pending' && <button type="button" className="link small" onClick={() => void patch(r, { retry: true })}>הרץ שוב</button>}
                  <button type="button" className="link small neg" onClick={() => void remove(r)}>{r.status === 'running' ? 'עצור' : 'מחק'}</button>
                  <a className="link small" href="/runs">לוח הריצות</a>
                </span>
              )}
              {r.result && (
                r.status === 'done' ? (
                  <details open={r === latest}>
                    <summary>מה נמצא</summary>
                    <p className="run-result" dir="auto">{r.result}</p>
                  </details>
                ) : (
                  <p className="run-result warn" dir="auto">{r.result}</p>
                )
              )}
            </li>
          ))}
        </ul>
        </details>
      )}
    </section>
  );
}
