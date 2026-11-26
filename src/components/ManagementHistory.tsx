'use client';

import { fmtCompact, fmtPct, fmtPrice } from '@/lib/format';
import type { ManagementCase } from '@/lib/types';

const day = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;

function outlook(c: ManagementCase): string[] {
  const out: string[] = [];
  const path = c.growthPath ?? [];
  if (path.length) out.push(`צמיחה ${path.map((g) => fmtPct(g, 0)).join(' → ')}${c.revenueGrowth != null ? ` → ${fmtPct(c.revenueGrowth, 0)}` : ''}`);
  else if (c.revenueGrowth != null) out.push(`צמיחה ${fmtPct(c.revenueGrowth)}`);
  if (c.targetMargin != null) out.push(`מרווח ${fmtPct(c.targetMargin)}${c.targetYear ? ` ב‑${c.targetYear}` : ''}`);
  if (c.targetEbitda != null) out.push(`יעד ${fmtCompact(c.targetEbitda)}${c.targetYear ? ` ב‑${c.targetYear}` : ''}`);
  return out.length ? out : ['בלי תחזית מספרית'];
}

/** הזיכרון של תחזיות ההנהלה: כל קריאה נשמרת, כדי לראות לאורך זמן מה ההנהלה אמרה ואיך זה השתנה. */
export default function ManagementHistory({ current, history }: { current: ManagementCase; history: ManagementCase[] }) {
  const all = [...history, current].reverse(); // מהחדשה לישנה
  if (all.length < 2) {
    return <p className="muted small mh-empty">זו הקריאה הראשונה של תחזית ההנהלה. כל ריצה נוספת תישמר כאן לצד הקודמות, כך שאפשר יהיה לעקוב אחרי השינויים.</p>;
  }
  return (
    <details className="mh" open>
      <summary>מעקב אחרי תחזיות ההנהלה לאורך זמן (<span className="ltr">{all.length}</span> קריאות)</summary>
      <ol className="mh-list">
        {all.map((c, i) => (
          <li key={c.updatedAt + i} className={i === 0 ? 'now' : ''}>
            <div className="mh-head">
              <strong className="ltr">{day(c.updatedAt)}</strong>
              {i === 0 && <span className="mh-tag">נוכחית</span>}
              {c.perShare != null && (
                <span className="muted small">
                  שווי לפי ההנהלה <b className="ltr">{c.perShare > 0 ? fmtPrice(c.perShare) : 'אין ערך'}</b>
                  {c.price ? <> · מחיר באותו יום <span className="ltr">{fmtPrice(c.price)}</span></> : null}
                </span>
              )}
            </div>
            <div className="mh-chips">{outlook(c).map((o) => <span key={o} className="mh-chip ltr-mixed" dir="auto">{o}</span>)}</div>
            {c.summary && <p dir="auto">{c.summary}</p>}
            {c.sources.length > 0 && (
              <div className="muted small">
                מקורות:{' '}
                {c.sources.map((s, j) => (
                  <span key={s.url || s.title}>
                    {j > 0 && ' · '}
                    {s.url ? <a href={s.url} target="_blank" rel="noreferrer" dir="auto">{s.title}</a> : <span dir="auto">{s.title}</span>}
                  </span>
                ))}
              </div>
            )}
          </li>
        ))}
      </ol>
    </details>
  );
}
