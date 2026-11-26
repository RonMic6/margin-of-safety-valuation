import { z } from 'zod';
import { appearsIn } from './evidence';

// מבנה הנתונים של הערכה בשיטת סכום הדילים, כפי שהוא נשמר לחברה: המודל עצמו, ולצידו מאיפה הגיע כל קלט.

const debt = z.object({
  amount: z.number().min(0),
  drawn: z.number().min(0),
  rate: z.number().min(0).max(0.4),
  amortYears: z.number().min(0).max(40),
  nonRecourse: z.boolean(),
});

const common = {
  id: z.string().min(1),
  name: z.string().min(1),
  customer: z.string(),
  status: z.enum(['signedFunded', 'signedUnfunded', 'pipeline']),
  investmentGrade: z.boolean(),
  mwIT: z.number().positive(),
  pue: z.number().min(1).max(2.5).nullable(),
  termYears: z.number().min(0.25).max(40),
  startInYears: z.number().min(0).max(15),
  delivered: z.boolean(),
  capexTotal: z.number().min(0),
  capexSpent: z.number().min(0),
  taxRate: z.number().min(0).max(0.6).nullable(),
  discountRate: z.number().min(0.01).max(0.5).nullable(),
  ownership: z.number().min(0).max(1),
  debt: debt.nullable(),
  growthRate: z.number().min(0.01).max(0.5).nullable().optional(),
  renewYears: z.number().min(0).max(30).optional(),
  renewPricePct: z.number().min(0).max(2).optional(),
  probability: z.number().min(0).max(1).optional(),
  capexInYears: z.number().min(0).max(20).optional(),
};

const gpu = z.object({
  ...common,
  kind: z.literal('gpu'),
  revPerMwIT: z.number().min(0),
  prepayPct: z.number().min(0).max(1),
  prepayReceived: z.boolean(),
  prepayCreditAfterYears: z.number().min(0).max(40),
  opexPct: z.number().min(0).max(1).nullable(),
  hostingPerMwIT: z.number().min(0).nullable(),
  residualPct: z.number().min(0).max(1).nullable(),
});

const colo = z.object({
  ...common,
  kind: z.literal('colo'),
  rentPerMwIT: z.number().min(0),
  noiMargin: z.number().min(0).max(1).nullable(),
  escalator: z.number().min(-0.1).max(0.2),
  maintCapexPct: z.number().min(0).max(0.5).nullable(),
});

const named = z.object({ name: z.string(), value: z.number(), note: z.string().optional() });

export const DealModelSchema = z.object({
  asOf: z.string(),
  boxes: z.array(z.discriminatedUnion('kind', [gpu, colo])).max(60),
  cash: z.number(),
  unassignedDebt: z.array(named),
  overheadAnnual: z.number().min(0),
  otherAssets: z.array(named),
  otherLiabilities: z.array(named),
  sharesDiluted: z.number().positive(),
  buildYears: z.number().min(0).max(10),
  debtMaturitiesInBuild: z.number().min(0),
  sites: z.array(z.object({ name: z.string(), approvedMwGross: z.number().min(0) })),
  totalDebtOnBalanceSheet: z.number().nullable(),
  committedUndrawnDebt: z.number().min(0).optional(),
  simple: z.object({ revPerMw: z.number().min(0).max(200), opexPerMw: z.number().min(0).max(200), capexPerMw: z.number().min(0).max(500), termYears: z.number().min(1).max(30), prepayPerMw: z.number().min(0).max(500), rate: z.number().min(0.01).max(0.5), cap: z.number().min(0.02).max(0.3), unsignedGpuMw: z.number().min(0).max(100000), residualPct: z.number().min(0).max(1) }).partial().optional(),
  growth: z
    .object({
      discountRate: z.number().min(0.01).max(0.5).nullable(),
      colo: z.object({ exitCap: z.number().min(0.01).max(0.3), reletPct: z.number().min(0).max(2), retrofitPerMwIT: z.number().min(0), extProb: z.number().min(0).max(1), extYears: z.number().min(0).max(30) }).nullable(),
      future: z.object({ mwPerYear: z.number().min(0), firstYear: z.number().min(1).max(20), years: z.number().min(0).max(20), revPerMwIT: z.number().min(0), capexPerMwIT: z.number().min(0), termYears: z.number().min(1).max(30), renewYears: z.number().min(0).max(20), renewPricePct: z.number().min(0).max(2), opexPerMwIT: z.number().min(0) }).nullable(),
      software: z.object({ arr: z.number().min(0), growth: z.number().min(-0.5).max(3), years: z.number().min(0).max(20), margin: z.number().min(0).max(1), terminalGrowth: z.number().min(-0.05).max(0.08) }).nullable(),
      overheadPctOfRevenue: z.number().min(0).max(0.6).nullable(),
    })
    .optional(),
});

/** מאיפה הגיע קלט: עובדה מדיווח או חוזה, הנחיה מההנהלה, או הערכה. עובדה והנחיה חייבות ציטוט שמכיל את המספר. */
export const DealSourceSchema = z.object({
  boxId: z.string().optional(), // חסר: קלט ברמת החברה (מזומן, חוב, מטה, מניות)
  field: z.string(),
  value: z.number().nullable().optional(),
  tag: z.enum(['fact', 'guidance', 'estimate']),
  quote: z.string().optional(),
  url: z.string().optional(),
  note: z.string().optional(),
  // import: הקלט יובא מלוח המעקב של המשתמש, שם הוא כבר תויג ואומת; הוא לא נבדק שוב מול ציטוט
  origin: z.enum(['import']).optional(),
});

export const DealPayloadSchema = z.object({
  model: DealModelSchema,
  sources: z.array(DealSourceSchema).max(400).default([]),
  missing: z.array(z.string()).max(60).default([]),
  summary: z.string().default(''),
});

export type DealPayload = z.infer<typeof DealPayloadSchema>;
export type DealSource = z.infer<typeof DealSourceSchema>;

/**
 * בדיקת התיוג בקוד: קלט שסומן כעובדה או כהנחיה חייב ציטוט שהמספר שלו מופיע בו. מה שלא עומד בזה מורד לדרגת הערכה,
 * כדי שהרצפה (שנבנית מעובדות) לא תישען על מספר שאין לו מקור.
 */
export function verifyTags(sources: DealSource[]): { sources: DealSource[]; downgraded: string[] } {
  const downgraded: string[] = [];
  const out = sources.map((s) => {
    if (s.tag === 'estimate' || s.origin === 'import') return s;
    const ok = !!s.quote && (s.value == null || appearsIn(s.value, s.quote));
    if (ok) return s;
    downgraded.push(`${s.boxId ? s.boxId + ': ' : ''}${s.field}${s.value != null ? ` (${s.value})` : ''}`);
    return { ...s, tag: 'estimate' as const, note: `${s.note ? s.note + ' ' : ''}סומן כ${s.tag === 'fact' ? 'עובדה' : 'הנחיה'} אבל המספר לא נמצא בציטוט, ולכן מוצג כהערכה.` };
  });
  return { sources: out, downgraded };
}
