@AGENTS.md

# Design rules: "מרווח ביטחון"

The owner is a non-technical Hebrew speaker who reads this site on a desktop and on an iPhone. He wants it to look calm, precise and native, like a good iOS finance app (Stocks, Wallet, Settings), not like a generic AI-made dashboard. Apply these rules to every UI change. When you touch an existing screen, bring the part you touched in line with them. Do not restyle screens you were not asked to touch.

## 1. Principles
- **Content first.** Numbers and the reasoning behind them are the product. Chrome (borders, backgrounds, ornaments) must recede.
- **One clear focal point per screen.** For a company page it is value per share vs. price, i.e. the margin of safety.
- **Visual over forms.** Show a figure, bar or list row, and edit it in place. Avoid walls of inputs and dense generic tables.
- **Every number is verifiable.** Any number shown can be tapped or clicked to see where it came from (calc step, why, source URL). Never show a number without that path.
- **Quiet motion.** Motion explains a change (a value counting up, a row flashing after an edit). It is never decoration.

## 2. Banned (the "AI look")
- Gradients of any kind on backgrounds, buttons, cards, bars or text, and purple/violet above all. The only exception is the half-filled circle in the logo.
- Emoji used as icons or bullets. Use simple inline SVG icons (1.5–2px stroke, `currentColor`) or plain text.
- Generic card grids, where every block is a rounded box with a shadow and a big icon on top. Group with iOS-style inset lists and section headers instead.
- Glassmorphism stacks, neon glows, drop shadows larger than the 8px blur used on raised surfaces, and borders in accent colors.
- Marketing phrasing in the UI ("Unlock insights", "Powered by AI"). Labels are short and literal, in Hebrew.
- New colors, font sizes or spacings invented inline. Use the tokens below.
- New UI libraries (Tailwind, Konsta, MUI, shadcn and so on). The site uses its own CSS in `src/app/*.css`.

## 3. Color (light, apple.com-style, is the current theme)
The CSS is layered: `globals.css` → `terminal.css` → `mono.css` → `list.css` → `apple.css`, and the last file wins. The live tokens are in `src/app/apple.css :root`: light background `#f5f5f7`, white surfaces, near-black ink, one blue accent. Never hard-code hex in components. Add new styles to `apple.css`.
A dark mode is wanted later, following the system setting. When it is built, add it as a second token set under `@media (prefers-color-scheme: dark)` in `apple.css`, using iOS dark system colors. Do not invert colors automatically.

| Role | Token |
|---|---|
| Page background | `--bg` |
| Grouped surface (list group, sheet) | `--surface`, raised: `--surface-2` |
| Primary text | `--ink` |
| Secondary text, labels, units | `--muted` |
| Hairlines and separators | `--line` |
| Interactive (links, selected chip, focus) | `--accent`, one accent per screen |
| Up / positive / undervalued | `--pos` |
| Down / negative / overvalued | `--neg` |
| Warning, estimate | `--warn-bg` / `--warn-ink` |
| Info, guidance | `--info-bg` / `--info-ink` |

- Text stays in ink, muted or pos/neg. A series color is never used for body text.
- Green and red always come with a sign (+/−) or a word. Color alone never carries meaning.
- Contrast is at least 4.5:1 for body text and 3:1 for large numbers and UI controls.

## 4. Typography
The font stack is the system font (SF Pro on Apple devices), falling back to Heebo for Hebrew (`--font-ui` in `apple.css`). Use only this scale, modeled on iOS text styles. These 8 sizes are the only font sizes allowed:

| Style | Size / weight | Use |
|---|---|---|
| Large title | 34px / 700, letter-spacing −0.03em | Page title (company ticker), hero numbers |
| Title 1 | 28px / 700 | Key figures in the valuation cards |
| Title 2 | 22px / 700 | Section titles |
| Headline | 17px / 600 | List-group titles, key figures in rows |
| Body | 15px / 400 | Default text |
| Callout | 14px / 400 | Table and list row text |
| Footnote | 13px / 400, muted | Explanations, sources, the "why" text |
| Caption | 12px / 500, muted | Units, tags, axis labels |

- All numbers use `font-variant-numeric: tabular-nums`, so they align in columns.
- Money is written as `$12.40`, `$1.8B` or `$640M`. Percents are written as `8.5%`. Keep the number, its unit and its sign together in one LTR run (see section 7).
- Line height is 1.45 for body text and 1.15 for large numbers.
- Never go below 12px. Do not mix more than 3 sizes in one component.

## 5. Spacing and layout: 8px grid
- Spacing values: **4, 8, 12, 16, 24, 32, 48** px only (2px is allowed only as a hairline gap between data marks). 4 is for tight inner gaps; most gaps are 8, 12 or 16.
- Page side gutter is 16px on phones and 24–32px on desktop. Content max width is about 1200px.
- List rows are at least 44px tall, and tap targets are at least 44×44px.
- Radii: `var(--radius)` (22px) for page-level cards, 12px for inset groups inside a card, 8px for controls, chips and bars, 4px for small marks, and 999px for pills. Nothing else.
- On a phone (under 768px) there is no horizontal page scroll. Wide tables scroll inside their own container, or collapse into a list.

## 6. iOS patterns to use
- **Inset grouped list** as the default container: a muted caption-style section header above, a `--surface` group with radius 10px, and rows separated by a 1px `--line` hairline inset from the start edge. The label sits at the start, the value at the end, and a chevron marks drill-down.
- **Segmented control** for switching views (for example base / low / high, or Opus / mine).
- **Chips** for picking one value from a short set (for example the uniform cap rate).
- **Bottom sheet** on phones for editing an assumption or showing a source: slides up, has a grabber, closes on swipe or tap outside. On desktop the same content opens as a side drawer.
- **Large title** at the top of a page, shrinking to a compact header on scroll where practical.
- **Inline editing:** tapping a number opens it for editing in place or in a sheet. Show the original (Opus) value next to the edited one, with a reset control.

## 7. Hebrew and RTL
- The page is `dir="rtl"`. Use logical CSS properties (`margin-inline-start`, `padding-inline`, `inset-inline-end`, `text-align: start`) and never left/right.
- Wrap every Latin run (tickers, numbers with units, URLs, English terms) in `<bdi>` or a `dir="ltr"` span, so it does not jump or reverse.
- Chevrons and "back" arrows point the RTL way. Number axes and charts still run left to right.
- UI text is Hebrew, plain and short. Financial terms with no common Hebrew word (EBITDA, cap rate, NOI) stay in English.

## 8. Data visualization
- Choose the form by the data's job: magnitude uses bars, change over time uses lines, part-to-whole uses a waterfall or bridge, and a single headline uses a big number, not a chart.
- One y-axis only, never dual axes. Lines are 2px; markers are at least 8px.
- Grid lines and axes use `--line` and `--muted`. Label directly where it is clear, and do not print a number on every point.
- Every chart has a hover or tap tooltip with the exact value and its source.

## 9. Motion and states
- Durations are 150–250ms with `var(--ease)`. Animate only opacity and transform, except the value count-up.
- Respect `prefers-reduced-motion: reduce` by turning off the animation.
- Every async area has a loading state (a skeleton in the final layout shape, not a spinner in the middle of the page), an empty state (one plain sentence saying what to do), and an error state (what failed, plus a retry).
- Focus is visible: a 2px `--accent` outline with a 2px offset.

## 10. Before calling a UI change done
- Check it in the browser at desktop width and at 375px width.
- Confirm no console errors and no horizontal scroll on the phone layout.
- Confirm the numbers on screen match the data, and that nothing in the owner's data (`myProb`, `myEdits`, settings) changed.
