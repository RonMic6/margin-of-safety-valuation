'use client';

import type { CompanyData } from '@/lib/types';

const day = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}`;

/** מציג אם הנתונים מעודכנים לדוח האחרון של החברה, ואם לא, למה. */
export default function FilingFreshness({ data }: { data: CompanyData }) {
  const src = data.statements?.source;
  if (!src) return null;
  const missing = src.missingFilings ?? [];
  const direct = src.directFilings ?? [];
  if (!missing.length && !direct.length) return null;
  return (
    <div className={`freshness ${missing.length ? 'warn' : ''}`}>
      {direct.length > 0 && (
        <p>
          המאגר המסוכם של ה‑SEC מפגר אחרי החברה, ולכן {direct.length === 1 ? 'הדוח' : 'הדוחות'}{' '}
          {direct.map((f, i) => (
            <span key={f.accn}>{i > 0 && ', '}<span className="ltr">{f.form}</span> לתקופה שהסתיימה ב‑<span className="ltr">{day(f.reportDate)}</span></span>
          ))}{' '}
          נקראו ישירות מקובץ הנתונים שבהגשה.
        </p>
      )}
      {missing.length > 0 && (
        <>
          <p>
            <strong>יש דוחות חדשים יותר שלא נכנסו לנתונים:</strong>{' '}
            {missing.map((f, i) => (
              <span key={f.accn}>{i > 0 && ', '}<span className="ltr">{f.form}</span> לתקופה שהסתיימה ב‑<span className="ltr">{day(f.reportDate)}</span> (הוגש ב‑<span className="ltr">{day(f.filed)}</span>)</span>
            ))}
            . המאגר המסוכם של ה‑SEC עוד לא כולל אותם.
          </p>
          <p className="muted small">
            האתר יכול לקרוא אותם ישירות מההגשה, אבל ה‑SEC מאפשר זאת רק כשהבקשה מזדהה עם כתובת מייל. מגדירים אותה פעם אחת בקובץ <span className="ltr">.env.local</span> בשורה <span className="ltr">SEC_USER_AGENT</span>.
          </p>
        </>
      )}
    </div>
  );
}
