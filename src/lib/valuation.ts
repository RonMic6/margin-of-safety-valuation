import { buildBridge, type Bridge } from './bridge';
import { evAt } from './core';
import { DRIVER_META, ENGINE_DRIVERS } from './defaults';
import { type DilutionSolution, solveDilution } from './dilution';
import { runDcf, type DcfResult } from './engines/dcf';
import { runEbitdaMultiple } from './engines/ebitdaMultiple';
import { type UnitResult, runPerUnit } from './engines/perUnit';
import { runProjectNpv, type ProjectResult } from './engines/projectNpv';
import { convergenceReturn, marginOfSafety, solveFor } from './implied';
import type { CompanyData, DriverKey, ScenarioKey } from './types';

export type DriverValues = Partial<Record<DriverKey, number>>;

export interface Valuation {
  ev: number;
  bridge: Bridge;
  perShare: number;
  marginOfSafety: number | null;
  dcf?: DcfResult;
  projects?: ProjectResult[];
  forwardEbitda?: number;
  units?: UnitResult[];
  segments?: { id: string; name: string; ev: number; multiple: number | null }[];
  dilution?: DilutionSolution; // קיים כשהערך למניה חושב דרך מנוע הדילול
}

/** ערכי המניעים של תרחיש, עם אפשרות לדרוס מניעים בודדים. */
export function scenarioValues(data: CompanyData, scenario: ScenarioKey, overrides: DriverValues = {}): DriverValues {
  const out: DriverValues = {};
  for (const key of ENGINE_DRIVERS[data.engine]) {
    const d = data.drivers.find((x) => x.key === key);
    out[key] = d ? d.scenarios[scenario] : DRIVER_META[key].defaults[scenario];
  }
  return { ...out, ...overrides };
}

export function valueWith(data: CompanyData, v: DriverValues, uniformRate?: number): Valuation {
  let ev: number;
  let dcf: DcfResult | undefined;
  let projects: ProjectResult[] | undefined;
  let forwardEbitda: number | undefined;
  let units: UnitResult[] | undefined;
  let segments: Valuation['segments'];

  if (data.engine === 'dcf') {
    dcf = runDcf({
      baseRevenue: data.base.revenue,
      baseEbitda: data.base.ebitda,
      years: data.horizonYears,
      revenueGrowth: v.revenueGrowth ?? 0,
      targetEbitdaMargin: v.targetEbitdaMargin ?? 0,
      daPct: v.daPct ?? 0,
      capexPct: v.capexPct ?? 0,
      nwcPct: v.nwcPct ?? 0,
      taxRate: v.taxRate ?? 0,
      wacc: v.wacc ?? 0,
      terminalGrowth: v.terminalGrowth ?? 0,
    });
    ev = dcf.ev;
  } else if (data.engine === 'ebitdaMultiple') {
    const r = runEbitdaMultiple({
      baseEbitda: data.base.ebitda,
      ebitdaGrowth: v.ebitdaGrowth ?? 0,
      multiple: v.multiple ?? 0,
    });
    ev = r.ev;
    forwardEbitda = r.forwardEbitda;
  } else if (data.engine === 'sotp') {
    // כל מגזר מוערך באותה משוואה, עם הצמיחה, המרווח וההשקעות שלו; שיעור ההיוון משותף
    segments = (data.segmentModels ?? []).map((sg) => {
      const value = evAt(
        {
          revenue: sg.revenue, ebitda: sg.ebitda, daPct: sg.capexPct, capexPct: sg.capexPct, maintenancePct: sg.capexPct,
          taxRate: 0.21, years: data.horizonYears, requiredReturn: v.wacc ?? 0.1, terminalGrowth: v.terminalGrowth ?? 0.025,
        },
        sg.growth,
        sg.margin,
      );
      return { id: sg.id, name: sg.name, ev: value, multiple: sg.ebitda > 0 ? value / sg.ebitda : null };
    });
    ev = segments.reduce((x, r) => x + r.ev, 0);
  } else if (data.engine === 'perUnit') {
    const r = runPerUnit(data.capacity?.tiers ?? [], v.unitValueFactor ?? 1);
    ev = r.ev;
    units = r.tiers;
  } else {
    const r = runProjectNpv(data.projects, {
      cashFlowFactor: v.cashFlowFactor ?? 1,
      discountShift: v.discountShift ?? 0,
      uniformRate,
    });
    ev = r.ev;
    projects = r.projects;
  }

  const bridge = buildBridge(ev, data.valueMap, data.market.dilutedShares, data.materialityThreshold);
  // עם מודל דילול, מספר המניות אינו קבוע: הוא נקבע יחד עם הערך למניה
  const model = data.dilutionModel;
  const dilution = model && model.baseShares > 0 && Number.isFinite(bridge.equity) ? solveDilution(model, bridge.equity) : undefined;
  const perShare = dilution ? dilution.perShare : bridge.perShare;
  return {
    ev,
    bridge,
    perShare,
    dilution,
    marginOfSafety: marginOfSafety(perShare, data.market.price),
    dcf,
    projects,
    forwardEbitda,
    units,
    segments,
  };
}

export function valueCompany(data: CompanyData, scenario: ScenarioKey = 'base', overrides: DriverValues = {}): Valuation {
  return valueWith(data, scenarioValues(data, scenario, overrides));
}

/**
 * מה השוק מתמחר: ערך המניע שמשווה את הערך למניה למחיר השוק,
 * כששאר המניעים נשארים בתרחיש הבסיס. null אם אין פתרון בטווח.
 */
export function impliedDriver(data: CompanyData, key: DriverKey): number | null {
  const range = DRIVER_META[key].solveRange;
  const price = data.market.price;
  if (!range || !(price > 0) || !ENGINE_DRIVERS[data.engine].includes(key)) return null;
  const base = scenarioValues(data, 'base');
  let [lo, hi] = range;
  if (key === 'wacc') lo = Math.max(lo, (base.terminalGrowth ?? 0) + 0.001);
  return solveFor((x) => valueWith(data, { ...base, [key]: x }).perShare, price, lo, hi);
}

export interface ExpectedReturn {
  value: number | null;
  kind: 'impliedDiscount' | 'convergence';
}

/**
 * תשואה צפויה לקונה במחיר היום.
 * DCF ופרויקטים: שיעור ההיוון שבו ערך התזרימים שווה למחיר (IRR ברמת הפירמה).
 * מכפיל: תשואה שנתית אם המחיר מתכנס לערך בתוך convergenceYears.
 */
export function expectedReturn(data: CompanyData): ExpectedReturn {
  const price = data.market.price;
  const base = scenarioValues(data, 'base');
  if (data.engine === 'dcf' || data.engine === 'sotp') {
    return { kind: 'impliedDiscount', value: impliedDriver(data, 'wacc') };
  }
  if (data.engine === 'perUnit') {
    return { kind: 'convergence', value: convergenceReturn(valueWith(data, base).perShare, price, data.convergenceYears) };
  }
  if (data.engine === 'projectNpv') {
    if (!(price > 0)) return { kind: 'impliedDiscount', value: null };
    return {
      kind: 'impliedDiscount',
      value: solveFor((r) => valueWith(data, base, r).perShare, price, -0.5, 1),
    };
  }
  return {
    kind: 'convergence',
    value: convergenceReturn(valueWith(data, base).perShare, price, data.convergenceYears),
  };
}
