# Why Balu Honda shows 598 instead of 599

## What the data says

Balu Honda has exactly 599 unsold vehicles in the system, all with a branch assigned:

- 598 with status **Available**
- 1 with status **allocated** — frame **ME4JK423GTW012048** (DIO OBD2B), allocated today at 07:14

Stock screens count a unit only when its status is Available / Received / In Transit. The status `allocated` is not in that list, so the moment a unit is allocated to a customer it silently drops out of live stock — that is the missing 1.

This is wrong for physical stock: an allocated vehicle is still in the yard until it is invoiced/sold.

## What changes

Rule: a unit stays in stock until it is invoiced. Lead, booking and allocation do not remove it.

- **allocated** units count as live stock again — Balu Honda reads 599.
- Stock Dashboard "Available units" KPI, dealer/branch/model charts and ageing all include allocated units.
- Current Stock / Stock Search cards get an **allocated** pill after available → in transit → bookings, and unit cards show an "Allocated" badge, so the reserved part of the 599 is still visible.
- Allocated units remain ineligible for a new allocation, so nothing gets double-allocated.
- Only invoiced / sold / registered / delivered units leave stock.

## Technical notes

- `src/lib/stock-fields.ts`: add `isAllocated(status)` and include it in `isAvailable()`, so every screen using that helper (Current Stock, Stock Search, Stock Dashboard, Aged Stock) counts allocated units. Keep `isReceivedAvailable()` unchanged so the green "available" pill still means unreserved.
- `src/components/stocks/CurrentStockView.tsx`: add an `allocated` counter to model / variant / colour tiles plus a unit-row badge.
- `src/components/sales/AllocateUnitDialog.tsx`: keep `allocated` in its `UNAVAILABLE` set — no change to allocation eligibility.

