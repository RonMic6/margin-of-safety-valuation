import { describe, expect, it } from 'vitest';
import { buildBridge } from './bridge';
import { newCompany } from './defaults';
import { runDcf } from './engines/dcf';
import { runEbitdaMultiple } from './engines/ebitdaMultiple';
import { projectNpv, runProjectNpv } from './engines/projectNpv';
import { convergenceReturn, marginOfSafety, solveFor } from './implied';
import type { CompanyData, Project, ValueMapItem } from './types';
import { expectedReturn, impliedDriver, valueCompany } from './valuation';

const item = (category: ValueMapItem['category'], value: number, basis: ValueMapItem['basis'] = 'market'): ValueMapItem => ({
  id: category + value,
  category,
  name: category,
  bookValue: value,
  value,
  basis,
  note: '',
});

describe('DCF', () => {
  it('מתאים לחישוב ידני פשוט', () => {
    // הכנסות 1,100 ו‑1,210; תזרים = EBITDA = 220 ו‑242; ערך נוכחי 200 + 200; ערך סופי 2,420 → 2,000
    const r = runDcf({
      baseRevenue: 1000, baseEbitda: 200, years: 2, revenueGrowth: 0.1, targetEbitdaMargin: 0.2,
      daPct: 0, capexPct: 0, nwcPct: 0, taxRate: 0, wacc: 0.1, terminalGrowth: 0,
    });
    expect(r.pvFlows).toBeCloseTo(400, 6);
    expect(r.pvTerminal).toBeCloseTo(2000, 6);
    expect(r.ev).toBeCloseTo(2400, 6);
  });

  it('מחשב מס, השקעות והון חוזר', () => {
    // EBITDA 220, פחת 55, מס 41.25, השקעות 44, הון חוזר 10 → 124.75
    const r = runDcf({
      baseRevenue: 1000, baseEbitda: 200, years: 1, revenueGrowth: 0.1, targetEbitdaMargin: 0.2,
      daPct: 0.05, capexPct: 0.04, nwcPct: 0.1, taxRate: 0.25, wacc: 0.1, terminalGrowth: 0.02,
    });
    expect(r.rows[0].fcff).toBeCloseTo(124.75, 6);
  });

  it('מחזיר NaN כששיעור ההיוון אינו גבוה מהצמיחה הפרמננטית', () => {
    const r = runDcf({
      baseRevenue: 1000, baseEbitda: 200, years: 3, revenueGrowth: 0.05, targetEbitdaMargin: 0.2,
      daPct: 0, capexPct: 0, nwcPct: 0, taxRate: 0, wacc: 0.03, terminalGrowth: 0.03,
    });
    expect(r.ev).toBeNaN();
  });
});

describe('מכפיל ופרויקטים', () => {
  it('מכפיל EBITDA', () => {
    expect(runEbitdaMultiple({ baseEbitda: 200, ebitdaGrowth: 0.05, multiple: 10 }).ev).toBeCloseTo(2100, 6);
  });

  it('NPV לפרויקט מול חישוב ידני', () => {
    const p: Project = {
      id: 'p', name: 'p', ownership: 0.5, probability: 0.8, capex: 100, buildYears: 1,
      annualCashFlow: 60, lifeYears: 2, discountRate: 0.1,
    };
    const expected = -100 / 1.1 + 60 / 1.21 + 60 / 1.331;
    expect(projectNpv(p)).toBeCloseTo(expected, 9);
    expect(runProjectNpv([p]).ev).toBeCloseTo(expected * 0.4, 9);
  });
});

describe('גשר לבעלי המניות', () => {
  it('מוסיף כלולות ונכסים, מפחית התחייבויות, ולא סופר פעילות מאוחדת פעמיים', () => {
    const b = buildBridge(
      2400,
      [item('equityMethod', 300), item('nonOperating', 100), item('liability', 800), item('consolidated', 999)],
      100,
    );
    expect(b.equity).toBe(2000);
    expect(b.perShare).toBe(20);
  });

  it('מתריע על כלולה בלי שווי ועל פריט מהותי בערך בספרים', () => {
    const b = buildBridge(1000, [item('equityMethod', 0), item('nonOperating', 400, 'book'), item('liability', 100)], 10);
    expect(b.warnings.filter((w) => w.level === 'warn')).toHaveLength(2);
  });
});

describe('ציפיות השוק ותשואה', () => {
  const company = (): CompanyData => {
    const c = newCompany('TEST', 'Test', 'dcf');
    c.base = { revenue: 1000, ebitda: 200, period: 'FY' };
    c.valueMap = [item('liability', 500)];
    c.market = { price: 0, dilutedShares: 100, asOf: '' };
    return c;
  };

  it('פתרון הפוך מחזיר את ההנחה המקורית כשהמחיר שווה לערך', () => {
    const c = company();
    c.market.price = valueCompany(c).perShare;
    expect(impliedDriver(c, 'revenueGrowth')).toBeCloseTo(0.05, 6);
    expect(impliedDriver(c, 'targetEbitdaMargin')).toBeCloseTo(0.2, 6);
    expect(expectedReturn(c).value).toBeCloseTo(0.09, 6);
  });

  it('מחיר נמוך מהערך מגלם צמיחה נמוכה יותר ותשואה גבוהה יותר', () => {
    const c = company();
    const value = valueCompany(c).perShare;
    c.market.price = value * 0.7;
    expect(impliedDriver(c, 'revenueGrowth')!).toBeLessThan(0.05);
    expect(expectedReturn(c).value!).toBeGreaterThan(0.09);
    expect(valueCompany(c).marginOfSafety).toBeCloseTo(0.3, 9);
  });

  it('פונקציות עזר', () => {
    expect(solveFor((x) => x * x, 9, 0, 10)).toBeCloseTo(3, 9);
    expect(solveFor((x) => x, 20, 0, 10)).toBeNull();
    expect(marginOfSafety(100, 130)).toBeCloseTo(-0.3, 9);
    expect(convergenceReturn(121, 100, 2)).toBeCloseTo(0.1, 9);
  });
});

describe('שווי ליחידת קיבולת', () => {
  it('מסכם שכבות לפי יחידות, שווי ליחידה והסתברות, והשוק מגלם מקדם על השווי ליחידה', () => {
    const c = newCompany('MW', 'MW', 'perUnit');
    c.capacity = {
      unit: 'MW',
      tiers: [
        { id: 'a', name: 'פעיל', units: 500, valuePerUnit: 6, probability: 1 },
        { id: 'b', name: 'בצנרת', units: 1000, valuePerUnit: 4, probability: 0.5 },
      ],
    };
    c.valueMap = [item('liability', 1000)];
    c.market = { price: 0, dilutedShares: 100, asOf: '' };
    const v = valueCompany(c);
    expect(v.ev).toBe(5000); // 500×6 + 1000×4×0.5
    expect(v.perShare).toBe(40);
    expect(valueCompany(c, 'bear').ev).toBe(3750);
    c.market.price = 90; // שווי הון 9,000 → שווי פעילות 10,000 → פי 2 מהשווי ליחידה שהנחתי
    expect(impliedDriver(c, 'unitValueFactor')).toBeCloseTo(2, 6);
  });
});
