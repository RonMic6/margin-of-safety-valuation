'use client';

import type { CompanyData } from '@/lib/types';

/** חברה זרה (20-F או 40-F): מציג באיזה מטבע ותקן היא מדווחת, ומאפשר לקבוע כמה מניות רגילות מייצג כל ADR. */
export default function ForeignFilerNote({ data, busy, onSet }: { data: CompanyData; busy: boolean; onSet: (ratio: number) => void }) {
  const src = data.statements?.source;
  if (!src || !(src.foreign || /^(20|40)-F/.test(src.form))) return null;
  const ratio = data.adrRatio ?? 1;
  return (
    <form
      className="foreign"
      onSubmit={(e) => {
        e.preventDefault();
        const v = Number(new FormData(e.currentTarget).get('ratio'));
        if (v > 0 && v !== ratio) onSet(v);
      }}
    >
      <p>
        <strong>חברה זרה.</strong> הדוח השנתי האחרון הגיע בטופס <span className="ltr">{src.form}</span>
        {src.standard === 'IFRS' ? ', לפי IFRS' : ''}
        {src.currency ? <>. הסכומים דווחו ב‑<span className="ltr">{src.currency}</span> והומרו לדולר בשער של היום (<span className="ltr">{src.fxRate?.toFixed(4)}</span>)</> : ''}.
        {' '}חברות כאלה מגישות פחות דוחות מובנים, ולכן הנתונים מתעדכנים רק כשהן מגישות (פעם בשנה או בחצי שנה).
      </p>
      <label>
        <span>אם המניה בארה"ב היא ADR, כמה מניות רגילות היא מייצגת?</span>
        <input name="ratio" type="number" min="0.0001" step="any" defaultValue={ratio} key={ratio} className="ltr" disabled={busy} />
        <button type="submit" className="btn small" disabled={busy}>{busy ? 'מעדכן…' : 'עדכן'}</button>
      </label>
      <p className="muted small">
        בלי היחס הנכון, שווי השוק והערך למניה יוצאים שגויים. היחס מופיע באתר קשרי המשקיעים של החברה. כרגע: <span className="ltr">{ratio}</span>.
      </p>
    </form>
  );
}
