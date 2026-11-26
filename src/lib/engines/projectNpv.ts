import type { Project } from '../types';

export interface ProjectResult {
  id: string;
  name: string;
  npv: number; // 100% מהפרויקט, לפני הסתברות
  attributable: number; // חלק החברה, משוקלל בהסתברות
}

export interface ProjectOptions {
  cashFlowFactor?: number; // מכפיל על התזרים השנתי
  discountShift?: number; // תוספת לשיעור ההיוון של כל פרויקט
  uniformRate?: number; // אם ניתן — שיעור היוון אחד לכל הפרויקטים
}

/** NPV של פרויקט בודד: השקעה בפריסה שווה בתקופת ההקמה, ואז תזרים קבוע לאורך חיי הפרויקט. */
export function projectNpv(p: Project, o: ProjectOptions = {}): number {
  const rate = o.uniformRate ?? p.discountRate + (o.discountShift ?? 0);
  const build = Math.max(0, Math.round(p.buildYears));
  const life = Math.max(0, Math.round(p.lifeYears));
  const cf = p.annualCashFlow * (o.cashFlowFactor ?? 1);
  let npv = 0;
  for (let t = 1; t <= build; t++) npv -= p.capex / build / Math.pow(1 + rate, t);
  for (let t = build + 1; t <= build + life; t++) npv += cf / Math.pow(1 + rate, t);
  return npv;
}

/** סכום החלקים: חלק החברה בכל פרויקט, משוקלל בהסתברות למימוש. */
export function runProjectNpv(
  projects: Project[],
  o: ProjectOptions = {},
): { ev: number; projects: ProjectResult[] } {
  const results = projects.map((p) => {
    const npv = projectNpv(p, o);
    return { id: p.id, name: p.name, npv, attributable: npv * p.ownership * p.probability };
  });
  return { ev: results.reduce((s, r) => s + r.attributable, 0), projects: results };
}
