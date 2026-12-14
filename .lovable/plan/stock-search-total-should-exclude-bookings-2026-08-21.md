# Stock Search total should exclude bookings

## What changes

In Stock Search / Current Stock the summary bar currently shows a **Total stock** that includes draft/confirmed bookings. The user wants the total to count only physical/unreserved stock: Available + In Transit + Allocated. Bookings should still appear as a separate breakdown number, just not be added to the total.

Example: Balu Honda currently shows **626** because it adds 14 bookings to 611 available + 1 allocated; it should show **612**.

## Technical notes

- File: `src/components/stocks/CurrentStockView.tsx`.
- In the `totals` `useMemo` (around line 587), change `total: drillUnits.length + drillUnitlessBookings` to `total: available + transit + allocated`.
- Keep `available`, `transit`, `booked`, and `allocated` as separate breakdown numbers so the amber **Booked** pill still shows in the summary bar and on model/variant/colour tiles.
- No change to the tile counters (`modelTiles`, `variantTiles`, `colourTiles`) or `isActiveBookedUnit` logic; they already display the correct breakdown.
