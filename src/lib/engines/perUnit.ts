import type { CapacityTier } from '../types';

export interface UnitResult {
  id: string;
  name: string;
  units: number;
  value: number; // אחרי הסתברות ומקדם התרחיש
}

/**
 * שווי לפי יחידת קיבולת: לכל שכבה (פעיל, בהקמה, בצנרת) יש מספר יחידות, שווי ליחידה והסתברות.
 * מתאים לחברות שהנכס שלהן הוא הקיבולת עצמה: מגה‑ואט, חדרים, מנויים, חביות.
 */
export function runPerUnit(tiers: CapacityTier[], factor = 1): { ev: number; tiers: UnitResult[] } {
  const results = tiers.map((t) => ({ id: t.id, name: t.name, units: t.units, value: t.units * t.valuePerUnit * t.probability * factor }));
  return { ev: results.reduce((s, r) => s + r.value, 0), tiers: results };
}
