# "In Transit" unit location

Let units be held as **In Transit** (no branch yet) and get their real branch later when they physically arrive.

## What changes

### 1. Stock import (supplier file)
- The branch selector in the import dialog gains a first option: **In Transit (receive later)**.
- Picking it imports every unit with no branch and status `In Transit`, regardless of what the file says.
- Picking a branch keeps today's behaviour: file rows that say "transit" still come in as In Transit, the rest land at the mapped/selected branch.
- The import preview keeps showing the "In transit" count so it's clear how many units will need receiving.

### 2. Unit detail page
- The Location row becomes editable with a **Change Location** action next to it.
- The dialog offers:
  - **In Transit** — clears the branch, sets status back to In Transit, clears the received date.
  - **A branch** — sets the branch, records the received date, and sets status to Available (same as today's Receive Stock).
- The existing "Receive Stock" button stays for in-transit units as the fast path.
- Units that are booked, allocated, invoiced or sold cannot be pushed back to In Transit; the dialog blocks it with a clear message.

### 3. Bulk receive in Current Stock
- When the view is filtered to in-transit units, a **Receive units** action appears.
- Row checkboxes let several units be selected; one dialog asks for destination branch + received date and updates all selected units at once.
- Success message reports how many units were received, and the stock view refreshes.

## Technical notes
- No schema change needed: `vehicle_units.location_id`, `vehicle_status` and `received_date` already cover this; "In Transit" means `location_id IS NULL` + `vehicle_status = 'In Transit'`.
- Reuse `IN_TRANSIT`, `isInTransit`, `isAvailable` from `src/lib/stock-fields.ts` so the existing counts and filters keep working (in-transit units already count as available stock).
- Files touched: `src/components/purchases/SupplierImportDialog.tsx`, `src/routes/c.$slug/stocks.units.$unitId.tsx`, `src/components/stocks/CurrentStockView.tsx`, plus a small shared receive-units dialog component.
- Bulk update runs as a single `update ... in (ids)` call scoped to the workspace, with query invalidation for stock, aged stock and unit detail views.
