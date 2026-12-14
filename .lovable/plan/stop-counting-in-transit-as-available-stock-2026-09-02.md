# Stop counting In Transit as available stock

Today "available" is defined as received + in transit + allocated (stock counts until invoiced). That makes the Available stock KPI, ageing buckets, branch chart and stock screens include units that have not physically arrived — while In Transit is also shown as its own KPI, so it reads as double counting.

## What changes

- Available stock means physically received units only (including allocated ones still on the floor). In-transit units are excluded.
- In Transit remains its own separate KPI/section so nothing is lost.
- Applies everywhere: Main Dashboard, Stock Dashboard, Current Stock and Stock Search.

### Main Dashboard
- Available stock KPI: received + allocated only.
- Aged 90+ days, avg manufacturing age and the age distribution: computed on received stock only (in-transit units have no meaningful floor age).
- Branch-wise Stock vs Sales and Stock by Model: count received stock only, so branch totals no longer include a synthetic "In Transit" bar.
- Total units / stock mix stay as is (they already show all in-stock units by status, with In Transit as its own slice).

### Stock Dashboard
- Ageing, demand and availability panels use received stock only; in-transit continues to appear in its own transit counts.

### Current Stock / Stock Search
- Model, variant and colour "available" counts, and the summary bar, count received units only; in-transit units still appear in the unit list with their In Transit status and in the transit count.

## Technical notes

- `src/lib/stock-fields.ts`: redefine `isAvailable()` as `isReceivedAvailable() || isAllocated()` (drop `isInTransit`). Keep `isInTransit` for the separate transit counts.
- Recheck each call site so transit is still surfaced where intended:
  - `src/lib/dashboard.queries.ts` (lines ~109, 262, 296) — the transit counter at line 111 must switch to counting transit independently of the availability filter, and the `__transit` bucket in the branch chart is dropped.
  - `src/routes/c.$slug/stocks.dashboard.tsx` (~line 175) and its transit tiles.
  - `src/components/stocks/CurrentStockView.tsx` (lines ~101, 508, 529, 555, 704) — line 101 is the unit-visibility filter, so keep in-transit units visible in lists while excluding them from `available` tallies.
- No database changes.

## Verification

Compare the Main Dashboard Available stock against Current Stock and the In Transit page for both dealers: available + in transit should equal total in-stock units, with no overlap.
