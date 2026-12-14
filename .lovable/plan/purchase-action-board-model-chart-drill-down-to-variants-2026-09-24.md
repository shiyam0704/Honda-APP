# Purchase Action Board — Model chart drill-down to variants

## What changes

On **Purchases → Purchase Action Board**, each model's chart title becomes clickable. Clicking it opens a variant-level view for that model, showing the exact same data format (same bars, same colours, same "last month" tick box behaviour) broken down per variant instead of per model.

## How it works

- **Clickable model names:** the model name above each chart gets a pointer cursor, hover underline and a small chevron, signalling it opens more detail.
- **Variant view:** clicking a model swaps the board to show one chart per variant of that model (e.g. SP125 → SP125 Drum, SP125 Disc), each with the same bars: Demand, Old stock, Purchased, Sales, Future purchase — plus last-month Purchase/Sales bars when the tick box is on.
- **Back navigation:** a "← All models" button (and the page title showing the model name) returns to the full model list. The chosen model is kept in the page URL, so refreshing or sharing the link keeps you on the same variant view.
- **Same data rules:** variant figures use the same month logic as the model figures — enquiries matched by variant name where present, stock/purchases/sales matched through each bike's saved variant, future purchase from the pending load-plan lines. Enquiries that only name a model (no variant) are shown in a small note on the model's variant view rather than being dropped or guessed.
- **Cards stay global:** the overall count cards at the top stay as they are; only the chart area switches to the variant breakdown.
- **Filters still apply:** dealer, category, search and the last-month tick box keep working in the variant view.

## Technical details

- File touched: `src/routes/c.$slug/purchases.action-board.tsx` (single page).
- Data is already loaded once for the page; variant grouping reuses the same rows via a second grouping key (variant name, normalized like `keyOf`), so ticking last month or switching views is instant — no extra downloads.
- Variant display names come from `vehicle_variants` (first-seen name), falling back to the name stored on the unit/load-plan line.
- No database changes, no new permissions (uses the existing `purchases.loadplan.view`).

## Verification

- `bunx vitest run` and `tsgo` pass.
- Browser check on `/c/honda/purchases/action-board`: click a model name, confirm variant charts render with correct totals (variant figures sum to the model figure where variants are known), tick "Show last month", and use Back to return.
