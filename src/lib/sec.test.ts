import { describe, expect, it } from 'vitest';
import { parseCompanyFacts } from './sec';

type F = { start?: string; end: string; val: number; form: string; filed: string };
const fact = (f: F) => ({ accn: `${f.form}-${f.filed}`, fy: Number(f.end.slice(0, 4)), fp: 'FY', ...f });
const concept = (unit: string, facts: F[]) => ({ units: { [unit]: facts.map(fact) } });

// חברה קנדית במבנה של Electrovaya: שנה ראשונה ב‑40-F עם טעות תיוג פי 1,000, תיקון ב‑6-K/A, ושנה חדשה רק ב‑6-K
const FY23 = { start: '2022-10-01', end: '2023-09-30' };
const FY24 = { start: '2023-10-01', end: '2024-09-30' };
const json = {
  cik: 1,
  entityName: 'Canada Co',
  facts: {
    'ifrs-full': {
      Assets: concept('USD', [
        { end: '2023-09-30', val: 36_514_000, form: '40-F', filed: '2024-01-16' },
        { end: '2024-06-30', val: 38_000_000, form: '6-K', filed: '2024-08-10' },
        { end: '2024-09-30', val: 39_482_000, form: '6-K/A', filed: '2024-12-17' },
      ]),
      Revenue: concept('USD', [
        { ...FY23, val: 44_059_000, form: '40-F', filed: '2024-01-16' },
        { ...FY24, val: 44_615_000, form: '6-K/A', filed: '2024-12-17' },
      ]),
      ProfitLossAttributableToOwnersOfParent: concept('USD', [
        { ...FY23, val: -1_479_000, form: '40-F', filed: '2024-01-16' },
        { ...FY24, val: -1_485_000, form: '6-K/A', filed: '2024-12-17' },
      ]),
      CashFlowsFromUsedInOperatingActivities: concept('USD', [
        { ...FY23, val: -4_856, form: '40-F', filed: '2024-01-16' }, // טעות: תויג באלפים
        { ...FY23, val: -5_235_000, form: '6-K/A', filed: '2024-12-17' }, // התיקון
        { ...FY24, val: 1_038_000, form: '6-K/A', filed: '2024-12-17' },
      ]),
      WeightedAverageShares: concept('shares', [
        { ...FY23, val: 33_832_784_000, form: '40-F', filed: '2024-01-16' }, // טעות: פי 1,000
        { ...FY23, val: 33_832_784, form: '6-K/A', filed: '2024-12-17' },
        { ...FY24, val: 34_012_383, form: '6-K/A', filed: '2024-12-17' },
      ]),
    },
  },
};

describe('parseCompanyFacts: מנפיק זר שמגיש ב‑6-K', () => {
  const st = parseCompanyFacts(json as never);

  it('מוצא את השנה האחרונה גם כשהיא הוגשה רק ב‑6-K', () => {
    expect(st.source.fiscalYearEnd).toBe('2024-09-30');
    expect(st.source.foreign).toBe(true);
    expect(st.income.revenue).toBeCloseTo(44.615);
  });

  it('מעדיף את התיקון המאוחר על פני טעות התיוג בהגשה המקורית', () => {
    const fy23 = st.history?.find((h) => h.end === '2023-09-30');
    expect(fy23?.cfo).toBeCloseTo(-5.235);
    expect(st.dilution.basic).toBeCloseTo(34.012383);
  });
});
