import { describe, expect, it } from 'vitest';
import { newCompany } from './defaults';
import type { Extraction } from './extract/schema';
import { applyExtraction, defaultSelection } from './extraction';
import type { CompanyData, Statements } from './types';

const statements: Statements = {
  source: { cik: 1, entityName: 'X', fiscalYearEnd: '2025-12-31', fy: 2025, form: '10-K', filed: '2026-02-01', accession: 'a' },
  income: { revenue: 2507.4, costOfRevenue: 1349.7, opex: [], interest: 247.75, taxes: 105.62, netIncome: 477.49, profit: null, da: 225.8, equityMethodIncome: null, segments: [] },
  balance: { totalAssets: 4000, assets: [], claims: [] },
  dilution: { basic: 102.6, diluted: 103.8, outstanding: null, instruments: [{ label: 'Options', shares: 0.1, status: 'outstanding' }] },
};

const ex: Extraction = {
  summary: 's',
  segments: [{ name: 'Aerospace Products', revenue: 1936.2, page: 88 }, { name: 'Aviation Leasing', revenue: 571.2, page: 88 }],
  guidance: [
    { driver: 'ebitdaGrowth', value: 0.3, type: 'numeric', period: 'FY2026', quote: 'Adjusted EBITDA of $1.4 billion', note: 'המרה', page: 4, confidence: 'medium' },
    { driver: 'capexPct', value: 0.2, type: 'soft', period: '', quote: 'q', note: '', page: null, confidence: 'low' },
    { driver: 'multiple', value: null, type: 'qualitative', period: '', quote: 'we deserve a premium', note: '', page: 9, confidence: 'high' },
    { driver: 'other', value: null, type: 'qualitative', period: '2026', quote: 'buyback', note: 'רכישה עצמית', page: 2, confidence: 'high' },
  ],
  valueItems: [{ category: 'liability', name: 'Preferred stock', value: 400, note: 'העדפה בפירוק', page: 70 }],
  dilutive: [{ label: 'options', shares: 0.12, status: 'outstanding', page: 95 }, { label: 'PSUs', shares: 0.8, status: 'excluded', page: 95 }],
};

const company = (): CompanyData => ({ ...newCompany('X', 'X', 'ebitdaMultiple'), statements });

describe('החלת ממצאי AI', () => {
  it('ביטחון נמוך אינו מסומן מראש', () => {
    expect(defaultSelection(ex).guidance).toEqual([0, 2, 3]);
  });

  it('מחיל רק את מה שאושר, לשכבת ההנהלה ולא לתרחישים', () => {
    const before = company();
    const after = applyExtraction(before, ex, defaultSelection(ex), 'call.pdf');
    const d = (k: string) => after.drivers.find((x) => x.key === k)!;

    expect(d('ebitdaGrowth').management).toBe(0.3);
    expect(d('ebitdaGrowth').managementQuote).toContain("עמ' 4");
    expect(d('ebitdaGrowth').scenarios).toEqual(before.drivers.find((x) => x.key === 'ebitdaGrowth')!.scenarios);
    expect(d('multiple').management).toBeNull(); // איכותית: לא משנה מספר
    expect(d('multiple').managementType).toBe('qualitative');
    expect(after.drivers.some((x) => x.key === 'capexPct')).toBe(false); // לא אושר
    expect(after.notes).toContain('רכישה עצמית');

    expect(after.statements!.income.segments).toHaveLength(2);
    expect(after.valueMap).toHaveLength(1);
    const ins = after.statements!.dilution.instruments;
    expect(ins).toHaveLength(2); // options הוחלף ולא שוכפל
    expect(ins.find((x) => x.label === 'options')!.shares).toBe(0.12);
    expect(before.valueMap).toHaveLength(0); // המקור לא שונה
  });

  it('בחירה ריקה לא משנה דבר, ופריט ערך קיים מוחלף ולא משוכפל', () => {
    const base = company();
    const none = applyExtraction(base, ex, { segments: false, guidance: [], valueItems: [], dilutive: [] }, 'f');
    expect(none.statements).toEqual(base.statements);
    expect(none.notes).toBe('');
    const once = applyExtraction(base, ex, { segments: false, guidance: [], valueItems: [0], dilutive: [] }, 'f');
    const twice = applyExtraction(once, ex, { segments: false, guidance: [], valueItems: [0], dilutive: [] }, 'f');
    expect(twice.valueMap).toHaveLength(1);
  });
});
