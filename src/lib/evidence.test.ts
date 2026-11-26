import { describe, expect, it } from 'vitest';
import { appearsIn, checkEvidence, numbersIn } from './evidence';

describe('בדיקת מספרים מול ציטוטים', () => {
  it('מוצא מספרים בטקסט, כולל פסיקים ונקודה עשרונית', () => {
    expect(numbersIn('revenue of $19,345.5 million, up 30%')).toEqual([19345.5, 30]);
  });

  it('מזהה אותו מספר ביחידות שונות', () => {
    expect(appearsIn(0.34, 'growth of 34%')).toBe(true);
    expect(appearsIn(225000, '$225 billion+ in total revenue')).toBe(true);
    expect(appearsIn(650, 'Adjusted Corporate EBITDA of $650 million')).toBe(true);
    expect(appearsIn(0.35, 'operating margin of 40%')).toBe(false);
  });

  it('משאיר מה שמבוסס ומאפס מה שלא', () => {
    const r = checkEvidence(
      { revenueGrowth: 0.12, growthPath: [0.34, 0.35, 0.35, 0.5], targetMargin: 0.4, targetEbitda: null, baseEbitda: 30829, targetYear: 2030 },
      [
        { field: 'growthPath', quote: 'we now expect total revenue to be at least $90 billion, 34% growth' },
        { field: 'growthPath', quote: '$225 billion+ in total revenue, more than 35% CAGR from FY26' },
        { field: 'targetMargin', quote: 'non-GAAP operating margin of 40%+ in FY30' },
      ],
    );
    expect(r.body.growthPath).toEqual([0.34, 0.35, 0.35]); // 50% לא מופיע בשום ציטוט, והמסלול נקטע שם
    expect(r.body.targetMargin).toBe(0.4);
    expect(r.body.revenueGrowth).toBeNull(); // אין ציטוט לצמיחה לטווח ארוך
    expect(r.body.baseEbitda).toBeNull(); // חושב, לא צוטט
    expect(r.body.targetYear).toBe(2030);
    expect(r.rejected).toHaveLength(3);
  });

  it('מקבל בסיס רווח שהוא סכום מדויק של רבעונים שמצוטטים, וצמיחה שנובעת משני מספרי הכנסות', () => {
    const r = checkEvidence(
      { baseEbitda: 6411.651, growthPath: [0.339] },
      [
        { field: 'baseEbitda', quote: 'Adjusted EBITDA of $1,398.679 in Q4 2025 and $5,012.972 for the nine months', parts: [1398.679, 5012.972] },
        { field: 'growthPath', quote: 'revenue of at least $90 billion in fiscal 2027, compared with $67.2 billion in fiscal 2026' },
      ],
    );
    expect(r.rejected).toEqual([]);
    expect(r.body.baseEbitda).toBe(6411.651);
  });

  it('בלי יעד רווח, שנת היעד מתאפסת', () => {
    expect(checkEvidence({ targetMargin: 0.3, targetYear: 2028 }, []).body.targetYear).toBeNull();
  });
});

describe('מקרים אמיתיים מריצות Opus שנדחו בטעות בגרסה הראשונה של הבדיקה', () => {
  it('סכום של רבעונים שכל אחד מצוטט בנפרד (AppLovin, Innodata, Kornit)', () => {
    const app = checkEvidence({ baseEbitda: 6412 }, [
      { field: 'baseEbitda', quote: 'Adjusted EBITDA $1,842 $1,158 59 % $5,013 $3,114 61 %', parts: [5013] },
      { field: 'baseEbitda', quote: 'Adjusted EBITDA | $1,399 | $770 | 82%', parts: [1399] },
    ]);
    expect(app.rejected).toEqual([]);
    const krnt = checkEvidence({ baseEbitda: 4.1 }, [
      { field: 'baseEbitda', quote: 'Adjusted EBITDA for the third quarter of 2025 was $1.1 million', parts: [1.1] },
      { field: 'baseEbitda', quote: 'Adjusted EBITDA for the fourth quarter of 2025 was $5.5 million', parts: [5.5] },
      { field: 'baseEbitda', quote: 'Adjusted EBITDA loss for the first quarter of 2026 improved to $2.8 million', parts: [-2.8] },
      { field: 'baseEbitda', quote: 'Adjusted EBITDA for the second quarter of 2026 improved to $0.3 million', parts: [0.3] },
    ]);
    expect(krnt.rejected).toEqual([]);
  });

  it('צמיחה מאמצע של טווח מול הכנסות השנה הקודמת (Super Micro)', () => {
    const r = checkEvidence({ growthPath: [0.969] }, [
      { field: 'growthPath', quote: 'we are raising our revenue outlook to $72 billion to $82 billion, from $65 billion to $72 billion.' },
      { field: 'growthPath', quote: 'For all of fiscal 2026 we used $6.8 billion on $39.1 billion of revenue.' },
    ]);
    expect(r.rejected).toEqual([]);
  });

  it('סכום שלא מתאים לרכיבים עדיין נדחה', () => {
    const r = checkEvidence({ baseEbitda: 7000 }, [
      { field: 'baseEbitda', quote: 'Adjusted EBITDA $5,013', parts: [5013] },
      { field: 'baseEbitda', quote: 'Adjusted EBITDA $1,399', parts: [1399] },
    ]);
    expect(r.body.baseEbitda).toBeNull();
  });
});
