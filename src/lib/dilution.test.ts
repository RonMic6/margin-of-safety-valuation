import { describe, expect, it } from 'vitest';
import { newCompany } from './defaults';
import { dilutedAt, dilutionFlags, solveDilution } from './dilution';
import type { DilutionInstrument, DilutionModel } from './types';
import { valueCompany } from './valuation';

const ins = (over: Partial<DilutionInstrument>): DilutionInstrument => ({
  id: over.name ?? 'x', type: 'option', name: 'x', count: 0, strike: 0, face: 0, inDebt: false, source: '', ...over,
});
const model = (...instruments: DilutionInstrument[]): DilutionModel => ({ baseShares: 100, instruments });

describe('מנוע הדילול', () => {
  it('אופציות בשיטת האוצר: מחוץ לכסף אין דילול, בתוך הכסף רק ההפרש', () => {
    const m = model(ins({ name: 'opt', count: 10, strike: 10 }));
    expect(dilutedAt(m, 8).shares).toBe(100);
    expect(dilutedAt(m, 20).shares).toBeCloseTo(105, 9); // 10 × (1 − 10/20)
  });

  it('ערך למניה מתיישב עם מספר המניות', () => {
    // 110V − 100 = 2000 → V = 19.0909
    const s = solveDilution(model(ins({ name: 'opt', count: 10, strike: 10 })), 2000);
    expect(s.perShare).toBeCloseTo(2100 / 110, 4);
    expect(s.perShare * s.shares).toBeCloseTo(2000, 2);
  });

  it('מניות חסומות נספרות במלואן', () => {
    expect(solveDilution(model(ins({ name: 'rsu', type: 'rsu', count: 25 })), 2000).perShare).toBeCloseTo(16, 6);
  });

  it('אג"ח להמרה: מומר רק כשזה משתלם למחזיק, ואז החוב נמחק', () => {
    const conv = (strike: number) => model(ins({ name: 'cv', type: 'convertible', face: 300, strike, inDebt: true }));
    // מחיר המרה 15: 20 מניות חדשות, החוב חוזר להון → (2000 + 300) / 120
    const itm = solveDilution(conv(15), 2000);
    expect(itm.debtRemoved).toBe(300);
    expect(itm.perShare).toBeCloseTo(2300 / 120, 4);
    // מחיר המרה 25: הערך למניה 20, לא משתלם להמיר, נשאר חוב
    const otm = solveDilution(conv(25), 2000);
    expect(otm.debtRemoved).toBe(0);
    expect(otm.perShare).toBeCloseTo(20, 4);
  });

  it('הון שלילי: אין מימושים', () => {
    const s = solveDilution(model(ins({ name: 'opt', count: 10, strike: 1 })), -500);
    expect(s.shares).toBe(100);
    expect(s.perShare).toBe(-5);
  });

  it('הערכת השווי משתמשת במנוע כשיש מודל דילול', () => {
    const c = newCompany('T', 'T', 'ebitdaMultiple');
    c.base = { revenue: 1000, ebitda: 200, period: '' };
    c.market = { price: 10, dilutedShares: 100, asOf: '' };
    const plain = valueCompany(c).perShare; // 200 × 1.05 × 10 / 100 = 21
    expect(plain).toBeCloseTo(21, 6);
    c.dilutionModel = model(ins({ name: 'rsu', type: 'rsu', count: 5 }));
    const v = valueCompany(c);
    expect(v.perShare).toBeCloseTo(2100 / 105, 6);
    expect(v.dilution!.shares).toBeCloseTo(105, 6);
    expect(v.marginOfSafety).toBeCloseTo(1 - 10 / 20, 6);
  });

  it('דגלים: אג"ח בתוך הכסף ומכשירים חסרים', () => {
    const m = model(ins({ name: 'cv', type: 'convertible', face: 300, strike: 15, inDebt: true }));
    expect(dilutionFlags(m, 20, 0).some((f) => f.level === 'warn' && f.message.includes('בתוך הכסף'))).toBe(true);
    expect(dilutionFlags(m, 10, 0)[0].level).toBe('info');
    expect(dilutionFlags(model(), 10, 19.5).some((f) => f.message.includes('חסרים מכשירים'))).toBe(true);
  });
});
