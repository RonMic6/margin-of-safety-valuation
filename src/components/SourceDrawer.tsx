'use client';

import { createContext, useContext, useEffect, useState } from 'react';
import { fmtCompact, fmtShares } from '@/lib/format';
import type { FactRef, FilingNote, NamedValue, Statements } from '@/lib/types';

// סימוכין: כל מספר שנלקח מהדוח ניתן ללחיצה, והלחיצה פותחת חלונית שמראה מאיפה הוא בא.

/** הסבר קצר בעברית לכל סעיף: מה הוא מודד ולמה הוא חשוב לבעל מניות. */
const GLOSSARY: Record<string, string> = {
  revenue: 'סך המכירות בתקופה, לפני כל הוצאה. נקודת ההתחלה של כל ניתוח רווחיות.',
  costOfRevenue: 'העלות הישירה של מה שנמכר. ההפרש בינה לבין ההכנסות הוא הרווח הגולמי.',
  operatingIncome: 'הרווח מהפעילות עצמה, אחרי כל הוצאות התפעול ולפני ריבית ומס.',
  netIncome: 'מה שנשאר לבעלי המניות הרגילות אחרי כל ההוצאות, הריבית, המס וחלקם של בעלי זכויות אחרים.',
  profit: 'הרווח הנקי של החברה כולה, כולל החלק ששייך לבעלי מניות המיעוט בחברות הבנות.',
  interest: 'עלות החוב בתקופה. ככל שהיא גדולה יותר ביחס לרווח התפעולי, פחות נשאר לבעלי המניות.',
  taxes: 'הוצאת המס שנרשמה בדוח. היא יכולה להיות שונה מהמס ששולם בפועל במזומן.',
  da: 'הוצאה חשבונאית שאינה תשלום מזומן בתקופה: פריסת עלות של נכסים שנרכשו בעבר.',
  depreciation: 'פריסת העלות של רכוש קבוע (ציוד, מבנים) על פני שנות השימוש בו.',
  amortization: 'פריסת העלות של נכסים בלתי מוחשיים, בדרך כלל כאלה שנרכשו ברכישת חברות.',
  ebitda: 'רווח לפני ריבית, מס, פחת והפחתות. מקורב לרווח התפעולי במזומן, אבל מתעלם מהשקעות הוניות, מתגמול במניות ומריבית.',
  sga: 'הוצאות מכירה, שיווק, הנהלה וכלליות.',
  rnd: 'הוצאות מחקר ופיתוח שנרשמו בתקופה.',
  totalAssets: 'כל מה שהחברה מחזיקה, לפי ערכו בספרים.',
  cash: 'מזומן ופיקדונות נזילים. בהערכת שווי הוא מתווסף לשווי הפעילות.',
  receivables: 'כסף שלקוחות חייבים לחברה על מכירות שכבר נרשמו.',
  inventory: 'סחורה וחומרים שטרם נמכרו.',
  ppe: 'רכוש קבוע: ציוד, מבנים ומתקנים, אחרי פחת שנצבר.',
  goodwill: 'הפרמיה ששולמה ברכישות חברות מעל שווי הנכסים שלהן. אין לה ערך מימוש עצמאי.',
  intangibles: 'נכסים בלתי מוחשיים שנרכשו: מותגים, טכנולוגיה, קשרי לקוחות.',
  equityMethod: 'השקעות בחברות שהחברה משפיעה עליהן בלי לשלוט בהן. הרווח שלהן אינו בתוך ה‑EBITDA, ולכן שוויין מתווסף בנפרד.',
  equity: 'ההפרש בין הנכסים להתחייבויות לפי הספרים. הוא יכול להיות שלילי גם בחברה רווחית.',
  liabilities: 'כל מה שהחברה חייבת לאחרים.',
  debt: 'הלוואות ואגרות חוב. בעלי החוב מקבלים את כספם לפני בעלי המניות, ולכן החוב מופחת משווי הפעילות.',
  debtNoncurrent: 'החלק של החוב שמועד פירעונו מעבר לשנה.',
  debtCurrent: 'החלק של החוב שייפרע בשנה הקרובה.',
  lease: 'התחייבות לתשלומי שכירות עתידיים, שנרשמת במאזן בדומה לחוב.',
  preferred: 'מניות שקודמות למניות הרגילות בקבלת דיבידנד ובפירוק. בדוח הן מוצגות לרוב בערך נקוב, שנמוך בהרבה מהסכום שמגיע לבעליהן.',
  minority: 'החלק בהון של חברות בנות ששייך לבעלי מניות אחרים.',
  basicShares: 'ממוצע המניות שהיו במחזור בתקופה, בלי מכשירים מדללים.',
  dilutedShares: 'ממוצע המניות בתוספת המניות שהיו נוצרות ממימוש אופציות, מניות חסומות והמרות.',
  cfo: 'המזומן שהפעילות השוטפת ייצרה בפועל, אחרי שינויים בהון החוזר.',
  capex: 'השקעות ברכוש קבוע ובתוכנה שנדרשות כדי לקיים ולהצמיח את העסק.',
  capexPpe: 'תשלומים במזומן על רכישת רכוש קבוע.',
  fcf: 'המזומן שנשאר אחרי ההשקעות ההוניות. ממנו משלמים חוב, דיבידנד ורכישות עצמיות.',
  sbc: 'שכר ששולם לעובדים במניות ובאופציות. הוא לא יוצא במזומן, אבל מדלל את בעלי המניות.',
  dividends: 'מזומן שחולק לבעלי המניות.',
  buybacks: 'מזומן ששימש לרכישת מניות החברה מהשוק.',
  equityMethodIncome: 'חלקה של החברה ברווח או בהפסד של חברות כלולות.',
};

/** הסעיפים שיש להם בדרך כלל ביאור משלהם בדוח. */
const NOTE_KEYS = new Set(['debt', 'lease', 'dilutedShares', 'sbc', 'taxes', 'goodwill', 'intangibles', 'equityMethod', 'revenue', 'preferred', 'inventory', 'ppe', 'cash']);

interface Ctx {
  refs: Record<string, FactRef>;
  open: (key: string) => void;
}
const SourceContext = createContext<Ctx>({ refs: {}, open: () => {} });
export const useSource = () => useContext(SourceContext);

const fmt = (r: FactRef, v: number) => (r.unit === 'shares' ? fmtShares(v) : fmtCompact(v));

/** מספר שניתן ללחוץ עליו כדי לראות את המקור שלו. אם אין לו סימוכין, הוא מוצג כטקסט רגיל. */
export function Num({ k, children, className = '' }: { k: string; children: React.ReactNode; className?: string }) {
  const { refs, open } = useSource();
  if (!refs[k]) return <span className={`ltr ${className}`}>{children}</span>;
  return (
    <button type="button" className={`src-link ltr ${className}`} onClick={() => open(k)} aria-haspopup="dialog">
      {children}
    </button>
  );
}

export function MiniBars({ rows, format = fmtCompact, accent = '' }: { rows: NamedValue[]; format?: (n: number) => string; accent?: string }) {
  const max = Math.max(...rows.map((r) => Math.abs(r.value)), 1e-9);
  return (
    <div className="minibars">
      {rows.map((r, i) => (
        <div key={r.label} className="minibar-row">
          <span className="ltr minibar-label">{r.label}</span>
          <div className="minibar-track">
            <div className={`minibar-fill ${r.value < 0 ? 'neg-fill' : accent}`} style={{ width: `${(Math.abs(r.value) / max) * 100}%`, animationDelay: `${i * 0.05}s` }} />
          </div>
          <span className="ltr minibar-value">{format(r.value)}</span>
        </div>
      ))}
    </div>
  );
}

function Drawer({ id, st, k, onClose, open }: { id: number; st: Statements; k: string; onClose: () => void; open: (key: string) => void }) {
  const r = st.refs?.[k];
  // הביאורים נשמרים בשרת ומתעדכנים מחוץ לדפדפן, ולכן נמשכים מחדש בכל פתיחה
  const [note, setNote] = useState<FilingNote | null>(null);
  useEffect(() => {
    let alive = true;
    setNote(null);
    fetch(`/api/companies/${id}/notes`, { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : []))
      .then((list: FilingNote[]) => alive && setNote(list.find((n) => n.key === k) ?? null))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [id, k]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  if (!r) return null;

  const acc = r.accession.replace(/-/g, '');
  const folder = `https://www.sec.gov/Archives/edgar/data/${st.source.cik}/${acc}/`;
  const doc = r.accession === st.source.accession ? st.source.doc : r.accession === st.latest?.accession ? st.latest?.doc : undefined;
  const viewer = doc ? `https://www.sec.gov/ix?doc=/Archives/edgar/data/${st.source.cik}/${acc}/${doc}` : null;
  const glossary = GLOSSARY[k.startsWith('dil:') ? '' : k];

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside className="drawer" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={`המקור של ${r.title}`}>
        <button className="drawer-close" onClick={onClose} aria-label="סגירה">×</button>
        <div className="eyebrow">סימוכין מהדוח הכספי</div>
        <h2>{r.title}</h2>
        <div className="drawer-value ltr">{fmt(r, r.value)}</div>
        <div className="muted small">
          {r.periodStart ? (
            <>
              לתקופה <span className="ltr">{r.periodStart}</span> עד <span className="ltr">{r.periodEnd}</span>
            </>
          ) : (
            <>
              נכון ל‑<span className="ltr">{r.periodEnd}</span>
            </>
          )}
        </div>

        {glossary && (
          <section>
            <h3>מה זה אומר</h3>
            <p>{glossary}</p>
          </section>
        )}

        {note ? (
          <section className="note">
            <h3>מהביאור בדוח</h3>
            <div className="concept ltr" dir="ltr">{note.title}</div>
            <p>{note.summary}</p>
            {note.points.map((pt) => (
              <div key={pt.label} className="part-row">
                <span>{pt.label}</span>
                <span dir="auto">{pt.value}</span>
              </div>
            ))}
            <div className="drawer-links">
              <a href={note.url} target="_blank" rel="noreferrer" className="btn-link">פתח את הביאור בדוח ↗</a>
            </div>
            <p className="muted small">סיכום של הביאור בניסוח עצמאי. הנוסח המחייב הוא זה שבדוח.</p>
          </section>
        ) : (
          NOTE_KEYS.has(k) && (
            <section>
              <h3>מהביאור בדוח</h3>
              <p className="muted small">
                הביאור עדיין לא נקרא. כתוב ל‑Claude: <strong>קרא את הביאורים של {st.source.entityName}</strong>
              </p>
            </section>
          )
        )}

        {r.parts && (
          <section>
            <h3>איך המספר חושב</h3>
            <p className="muted small">המספר הזה אינו שורה בדוח. הוא מחושב מהשורות הבאות, וכל אחת מהן ניתנת ללחיצה.</p>
            {r.parts.map((p) => (
              <div key={p.label} className="part-row">
                <span>{p.label}</span>
                {p.key && st.refs?.[p.key] ? (
                  <button className="src-link ltr" onClick={() => open(p.key!)}>{fmtCompact(p.value)}</button>
                ) : (
                  <span className="ltr">{fmtCompact(p.value)}</span>
                )}
              </div>
            ))}
            <div className="part-row total">
              <span>{r.title}</span>
              <span className="ltr">{fmtCompact(r.value)}</span>
            </div>
          </section>
        )}

        {r.tag && (
          <section>
            <h3>הסעיף כפי שדווח</h3>
            <div className="concept ltr" dir="ltr">{r.concept}</div>
            {r.definition && <p className="definition" dir="ltr">{r.definition}</p>}
            <div className="muted small ltr" dir="ltr">us-gaap:{r.tag}</div>
          </section>
        )}

        {r.details && (
          <section>
            <h3>לוח הפירעונות מהביאור</h3>
            <p className="muted small">קרן לפירעון לפי שנה, כפי שדווחה בביאור החוב.</p>
            <MiniBars rows={r.details} accent="warm" />
          </section>
        )}

        {r.series.length > 1 && (
          <section>
            <h3>לאורך השנים</h3>
            <MiniBars rows={r.series.map((x) => ({ label: x.end.slice(0, 4), value: x.value }))} format={(v) => fmt(r, v)} />
          </section>
        )}

        <section>
          <h3>המקור</h3>
          <div className="part-row"><span>סוג הדוח</span><span className="ltr">{r.form}</span></div>
          <div className="part-row"><span>הוגש ל‑SEC</span><span className="ltr">{r.filed}</span></div>
          <div className="part-row"><span>מספר הגשה</span><span className="ltr">{r.accession}</span></div>
          <div className="drawer-links">
            {viewer && <a href={viewer} target="_blank" rel="noreferrer" className="btn-link">פתח את הדוח האינטראקטיבי ↗</a>}
            <a href={folder} target="_blank" rel="noreferrer" className="btn-link ghost">תיקיית ההגשה ↗</a>
          </div>
          <p className="muted small">
            בדוח האינטראקטיבי כל מספר ניתן ללחיצה ומוביל לביאור שלו. חפש שם את שם הסעיף שמופיע למעלה.
          </p>
        </section>
      </aside>
    </div>
  );
}

export function SourceProvider({ id, st, children }: { id: number; st: Statements | undefined; children: React.ReactNode }) {
  const [key, setKey] = useState<string | null>(null);
  return (
    <SourceContext.Provider value={{ refs: st?.refs ?? {}, open: setKey }}>
      {children}
      {st && key && <Drawer id={id} st={st} k={key} open={setKey} onClose={() => setKey(null)} />}
    </SourceContext.Provider>
  );
}
