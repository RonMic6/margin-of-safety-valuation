import { solveFor } from './implied';

// מעבדת הריבית דריבית: איך צמיחה ומרווחים מצטברים לאורך שנים, ומה זה אומר על המכפיל שאפשר לשלם היום.

export type Metric = 'ebitda' | 'ebit' | 'pe';

export interface LabInputs {
  revenue0: number;
  grossMargin0: number;
  opMargin0: number;
  daPct: number; // פחת והפחתות כשיעור מההכנסות
  interest: number; // הוצאות ריבית שנתיות, קבועות
  taxRate: number;
  years: number;
  growth: number; // צמיחת הכנסות שנתית
  grossMarginEnd: number;
  opMarginEnd: number;
  requiredReturn: number;
  exitMultiple: number;
  metric: Metric;
}

export interface LabRow {
  year: number;
  revenue: number;
  cogs: number;
  opex: number;
  ebit: number;
  ebitda: number;
  netIncome: number;
  metric: number;
}

/** תחזית שנה אחר שנה. המרווחים נעים בקו ישר מהיום אל היעד בשנה האחרונה. */
export function project(i: LabInputs): LabRow[] {
  const n = Math.max(1, Math.round(i.years));
  const rows: LabRow[] = [];
  for (let t = 0; t <= n; t++) {
    const k = t / n;
    const revenue = i.revenue0 * Math.pow(1 + i.growth, t);
    const gm = i.grossMargin0 + (i.grossMarginEnd - i.grossMargin0) * k;
    const om = i.opMargin0 + (i.opMarginEnd - i.opMargin0) * k;
    const ebit = revenue * om;
    const ebitda = ebit + revenue * i.daPct;
    const pretax = ebit - i.interest;
    const netIncome = pretax > 0 ? pretax * (1 - i.taxRate) : pretax;
    rows.push({
      year: t,
      revenue,
      cogs: revenue * (1 - gm),
      opex: revenue * (gm - om),
      ebit,
      ebitda,
      netIncome,
      metric: i.metric === 'ebitda' ? ebitda : i.metric === 'ebit' ? ebit : netIncome,
    });
  }
  return rows;
}

export interface LabResult {
  rows: LabRow[];
  m0: number;
  mN: number;
  exitValue: number; // שווי בסוף התקופה: המדד בשנה האחרונה × מכפיל היציאה
  presentValue: number; // אותו שווי, מהוון להיום בתשואה הנדרשת
  todayMultiple: number | null; // המכפיל שהשוק משלם היום
  justifiedMultiple: number | null; // המכפיל שאפשר לשלם היום ועדיין לקבל את התשואה הנדרשת
  growthFactor: number;
  marginFactor: number | null;
  discountFactor: number;
  expectedReturn: number | null; // תשואה שנתית לקונה בשווי השוק של היום
  parts: { growth: number; margin: number | null; multiple: number | null };
}

/**
 * marketValue הוא שווי הפעילות כשהמדד הוא EBITDA או EBIT, ושווי השוק כשהמדד הוא רווח נקי.
 * החישוב אינו כולל מזומן שמחולק או מצטבר בדרך, ולכן התשואה היא של שינוי השווי בלבד.
 */
export function labResult(i: LabInputs, marketValue: number): LabResult {
  const rows = project(i);
  const n = rows.length - 1;
  const first = rows[0];
  const last = rows[n];
  const m0 = first.metric;
  const mN = last.metric;
  const exitValue = mN * i.exitMultiple;
  const discountFactor = Math.pow(1 + i.requiredReturn, n);
  const presentValue = exitValue / discountFactor;
  const todayMultiple = m0 > 0 && marketValue > 0 ? marketValue / m0 : null;
  const marginFactor = m0 > 0 && mN > 0 ? mN / last.revenue / (m0 / first.revenue) : null;
  return {
    rows,
    m0,
    mN,
    exitValue,
    presentValue,
    todayMultiple,
    justifiedMultiple: m0 > 0 ? presentValue / m0 : null,
    growthFactor: Math.pow(1 + i.growth, n),
    marginFactor,
    discountFactor,
    expectedReturn: marketValue > 0 && exitValue > 0 ? Math.pow(exitValue / marketValue, 1 / n) - 1 : null,
    parts: {
      growth: i.growth,
      margin: marginFactor != null ? Math.pow(marginFactor, 1 / n) - 1 : null,
      multiple: todayMultiple != null && i.exitMultiple > 0 ? Math.pow(i.exitMultiple / todayMultiple, 1 / n) - 1 : null,
    },
  };
}

/** מה מגולם במחיר: צמיחת ההכנסות השנתית שנדרשת כדי ששווי השוק של היום יניב את התשואה הנדרשת. */
export function impliedGrowth(i: LabInputs, marketValue: number): number | null {
  if (!(marketValue > 0)) return null;
  return solveFor((g) => labResult({ ...i, growth: g }, marketValue).presentValue, marketValue, -0.5, 1);
}

/** מה מגולם במחיר, מהצד של המרווח: המרווח התפעולי בסוף התקופה שנדרש בצמיחה שהוזנה. */
export function impliedOpMargin(i: LabInputs, marketValue: number): number | null {
  if (!(marketValue > 0)) return null;
  return solveFor((m) => labResult({ ...i, opMarginEnd: m, grossMarginEnd: Math.max(i.grossMarginEnd, m) }, marketValue).presentValue, marketValue, -0.5, 0.95);
}
