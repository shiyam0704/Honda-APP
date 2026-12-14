# "In Transit" as a location everywhere in available stock

In-transit units already count as available in Current Stock / Stock Search and show "In Transit" on unit cards. The gaps are the branch filter, aged stock, the dashboard and the assistant — this plan closes them so "In Transit" behaves like a location until the real branch is set.

## Changes

### 1. Branch filter gets an "In Transit" entry
- The Branch dropdown (Current Stock and Stock Search) gains an option **In Transit** above the branch list, selectable even when no dealer is chosen.
- Choosing it shows only units with no branch yet; "All branches" keeps showing everything including in-transit.
- Bulk "Receive units" keeps working from this filtered view, so a whole transit load can be received in one step.

### 2. Aged Stock
- In-transit units stay in the ageing list (they are still stock) and their Dealer / Branch column reads **In Transit** instead of a dash.

### 3. Dashboard
- "Stock by model" counts in-transit units as available (today it only counts exact `available` / `in_stock` status), so dashboard totals match the stock pages.

### 4. Smart Assistant
- Stock answers treat In Transit as available and report the branch as "In Transit", with the transit count called out separately (for example "12 available, 3 in transit").

## Technical notes
- Keep `isAvailable` / `isInTransit` from `src/lib/stock-fields.ts` as the single source of truth; replace the ad-hoc status string checks in `src/lib/dashboard.queries.ts` and `src/routes/api/assistant.ts` with them.
- In `src/components/stocks/CurrentStockView.tsx`, use a sentinel branch value (`__transit__`) in the existing `branch` state: filter `location_id === null` for it, otherwise unchanged; enable the select when the sentinel is available and reset it appropriately on dealer change.
- In `src/routes/c.$slug/stocks.aged.tsx`, show "In Transit" when `location_id` is null and the status is in transit.
- No schema change: "In Transit" stays `location_id IS NULL` + `vehicle_status = 'In Transit'`.
