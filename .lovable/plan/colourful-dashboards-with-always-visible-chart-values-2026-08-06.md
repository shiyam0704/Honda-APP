# Colourful dashboards with always-visible chart values

Make both dashboards (main Dashboard and Stock Dashboard) visually colourful and show the numeric value on every chart by default, without needing to hover.

## What changes

1. **Shared chart palette**
   - Add chart colour tokens to `src/styles.css` (`--chart-1` … `--chart-8`) mapped through `@theme inline`, tuned for both light and dark mode.
   - Replace the two ad-hoc palettes (`PALETTE` in `dashboard.tsx`, `BAR_COLORS`/`BUCKET_COLORS` in `stocks.dashboard.tsx`) with one shared helper in `src/lib/dashboard.ts` so every chart draws from the same set.

2. **Every chart gets colour**
   - Single-series bars currently rendered flat in `var(--primary)` (branch stock, model counts, age buckets, orders, lead sources, etc.) become multi-colour: one palette colour per category via `Cell`.
   - Multi-series bars (Stock vs Sales, Booking pipeline) get distinct, consistent series colours plus soft gradient fills.
   - Pie/donut charts keep the palette order so the same category reads the same colour across cards.
   - Age buckets keep semantic colours (green → blue → amber → red) since the colour carries meaning.

3. **Values shown by default**
   - Add `LabelList` to every bar chart: value above vertical bars, at the end of horizontal bars, in a small bold readable size.
   - Pie/donut charts show the value (and short label) on or beside each slice, with a centre total where a donut is used.
   - Hide labels when a slice/bar is too small to fit, so nothing overlaps on mobile.
   - Tooltips stay for extra detail.

4. **Colourful KPI cards**
   - `KpiCard` gains an optional `tone` (indigo / emerald / amber / sky / violet / rose): tinted icon chip, subtle tinted gradient background, and matching sparkline stroke.
   - Assign a distinct tone to each KPI on both dashboards so the top row reads as a colourful strip instead of all-primary.

## Technical notes

- Files touched: `src/styles.css`, `src/lib/dashboard.ts`, `src/components/dashboard/KpiCard.tsx`, `src/components/dashboard/ChartCard.tsx` (minor), `src/routes/c.$slug/dashboard.tsx`, `src/routes/c.$slug/stocks.dashboard.tsx`.
- All colours come from CSS tokens — no hardcoded `text-white` / hex values in components.
- Mobile layouts (411px) keep the current responsive behaviour; label font size drops and low-value labels are suppressed so charts stay legible.
- No data/query or business-logic changes; this is presentation only.
