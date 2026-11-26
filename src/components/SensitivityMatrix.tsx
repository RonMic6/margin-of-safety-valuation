'use client';

import { useMemo, useState } from 'react';
import { revenueAfter } from '@/lib/core';
import { fmtPct, fmtPrice } from '@/lib/format';
import { threeValuations } from '@/lib/three';
import type { CompanyData } from '@/lib/types';
import { operatingCase } from '@/lib/opusValuation';

type BaseKey = 'opus' | 'management' | 'mine' | 'financials';
type Show = 'price' | 'multiple' | 'gap';
const STEPS = [-0.1, -0.05, 0, 0.05, 0.1];
const BASE_LABEL: Record<BaseKey, string> = { opus: 'התזה של Opus', management: 'הנחות ההנהלה', mine: 'ההנחות שלי', financials: 'הדוחות' };

/**
 * מטריצת רגישות: כל שילוב של צמיחה ומרווח נותן מכפיל אחר ומחיר אחר.
 * העמודות מזיזות את הצמיחה (בכל שנה במסלול) למעלה ולמטה, השורות מזיזות את המרווח,
 * וכל תא מחושב באותה משוואה של ההערכות שלמעלה. התא שבמרכז הוא נקודת המוצא שנבחרה.
 */
export default function SensitivityMatrix({ data }: { data: CompanyData }) {
  const plain = useMemo(() => ({ ...data, myCase: undefined }), [data]);
  const t = useMemo(() => threeValuations(plain), [plain]);
  // התזה של Opus מחושבת על בסיס הדוחות (EBITDA של 12 החודשים האחרונים), עם אותו גשר לבעלי המניות, בלי לוח הזמנים של ההנהלה
  const forOpus = useMemo(() => ({ ...plain, managementCase: undefined, valueMap: (plain.managementCase?.bridge as CompanyData['valueMap'] | undefined) ?? plain.valueMap }), [plain]);
  const opus = useMemo(() => (data.opusValuation ? operatingCase(data.opusValuation) : null), [data.opusValuation]);
  const bases = useMemo(() => {
    const out: { key: BaseKey; growth: number; path: number[]; margin: number }[] = [];
    if (!t) return out;
    if (opus) out.push({ key: 'opus', growth: opus.growth, path: opus.growthPath, margin: opus.margin });
    if (t.management.status === 'ok' && t.management.growth != null && t.management.margin != null) {
      out.push({ key: 'management', growth: t.management.growth, path: t.management.growthPath ?? [], margin: t.management.margin });
    } else if (t.financials.growth != null && t.financials.margin != null) {
      out.push({ key: 'financials', growth: t.financials.growth, path: [], margin: t.financials.margin });
    }
    if (data.myCase) out.push({ key: 'mine', growth: data.myCase.growth, path: data.myCase.growthPath ?? [], margin: data.myCase.margin });
    return out;
  }, [t, data.myCase, opus]);

  const [baseKey, setBaseKey] = useState<BaseKey | null>(null);
  const [show, setShow] = useState<Show>('price');
  const base = bases.find((b) => b.key === baseKey) ?? bases[0];
  const price = data.market.price;

  const grid = useMemo(() => {
    if (!base || !t) return null;
    const years = t.years;
    const cols = STEPS.map((d) => {
      const path = base.path.map((x) => x + d);
      const growth = base.growth + d;
      // הצמיחה השנתית הממוצעת שיוצאת מהמסלול כולו, כדי שהכותרת תהיה מספר אחד מובן
      const avg = Math.pow(revenueAfter({ revenue: 1, growthPath: path }, growth, years), 1 / years) - 1;
      return { d, path, growth, avg };
    });
    const rows = STEPS.map((d) => base.margin + d).filter((m) => m > 0.005 && m < 0.95).reverse(); // המרווח הגבוה למעלה
    const cells = rows.map((margin) =>
      cols.map((c) => {
        const r = threeValuations(base.key === 'opus' ? forOpus : plain, { growth: c.growth, growthPath: c.path, margin })?.management;
        return { perShare: r?.perShare ?? null, multiple: r?.multiple ?? null };
      }),
    );
    return { cols, rows, cells };
  }, [base, t, plain, forOpus]);

  if (!t || !base || !grid) return null;

  const tone = (v: number | null): React.CSSProperties => {
    if (v == null || !(price > 0)) return {};
    const gap = v <= 0 ? -1 : v / price - 1;
    const strength = Math.min(0.42, 0.06 + Math.abs(gap) * 0.3);
    // שני גוונים עם אמצע ניטרלי: ירוק מעל מחיר השוק, אדום מתחתיו
    return Math.abs(gap) < 0.05 ? { background: 'rgba(var(--tint), 0.05)' } : { background: gap > 0 ? `rgba(43,168,120,${strength})` : `rgba(214,84,74,${strength})` };
  };
  const cellText = (c: { perShare: number | null; multiple: number | null }) => {
    if (c.perShare == null) return '—';
    if (c.perShare <= 0) return 'אין ערך';
    if (show === 'multiple') return c.multiple != null && c.multiple > 0 ? `${c.multiple.toFixed(1)}x` : '—';
    if (show === 'gap') return price > 0 ? `${c.perShare >= price ? '+' : ''}${fmtPct(c.perShare / price - 1, 0)}` : '—';
    return fmtPrice(c.perShare);
  };

  return (
    <section className="sm">
      <div className="sm-head">
        <div>
          <h3>מטריצת צמיחה ומרווח</h3>
          <p className="muted small">
            כל תא הוא שילוב אחר של צמיחה ומרווח, באותה משוואה של ההערכות שלמעלה. התא המסומן הוא נקודת המוצא.
            ירוק: מעל מחיר השוק (<span className="ltr">{fmtPrice(price)}</span>). אדום: מתחתיו.
          </p>
        </div>
        <div className="sm-controls">
          {bases.length > 1 && (
            <div className="segmented" role="radiogroup" aria-label="נקודת המוצא">
              {bases.map((b) => (
                <button key={b.key} type="button" role="radio" aria-checked={base.key === b.key} className={base.key === b.key ? 'active' : ''} onClick={() => setBaseKey(b.key)}>{BASE_LABEL[b.key]}</button>
              ))}
            </div>
          )}
          <div className="segmented" role="radiogroup" aria-label="מה להציג בתאים">
            {([['price', 'מחיר למניה'], ['multiple', 'מכפיל'], ['gap', 'פער מהמחיר']] as [Show, string][]).map(([k, label]) => (
              <button key={k} type="button" role="radio" aria-checked={show === k} className={show === k ? 'active' : ''} onClick={() => setShow(k)}>{label}</button>
            ))}
          </div>
        </div>
      </div>

      <div className="sm-scroll">
        <table className="sm-table" dir="ltr">
          <thead>
            <tr>
              <th className="sm-corner"><span>מרווח EBITDA ↓</span><span>צמיחה שנתית ממוצעת →</span></th>
              {grid.cols.map((c) => (
                <th key={c.d} className={c.d === 0 ? 'base' : ''}>
                  <b>{fmtPct(c.avg, 0)}</b>
                  {c.d !== 0 && <span>{c.d > 0 ? '+' : ''}{Math.round(c.d * 100)} נק׳</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {grid.rows.map((margin, i) => (
              <tr key={margin}>
                <th className={Math.abs(margin - base.margin) < 1e-9 ? 'base' : ''}><b>{fmtPct(margin, 0)}</b></th>
                {grid.cells[i].map((c, j) => {
                  const isBase = grid.cols[j].d === 0 && Math.abs(margin - base.margin) < 1e-9;
                  return (
                    <td key={j} style={tone(c.perShare)} className={isBase ? 'base' : ''}
                      title={c.perShare != null && c.perShare > 0 ? `צמיחה ${fmtPct(grid.cols[j].avg, 0)}, מרווח ${fmtPct(margin, 0)}: ${fmtPrice(c.perShare)} למניה, מכפיל ${c.multiple != null && c.multiple > 0 ? c.multiple.toFixed(1) + 'x' : '—'}` : undefined}>
                      {cellText(c)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted small sm-foot">
        נקודת המוצא: {BASE_LABEL[base.key]}.{base.key === 'opus' ? ' הצמיחה והמרווח נגזרים מההכנסות ומה‑EBITDA ש‑Opus צופה בתרחיש הבסיס שלו, על בסיס הדוחות של 12 החודשים האחרונים.' : ''}{base.path.length > 0 ? ' הצמיחה זזה באותו מספר נקודות אחוז בכל שנה במסלול, והכותרת מציגה את הממוצע השנתי שיוצא על פני עשר שנים.' : ''}{' '}
        המכפיל הוא שווי הפעילות חלקי ה‑EBITDA של היום. שאר ההנחות (השקעות, מס, תשואה נדרשת) זהות בכל התאים.
      </p>
    </section>
  );
}
