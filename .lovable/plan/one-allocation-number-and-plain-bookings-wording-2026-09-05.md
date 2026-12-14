# One allocation number, and plain "bookings" wording

## What you asked

- On Stock Search / Current Stock, the booking pill should just say "bookings" — drop the "(demand)" wording.
- The allocation figure must mean the same thing as on the Allocations page in Sales: only allocations still sitting at the allocation step, with cancelled ones left out (19, not 22).
- The main dashboard should show that same allocation figure, not a different one.

## The single rule

An allocation counts only while it is the current step of its deal: not cancelled, and no live invoice / insurance / registration behind it. This mirrors the pending-booking rule already in use.

Checked in the live data: 22 allocations are cancelled, and cancelled rows are currently still counted as "pending" on the Allocations page footer — that is where the extra count comes from.

## What changes on each screen

- **Stock Search / Current Stock**: booking pill and summary read "bookings" only. The "Allocated" figure on model / variant / colour tiles and in the summary bar counts pending allocations instead of the allocated marker sitting on units.
- **Allocations page**: the footer count drops cancelled rows, so it shows 19.
- **Main dashboard**: the Allocated card shows the same pending allocation count.
- **Stock dashboard**: same allocation figure, for consistency.

Physical stock counts do not change — available stock still includes every non-transit, non-retailed unit.

## Technical notes

- `src/components/sales/StageCountChip.tsx`: skip rows whose own status is cancelled (`isCancelledStatus`) when computing `pending`.
- New `fetchPendingAllocations(wsId, {dealerId, branchId})` / `fetchPendingAllocationIds(wsId)` alongside the booking helpers (either in `src/lib/booking-counts.ts` renamed usage or a sibling `src/lib/allocation-counts.ts`), built on the same `computePipelineStages` inputs, filtering `!isCancelledStatus(status) && pipeline.isCurrent(id)`.
- `src/components/stocks/CurrentStockView.tsx`: change `CountsPill` booking label text; replace the `allocated` counters (currently derived from `unitBucket()==="allocated"`) with counts of pending allocations grouped by model / variant / colour via their linked `vehicle_unit_id` (falling back to the allocation's product fields when no unit is attached).
- `src/lib/dashboard.queries.ts`: `allocated` in the stock KPI query comes from the pending-allocation helper rather than the unit bucket; `src/routes/c.$slug/dashboard.tsx` and `stocks.dashboard.tsx` read that value.
- Verify after: Allocations page footer, Stock Search summary and tiles, main dashboard and stock dashboard all show the same allocation number for the same dealer/branch filter.
