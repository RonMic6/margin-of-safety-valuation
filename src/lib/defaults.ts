import type { CompanyData, Driver, DriverKey, EngineKind, ScenarioKey } from './types';

export type DriverFormat = 'pct' | 'x' | 'num';

export interface DriverMeta {
  label: string;
  format: DriverFormat;
  defaults: Record<ScenarioKey, number>;
  /** טווח החיפוש לפתרון ההפוך; null = לא נפתר מול מחיר השוק */
  solveRange: [number, number] | null;
}

export const DRIVER_META: Record<DriverKey, DriverMeta> = {
  revenueGrowth: { label: 'צמיחת הכנסות שנתית', format: 'pct', defaults: { bear: 0.02, base: 0.05, bull: 0.08 }, solveRange: [-0.5, 1] },
  targetEbitdaMargin: { label: 'מרווח EBITDA בסוף התקופה', format: 'pct', defaults: { bear: 0.15, base: 0.2, bull: 0.25 }, solveRange: [-0.5, 0.95] },
  daPct: { label: 'פחת והפחתות (% מההכנסות)', format: 'pct', defaults: { bear: 0.04, base: 0.04, bull: 0.04 }, solveRange: null },
  capexPct: { label: 'השקעות הוניות (% מההכנסות)', format: 'pct', defaults: { bear: 0.05, base: 0.04, bull: 0.04 }, solveRange: null },
  nwcPct: { label: 'הון חוזר (% מגידול ההכנסות)', format: 'pct', defaults: { bear: 0.1, base: 0.1, bull: 0.1 }, solveRange: null },
  taxRate: { label: 'שיעור מס', format: 'pct', defaults: { bear: 0.23, base: 0.21, bull: 0.21 }, solveRange: null },
  wacc: { label: 'שיעור היוון (WACC)', format: 'pct', defaults: { bear: 0.1, base: 0.09, bull: 0.085 }, solveRange: [0.001, 0.6] },
  terminalGrowth: { label: 'צמיחה פרמננטית', format: 'pct', defaults: { bear: 0.02, base: 0.025, bull: 0.03 }, solveRange: null },
  ebitdaGrowth: { label: 'צמיחת EBITDA לשנה הבאה', format: 'pct', defaults: { bear: 0, base: 0.05, bull: 0.1 }, solveRange: [-0.95, 5] },
  multiple: { label: 'מכפיל EV/EBITDA', format: 'x', defaults: { bear: 8, base: 10, bull: 12 }, solveRange: [0, 200] },
  cashFlowFactor: { label: 'מקדם על תזרים הפרויקטים', format: 'x', defaults: { bear: 0.8, base: 1, bull: 1.15 }, solveRange: [0, 20] },
  unitValueFactor: { label: 'מקדם על השווי ליחידה', format: 'x', defaults: { bear: 0.75, base: 1, bull: 1.25 }, solveRange: [0, 50] },
  discountShift: { label: 'תוספת לשיעור ההיוון של הפרויקטים', format: 'pct', defaults: { bear: 0.02, base: 0, bull: -0.01 }, solveRange: [-0.05, 0.6] },
};

export const ENGINE_DRIVERS: Record<EngineKind, DriverKey[]> = {
  dcf: ['revenueGrowth', 'targetEbitdaMargin', 'daPct', 'capexPct', 'nwcPct', 'taxRate', 'wacc', 'terminalGrowth'],
  ebitdaMultiple: ['ebitdaGrowth', 'multiple'],
  projectNpv: ['cashFlowFactor', 'discountShift'],
  perUnit: ['unitValueFactor'],
  sotp: ['wacc', 'terminalGrowth'],
};

export const ENGINE_LABELS: Record<EngineKind, string> = {
  dcf: 'DCF — תזרים חופשי',
  ebitdaMultiple: 'מכפיל EBITDA',
  projectNpv: 'NPV לפרויקטים — סכום החלקים',
  perUnit: 'שווי ליחידת קיבולת',
  sotp: 'סכום מגזרים',
};

export const SCENARIO_LABELS: Record<ScenarioKey, string> = { bear: 'שמרני', base: 'בסיס', bull: 'אופטימי' };

export function newDriver(key: DriverKey): Driver {
  return {
    key,
    historical: null,
    management: null,
    managementType: null,
    managementQuote: '',
    scenarios: { ...DRIVER_META[key].defaults },
  };
}

/** מוודא שלכל מניעי המנוע הנבחר יש רשומה, בלי למחוק מניעים של מנועים אחרים. */
export function ensureDrivers(data: CompanyData): CompanyData {
  const have = new Set(data.drivers.map((d) => d.key));
  const missing = ENGINE_DRIVERS[data.engine].filter((k) => !have.has(k));
  return missing.length ? { ...data, drivers: [...data.drivers, ...missing.map(newDriver)] } : data;
}

export function newCompany(ticker: string, name: string, engine: EngineKind): CompanyData {
  return ensureDrivers({
    ticker: ticker.trim().toUpperCase(),
    name: name.trim(),
    engine,
    horizonYears: 5,
    convergenceYears: 3,
    materialityThreshold: 0.05,
    base: { revenue: 0, ebitda: 0, period: '' },
    market: { price: 0, dilutedShares: 0, asOf: '' },
    drivers: [],
    valueMap: [],
    projects: [],
    notes: '',
  });
}
