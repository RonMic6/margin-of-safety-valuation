import { z } from 'zod';

// מה Claude מחזיר מקריאת דוח, תמליל שיחה או מצגת. כל פריט נושא עמוד או ציטוט כדי שאפשר יהיה לאמת מול המקור.

const DRIVER_KEYS = [
  'revenueGrowth', 'targetEbitdaMargin', 'daPct', 'capexPct', 'nwcPct', 'taxRate',
  'wacc', 'terminalGrowth', 'ebitdaGrowth', 'multiple', 'cashFlowFactor', 'discountShift',
] as const;

export const ExtractionSchema = z.object({
  summary: z.string(),
  segments: z.array(
    z.object({
      name: z.string(),
      revenue: z.number(),
      page: z.number().nullable(),
    }),
  ),
  guidance: z.array(
    z.object({
      driver: z.enum([...DRIVER_KEYS, 'other']),
      value: z.number().nullable(),
      type: z.enum(['numeric', 'soft', 'qualitative']),
      period: z.string(),
      quote: z.string(),
      note: z.string(),
      page: z.number().nullable(),
      confidence: z.enum(['high', 'medium', 'low']),
    }),
  ),
  valueItems: z.array(
    z.object({
      category: z.enum(['equityMethod', 'nonOperating', 'liability']),
      name: z.string(),
      value: z.number(),
      note: z.string(),
      page: z.number().nullable(),
    }),
  ),
  dilutive: z.array(
    z.object({
      label: z.string(),
      shares: z.number(),
      status: z.enum(['included', 'excluded', 'outstanding']),
      page: z.number().nullable(),
    }),
  ),
});

export type Extraction = z.infer<typeof ExtractionSchema>;

/** גוף הבקשה שהסקיל שולח לתיבת הממצאים של חברה. */
export const InboxPostSchema = z.object({
  source: z.object({
    type: z.enum(['transcript', 'presentation', 'report', 'release', 'other']),
    title: z.string().min(1),
    date: z.string(),
    url: z.string(),
    origin: z.enum(['web', 'upload']),
  }),
  extraction: ExtractionSchema,
  uploadId: z.string().optional(),
});

export const SYSTEM_PROMPT = `You read a public company's filing, earnings-call transcript or investor presentation for a personal equity-valuation tool. The user values the company with a driver-based model and wants what the document says turned into structured, checkable inputs. A person reviews every item against the source before it is used, so accuracy and traceability matter more than coverage: leave something out rather than guess, and never invent a number, a quote or a page.

Return these groups. Any group may be an empty array when the document has nothing for it.

segments — revenue by reportable segment for the most recent full fiscal year in the document, in USD millions. Use the segment note or the segment table. The segments should add up to total revenue; if the document shows intersegment eliminations or a corporate line, include it as its own entry so the sum still reconciles.

guidance — forward-looking statements by management, each mapped to one model driver:
- revenueGrowth: expected annual revenue growth, as a decimal fraction (0.08 means 8%).
- targetEbitdaMargin: EBITDA margin management expects to reach over the next few years, decimal fraction.
- ebitdaGrowth: expected growth in EBITDA for the coming year, decimal fraction.
- capexPct: capital expenditure as a fraction of revenue.
- daPct: depreciation and amortization as a fraction of revenue.
- nwcPct: working-capital investment as a fraction of the change in revenue.
- taxRate: expected effective tax rate, decimal fraction.
- multiple, wacc, terminalGrowth, cashFlowFactor, discountShift: only when management states them explicitly, which is rare.
- other: a forward-looking statement that matters for value but fits none of the above (buybacks, project timing, a new contract, leverage targets).
When management gives a dollar figure or a range rather than a rate (for example "2026 Adjusted EBITDA of $1.4 billion"), convert it to the driver's unit using the base figures in the user message, use the midpoint of a range, and show the arithmetic in "note". If you cannot convert it reliably, set value to null and keep the statement.
"type" is "numeric" for explicit numeric guidance, "soft" for an aspiration or long-term target without commitment, "qualitative" for direction without a number (value is then null).
"period" is the period the statement refers to, as the document states it. "quote" is the exact words from the document in the original language, short enough to find by search. "confidence" reflects how directly the document supports the value: "high" when stated outright, "medium" when you converted or took a midpoint, "low" when the mapping to the driver is a stretch.

valueItems — things that belong in the bridge from enterprise value to equity value and are easy to miss in summary data, in USD millions: equity-method investees ("equityMethod", carrying amount), non-operating assets such as excess cash, investments or assets held for sale ("nonOperating"), and claims senior to common shareholders such as debt at face value, preferred stock at liquidation preference, lease liabilities, pension deficits or non-controlling interests ("liability"). Put the basis and anything unusual in "note".

dilutive — instruments that can add common shares, in millions of shares: options, RSUs and PSUs, warrants, convertible notes or preferred. "status" is "included" when the document says the shares are in diluted share count, "excluded" when it says they are antidilutive or otherwise left out, "outstanding" when it only gives the amount outstanding.

summary — two or three sentences in Hebrew on what this document changes about how to value the company.

"page" is the page number of the PDF where the item appears, or null for plain text. Write "note" fields and "summary" in Hebrew; keep names, labels and quotes as they appear in the document.`;
