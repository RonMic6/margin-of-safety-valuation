# Margin of Safety: valuation workbench

A personal, local-first web app for valuing US-listed companies, built mainly for bitcoin miners and data-center operators moving into AI/HPC hosting. It pulls fundamentals from SEC filings and has an LLM (Claude Opus) produce a strict **sum-of-the-parts (SOTP)** valuation. The app then validates, stores and visualizes that valuation, and lets the owner adjust any assumption and see the per-share value recompute.

> This is an analysis tool, not investment advice.

## Architecture

```
SEC EDGAR (10-K / 10-Q / XBRL companyfacts)  ──►  ingestion & normalization (src/lib/sec.ts, xbrl.ts, statements.ts)
Market quotes (refreshed every 15 min in market hours)  ──►  src/lib/quote.ts, autorefresh.ts
                         │
                         ▼
   Run queue (single worker)  ──►  claude -p --model opus  (prompt: src/lib/agent.ts)
                         │
                         ▼
   Strict SOTP JSON  ──►  Zod validation + reconciliation (src/lib/opusValuation.ts)
                         │
                         ▼
   SQLite (node:sqlite)  ──►  Next.js UI: bridge table, sensitivity matrices,
                              MW unit economics panel, dilution, filings
```

| Layer | Tech |
|---|---|
| Framework | Next.js 16 (App Router, Turbopack), React 19 |
| Language | TypeScript |
| Validation | Zod 4: every LLM response is parsed against a schema before it is stored |
| Storage | SQLite through Node's built-in `node:sqlite`; one JSON document per company plus a `settings` table |
| Data sources | SEC EDGAR filings and XBRL facts; market price feed |
| Tests | Vitest |

### Valuation model

Every valuation is a list of **components** that add up to equity value. Dividing by the fully diluted share count gives a low, base and high value per share.

- **Groups:** `signed` (contracted capacity), `unsigned` (pipeline, each with a probability), `balance` (cash, debt, other claims) and `other`.
- **Calculation chains:** each component has a `calc` array. Starting from the first step, each step applies `= × ÷ + −` to the running result. Every number carries a `tag` (`fact` / `guidance` / `estimate`), a `why` and a source `url`, so no figure in the UI lacks an explanation.
- **Step roles:** steps can be marked `probability`, `cap` or `unit`, so the UI knows which numbers the owner may override and how a change propagates.
- **MW unit economics** (`unit`): the net value per megawatt that prices the pipeline.
  - `lease` (colocation / HPC lease): `NOI / capRate − capex`.
  - `gpu` (owner-operated GPU cloud): the present value of a contract term, using the annuity factor `A = (1 − (1+r)^−n) / r`. It includes customer prepayment, a renewal term and GPU/data-center residual values.
  - When an input is edited, pipeline lines scale by `f(edited) / f(default)`.
- **Fully diluted shares** (`sharesCalc`): basic shares plus convertibles, warrants, options and RSUs, as a chain that sums to `shares`.
- **Reconciliation:** the sum of components divided by shares is checked against the declared base value per share.

### Owner overrides

Overrides are stored next to the model output and never replace it, so the UI always shows the original value and the adjusted one, plus a breakdown of how much each kind of change contributes.

- A probability for each pipeline project.
- An edited value for any calc step, the share count, or the MW inputs.
- A global pipeline cap rate that applies to all lease-type companies. A company's own cap rate takes precedence.

## Example valuation JSON

A fictional company, shown in condensed form. Values are in $M; shares are in millions.

```json
{
  "method": "Sum of the parts: contracted leases + risked pipeline + net cash",
  "price": 9.40,
  "shares": 200,
  "sharesCalc": [
    { "label": "Basic shares outstanding", "op": "=", "value": 180, "unit": "M", "tag": "fact", "why": "Latest 10-Q cover page", "url": "https://www.sec.gov/..." },
    { "label": "Convertible notes, if-converted", "op": "+", "value": 12, "unit": "M", "tag": "fact", "why": "Debt note, conversion rate x principal" },
    { "label": "Options and RSUs (treasury method)", "op": "+", "value": 8, "unit": "M", "tag": "estimate", "why": "Equity compensation note" }
  ],
  "unit": {
    "kind": "lease",
    "inputs": [
      { "key": "noi", "label": "NOI per MW per year", "value": 1.4, "unit": "$M", "tag": "guidance", "why": "Management target for new leases" },
      { "key": "capRate", "label": "Cap rate", "value": 0.085, "unit": "%", "tag": "estimate", "why": "Comparable data-center REIT transactions" },
      { "key": "capex", "label": "Build cost per MW", "value": 10.5, "unit": "$M", "tag": "guidance", "why": "Latest earnings call" }
    ]
  },
  "perShare": { "low": 8.10, "base": 12.00, "high": 15.60 },
  "components": [
    {
      "name": "Contracted HPC lease (signed)",
      "group": "signed",
      "mw": 120,
      "value": 1800,
      "calc": [
        { "label": "Annual NOI", "op": "=", "value": 160, "unit": "$M", "tag": "fact", "why": "Lease terms disclosed in 8-K" },
        { "label": "Cap rate", "op": "÷", "value": 0.085, "unit": "%", "role": "cap", "tag": "estimate" },
        { "label": "Remaining capex", "op": "−", "value": 82, "unit": "$M", "tag": "guidance" }
      ]
    },
    {
      "name": "Pipeline site (unsigned)",
      "group": "unsigned",
      "mw": 300,
      "probability": 0.5,
      "value": 900,
      "calc": [
        { "label": "Capacity", "op": "=", "value": 300, "unit": "MW", "tag": "fact" },
        { "label": "Net value per MW", "op": "×", "value": 6.0, "unit": "$M", "role": "unit", "tag": "estimate" },
        { "label": "Probability of signing", "op": "×", "value": 0.5, "unit": "%", "role": "probability", "tag": "estimate" }
      ]
    },
    { "name": "Cash", "group": "balance", "value": 300, "calc": [{ "label": "Cash and equivalents", "op": "=", "value": 300, "unit": "$M", "tag": "fact" }] },
    { "name": "Debt", "group": "balance", "value": -600, "calc": [{ "label": "Total debt", "op": "=", "value": -600, "unit": "$M", "tag": "fact" }] }
  ]
}
```

Check: (1800 + 900 + 300 − 600) / 200 = **$12.00** per share.

## Running locally

Requirements: Node.js 22+ and the [Claude Code CLI](https://claude.com/claude-code), logged in. The CLI runs the valuation step.

```bash
npm install
npm run dev     # http://localhost:3000
npm test
```

Optional environment variables go in `.env.local`, which is not committed:

| Variable | Purpose |
|---|---|
| `ANTHROPIC_API_KEY` | AI extraction from filings, transcripts and presentations |
| `EXTRACT_MODEL` | Model for extraction (default `claude-opus-5-5`) |
| `SEC_USER_AGENT` | The SEC asks automated clients to identify themselves, e.g. `AppName contact@example.com` |

The database and run outputs are created under `data/`, which is git-ignored.
