import { describe, expect, it } from 'vitest';
import { type CoreModel, evAt, revenueAfter } from './core';

const m: CoreModel = { revenue: 1000, ebitda: 300, daPct: 0.05, capexPct: 0.05, maintenancePct: 0.05, taxRate: 0.21, years: 10, requiredReturn: 0.1, terminalGrowth: 0.025 };

describe('מסלול צמיחה שנה אחר שנה', () => {
  it('ההכנסות נבנות לפי המסלול, ואחריו לפי הצמיחה הרגילה', () => {
    const p = { ...m, growthPath: [0.8, 0.3, 0.2] };
    expect(revenueAfter(p, 0.1, 1)).toBeCloseTo(1800);
    expect(revenueAfter(p, 0.1, 3)).toBeCloseTo(1000 * 1.8 * 1.3 * 1.2);
    expect(revenueAfter(p, 0.1, 5)).toBeCloseTo(1000 * 1.8 * 1.3 * 1.2 * 1.1 * 1.1);
    expect(revenueAfter(p, 0.1, 0.5)).toBeCloseTo(1000 * Math.sqrt(1.8));
  });

  it('מסלול ריק או שווה לצמיחה הרגילה לא משנה את השווי', () => {
    expect(evAt({ ...m, growthPath: [] }, 0.1, 0.3)).toBeCloseTo(evAt(m, 0.1, 0.3));
    expect(evAt({ ...m, growthPath: [0.1, 0.1] }, 0.1, 0.3)).toBeCloseTo(evAt(m, 0.1, 0.3));
  });

  it('שנה אחת של 80% שווה הרבה פחות מ‑80% לאורך כל התקופה', () => {
    const oneYear = evAt({ ...m, growthPath: [0.8] }, 0.1, 0.3);
    expect(oneYear).toBeGreaterThan(evAt(m, 0.1, 0.3));
    expect(oneYear).toBeLessThan(evAt(m, 0.8, 0.3) / 20);
  });
});

describe('מסלול השקעות', () => {
  const build: CoreModel = { ...m, capexPct: 0.8, daPct: 0.14, maintenancePct: 0.14 };
  it('בלי מסלול, התוצאה זהה לקודם', () => {
    expect(evAt({ ...build, capexPctPath: [] }, 0.2, 0.4)).toBeCloseTo(evAt(build, 0.2, 0.4));
  });
  it('השקעות שיורדות מהר שוות הרבה יותר מהשקעות שנשארות גבוהות עשור', () => {
    const fast = evAt({ ...build, capexPctPath: [0.8, 0.5, 0.3, 0.2] }, 0.2, 0.4);
    expect(fast).toBeGreaterThan(evAt(build, 0.2, 0.4) * 1.3);
  });
});

describe('מדד רווח שהוא אחרי פחת', () => {
  it('כשהמדד הוא רווח תפעולי, הפחת מוחזר והשווי גבוה יותר מאשר אם אותו מספר היה EBITDA', () => {
    const b: CoreModel = { ...m, ebitda: 250, daPct: 0.15, capexPct: 0.15, maintenancePct: 0.15 };
    const asEbitda = evAt(b, 0.05, 0.25);
    const asOperating = evAt({ ...b, profitAfterDa: true }, 0.05, 0.25);
    expect(asOperating).toBeGreaterThan(asEbitda * 1.5);
  });
});
