'use client';

import { Num } from './SourceDrawer';
import { fmtPct, fmtShares } from '@/lib/format';
import type { DilutionData, DilutiveInstrument } from '@/lib/types';

const STATUS_LABEL: Record<DilutiveInstrument['status'], string> = {
  included: 'בתוך החישוב המדולל',
  excluded: 'מחוץ לחישוב — דילול אפשרי בעתיד',
  outstanding: 'קיים במחזור',
};

/** מכשירים מדללים: מהמניות הבסיסיות למדוללות, והמכשירים שיוצרים את הפער. */
export default function DilutionCard({ dilution }: { dilution: DilutionData }) {
  const added = Math.max(0, dilution.diluted - dilution.basic);
  const pct = dilution.basic > 0 ? added / dilution.basic : 0;
  const potential = dilution.instruments.filter((i) => i.status === 'excluded').reduce((s, i) => s + i.shares, 0);
  const total = dilution.basic + added + potential || 1;

  return (
    <div className="dilution">
      <div className="dilution-figures">
        <div>
          <div className="label">מניות בסיסיות</div>
          <div className="big"><Num k="basicShares">{fmtShares(dilution.basic)}</Num></div>
        </div>
        <div className="arrow" aria-hidden>←</div>
        <div>
          <div className="label">תוספת מדללת</div>
          <div className="big ltr amber">+{fmtShares(added)}</div>
        </div>
        <div className="arrow" aria-hidden>←</div>
        <div>
          <div className="label">בדילול מלא</div>
          <div className="big"><Num k="dilutedShares">{fmtShares(dilution.diluted)}</Num></div>
        </div>
        <div className="dilution-pct">
          <span className="ltr amber">{fmtPct(pct, 2)}</span>
          <span className="label">דילול לבעלי המניות</span>
        </div>
      </div>

      <div className="share-bar" style={{ direction: 'ltr' }}>
        <div className="seg basic" style={{ width: `${(dilution.basic / total) * 100}%` }} />
        <div className="seg added" style={{ width: `${Math.max(added > 0 ? 1.2 : 0, (added / total) * 100)}%` }} />
        {potential > 0 && <div className="seg potential" style={{ width: `${Math.max(1.2, (potential / total) * 100)}%` }} />}
      </div>
      <div className="legend">
        <span><i className="dot basic" /> בסיסיות</span>
        <span><i className="dot added" /> מדללות, כבר בחישוב</span>
        {potential > 0 && <span><i className="dot potential" /> דילול אפשרי שלא נכלל</span>}
      </div>

      {dilution.instruments.length > 0 ? (
        <div className="chips">
          {dilution.instruments.map((ins, i) => (
            <div key={i} className={`chip ${ins.status}`} style={{ animationDelay: `${0.3 + i * 0.1}s` }}>
              <strong>{ins.label}</strong>
              <span className="ltr">{fmtShares(ins.shares)}</span>
              <small>{STATUS_LABEL[ins.status]}</small>
            </div>
          ))}
        </div>
      ) : (
        <p className="muted small">בנתונים המובנים לא דווחו מכשירים מדללים.</p>
      )}
      {dilution.outstanding != null && (
        <p className="muted small">
          מניות במחזור לפי עמוד השער של הדוח: <span className="ltr">{fmtShares(dilution.outstanding)}</span>
        </p>
      )}
    </div>
  );
}
