'use client';

import { useMemo, useState } from 'react';
import { AssetBars, ClaimsPyramid } from './BalancePyramid';
import CashFlowView from './CashFlowView';
import EbitdaView from './EbitdaView';
import { MiniBars, Num } from './SourceDrawer';
import DilutionCard from './DilutionCard';
import DilutionEngine from './DilutionEngine';
import NumInput from './NumInput';
import Sankey from './Sankey';
import { fmtCompact } from '@/lib/format';
import { marketShares } from '@/lib/dilution';
import { buildIncomeFlow } from '@/lib/statements';
import type { CompanyData, DilutionModel, NamedValue, Statements } from '@/lib/types';

function SourceBadge({ st }: { st: Statements }) {
  const s = st.source;
  const url = `https://www.sec.gov/Archives/edgar/data/${s.cik}/${s.accession.replace(/-/g, '')}/`;
  return (
    <a className="verified" href={url} target="_blank" rel="noreferrer" title="פתיחת הדוח המקורי באתר ה‑SEC">
      <span className="check" aria-hidden>✓</span>
      מאומת מול SEC · <span className="ltr">{s.form}</span> · שנת <span className="ltr">{s.fy}</span> · הוגש{' '}
      <span className="ltr">{s.filed}</span>
    </a>
  );
}

export default function ReportView({
  data,
  onImport,
  onSegments,
  onDilution,
}: {
  data: CompanyData;
  onImport: (st: Statements) => void;
  onSegments: (segments: NamedValue[]) => void;
  onDilution: (model: DilutionModel) => void;
}) {
  const st = data.statements;
  const [query, setQuery] = useState(st ? String(st.source.cik) : data.ticker);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const flow = useMemo(() => (st ? buildIncomeFlow(st.income) : null), [st]);

  async function load() {
    setBusy(true);
    setError('');
    try {
      const res = await fetch(`/api/sec?q=${encodeURIComponent(query.trim())}`);
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'הייבוא נכשל');
      onImport(body as Statements);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'הייבוא נכשל');
    } finally {
      setBusy(false);
    }
  }

  const importBox = (
    <div className="import-box">
      <input dir="ltr" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="טיקר או CIK" aria-label="טיקר או מספר CIK" />
      <button className="btn" onClick={load} disabled={busy || !query.trim()}>
        {busy ? 'מייבא…' : st ? 'רענון מה‑SEC' : 'ייבוא נתונים מאומתים'}
      </button>
      {error && <div className="notice warn" style={{ flexBasis: '100%' }}>{error}</div>}
    </div>
  );

  if (!st) {
    return (
      <div className="card empty-state">
        <h2>הדוח החזותי</h2>
        <p className="muted">
          הזן טיקר או מספר CIK, והמערכת תמשוך את הדוח השנתי האחרון ישירות מהנתונים הרשמיים שהחברה הגישה ל‑SEC: רווח
          והפסד, מאזן ומכשירים מדללים.
        </p>
        {importBox}
      </div>
    );
  }

  // שווי הפעילות לפי השוק: שווי שוק ועוד התחייבויות, פחות נכסים שאינם חלק מהפעילות (ממפת הערך)
  const sumOf = (c: string) => data.valueMap.filter((v) => v.category === c).reduce((x, v) => x + v.value, 0);
  const marketCap = data.market.price * marketShares(data);
  const netDebt = sumOf('liability') - sumOf('nonOperating');
  const enterpriseValue = marketCap > 0 ? marketCap + netDebt - sumOf('equityMethod') : null;
  const segments = st.income.segments;
  const segSum = segments.reduce((s, x) => s + x.value, 0);
  const setSeg = (i: number, p: Partial<NamedValue>) => onSegments(segments.map((s, j) => (j === i ? { ...s, ...p } : s)));

  return (
    <>
      <div className="row spread" style={{ marginBottom: 14 }}>
        <SourceBadge st={st} />
        {importBox}
      </div>

      <section className="card reveal accent-blue">
        <div className="card-head">
          <h2>לאן הולך כל דולר של הכנסות</h2>
          <span className="muted small">דוח רווח והפסד, שנת {st.source.fy}</span>
        </div>
        {flow ? (
          <Sankey flow={flow} />
        ) : (
          <p className="muted">אי אפשר לצייר זרימה: אין הכנסות, או שעלות המכר גבוהה מההכנסות.</p>
        )}
        <p className="muted small">
          הכנסות, עלות המכר, ריבית, מס ורווח נקי הם המספרים המדווחים. "אחר, נטו" הוא ההפרש שמשלים לרווח הנקי, ולכן התרשים
          תמיד מתאזן.
        </p>
        <details className="segments">
          <summary>פילוח ההכנסות למגזרים (הזנה ידנית)</summary>
          <p className="muted small">
            פילוח המגזרים אינו חלק מהנתונים המובנים של ה‑SEC. הזן אותו מהביאור בדוח, במיליוני דולר; הוא יוצג בתרשים כשהסכום
            יתאים להכנסות ({fmtCompact(st.income.revenue)}).
          </p>
          {segments.map((s, i) => (
            <div key={i} className="row" style={{ marginBottom: 8 }}>
              <input style={{ maxWidth: 260 }} value={s.label} placeholder="שם המגזר" onChange={(e) => setSeg(i, { label: e.target.value })} />
              <NumInput label="הכנסות המגזר" value={s.value} onChange={(v) => setSeg(i, { value: v ?? 0 })} />
              <button className="link" onClick={() => onSegments(segments.filter((_, j) => j !== i))}>הסרה</button>
            </div>
          ))}
          <div className="row">
            <button className="btn ghost" onClick={() => onSegments([...segments, { label: '', value: 0 }])}>+ מגזר</button>
            {segments.length > 0 && (
              <span className="muted small">
                סך המגזרים: <span className="ltr">{fmtCompact(segSum)}</span>
              </span>
            )}
          </div>
        </details>
      </section>

      <EbitdaView st={st} enterpriseValue={enterpriseValue} netDebt={netDebt} />

      <section className="card reveal accent-amber">
        <div className="card-head">
          <h2>ממה בנוי המאזן</h2>
          <span className="muted small">
            סך המאזן <Num k="totalAssets">{fmtCompact(st.balance.totalAssets)}</Num>
          </span>
        </div>
        <div className="balance-grid">
          <div>
            <h3>מה יש לחברה</h3>
            <AssetBars balance={st.balance} />
          </div>
          <div>
            <h3>למי זה שייך — לפי סדר הקדימות</h3>
            <ClaimsPyramid balance={st.balance} />
          </div>
        </div>
        {st.debtMaturities && (
          <div className="maturities">
            <h3>מתי החוב נפרע</h3>
            <p className="muted small">קרן לפירעון לפי שנה, מתוך ביאור החוב בדוח השנתי. <Num k="debt">למקור</Num></p>
            <MiniBars rows={st.debtMaturities} accent="warm" />
          </div>
        )}
      </section>

      <CashFlowView st={st} marketCap={marketCap} />

      <section className="card reveal accent-amber">
        <div className="card-head">
          <h2>הדילול כפי שדווח</h2>
          <span className="muted small">ממוצע משוקלל לשנת הדוח, לפי חישוב החברה</span>
        </div>
        <DilutionCard dilution={st.dilution} />
      </section>

      <DilutionEngine data={data} onChange={onDilution} />
    </>
  );
}
