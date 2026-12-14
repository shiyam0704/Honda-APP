# Fix the Branch-wise Stock vs Sales chart

Two problems on the main dashboard chart.

## 1. Branch names instead of codes

The chart currently prints the full branch name (and dealer name where it appears). It should use the same compact style used everywhere else in the app: branch code first, dealer code in brackets, e.g. `THJ (BH)`. Dealer-level rows show just the dealer code, and the transit row stays "In Transit".

## 2. Stock total is too low (599 instead of 619 + 2 transit)

The chart counts only bikes whose status is plainly "available", so bikes that are booked or allocated but still physically on the floor are dropped. Everywhere else the app counts a bike as in-stock until it is invoiced.

Fix: count each bike into exactly one bucket the same way the stock screens do — available, booked, allocated all count as floor stock for the branch; in-transit bikes are shown on their own "In Transit" row and not mixed into a branch. Sold and written-off bikes stay excluded.

After the change, Balu shows 619 across its branches plus a separate In Transit row of 2.

## Technical notes

- `src/lib/dashboard.queries.ts` → `branchStockSalesQuery`: replace the `isAvailable(...)` filter with `unitBucket(...)` (already used by the KPI cards), routing `transit` to the `__transit` key and counting `available | booked | allocated` under the unit's location. Also select `code`, `parent_id` on the locations query and return a code-based label.
- `src/routes/c.$slug/dashboard.tsx`: no structural change; the chart just receives the corrected labels/values.
- No schema or data changes, no write-offs.
