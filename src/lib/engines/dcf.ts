export interface DcfInputs {
  baseRevenue: number;
  baseEbitda: number;
  years: number;
  revenueGrowth: number;
  targetEbitdaMargin: number;
  daPct: number;
  capexPct: number;
  nwcPct: number;
  taxRate: number;
  wacc: number;
  terminalGrowth: number;
}

export interface DcfRow {
  year: number;
  revenue: number;
  ebitda: number;
  tax: number;
  capex: number;
  deltaNwc: number;
  fcff: number;
  pv: number;
}

export interface DcfResult {
  ev: number;
  pvFlows: number;
  pvTerminal: number;
  rows: DcfRow[];
}

/**
 * תזרים חופשי לפירמה, היוון בסוף שנה.
 * המרווח נע ליניארית מהמרווח הנוכחי אל מרווח היעד בשנה האחרונה.
 * מחזיר ev = NaN כששיעור ההיוון אינו גבוה מהצמיחה הפרמננטית.
 */
export function runDcf(i: DcfInputs): DcfResult {
  const n = Math.max(1, Math.round(i.years));
  const startMargin = i.baseRevenue > 0 ? i.baseEbitda / i.baseRevenue : i.targetEbitdaMargin;
  const rows: DcfRow[] = [];
  let prevRevenue = i.baseRevenue;
  let pvFlows = 0;

  for (let t = 1; t <= n; t++) {
    const revenue = prevRevenue * (1 + i.revenueGrowth);
    const margin = startMargin + ((i.targetEbitdaMargin - startMargin) * t) / n;
    const ebitda = revenue * margin;
    const da = revenue * i.daPct;
    const tax = Math.max(0, i.taxRate * (ebitda - da));
    const capex = revenue * i.capexPct;
    const deltaNwc = i.nwcPct * (revenue - prevRevenue);
    const fcff = ebitda - tax - capex - deltaNwc;
    const pv = fcff / Math.pow(1 + i.wacc, t);
    rows.push({ year: t, revenue, ebitda, tax, capex, deltaNwc, fcff, pv });
    pvFlows += pv;
    prevRevenue = revenue;
  }

  if (!(i.wacc > i.terminalGrowth)) {
    return { ev: NaN, pvFlows, pvTerminal: NaN, rows };
  }
  const last = rows[n - 1];
  const terminal = (last.fcff * (1 + i.terminalGrowth)) / (i.wacc - i.terminalGrowth);
  const pvTerminal = terminal / Math.pow(1 + i.wacc, n);
  return { ev: pvFlows + pvTerminal, pvFlows, pvTerminal, rows };
}
