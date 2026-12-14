# Unit-aware Stock Transfers

Make stock transfers work with actual vehicles: search by frame or engine number, and open pre-filled when started from a unit page.

## What changes

**1. Search items by frame / engine number**
In the New Stock Transfer form, each item row gets a searchable picker that matches on:
- Frame number
- Engine number
- Product SKU / name

Picking a vehicle by frame number fills in the product automatically and shows the frame/engine, model, variant, colour and current branch on the row. There is no quantity field — transfers are unit by unit, so each line is exactly one vehicle. The list shows a vehicle count instead of a quantity total.

**2. Transfers remember the exact vehicle**
Each transfer line can now store the vehicle unit it refers to. When the transfer is posted:
- Stock quantity moves as it does today, and
- The vehicle's dealer/branch is updated to the destination.

Only units that are in stock at the "From" dealer/branch can be added, so a vehicle can't be transferred out of a branch that doesn't hold it.

**3. "Location Transfer" from a unit page opens pre-filled**
The Location Transfer button on the unit page already navigates with the unit id. The transfers page will read it and open the New Transfer dialog with:
- From dealer / branch = the unit's current dealer / branch
- One item row already holding that vehicle (frame + engine shown)
- Focus on choosing the destination

## Technical notes

- Migration: add nullable `vehicle_unit_id uuid references public.vehicle_units(id)` to `stock_transfer_items`, plus an index. Existing rows stay valid.
- `post_stock_transfer(_id)` is extended: after the existing ledger/stock postings, update `vehicle_units.dealer_id` / `location_id` for every line with a `vehicle_unit_id`, and record the move in `stock_ledger` as today.
- `src/routes/c.$slug/stocks/transfers` (`stocks.transfers.tsx`):
  - Add `validateSearch` for `new` and `unitId` params; on mount with `new=1`, open the dialog and hydrate from the unit.
  - Replace the product `SelectField` + quantity input per row with a single combobox querying `vehicle_units` (frame/engine/model, filtered to in-stock units of the From location), scoped by workspace + `effectiveScope`. Duplicate frames are blocked.
  - Save path writes `vehicle_unit_id` and `product_id` with `quantity` fixed at 1 (the column stays NOT NULL in the database).
  - The "Qty Total" column becomes "Vehicles" (line count).
- Unit lookup respects the existing dealer/branch scope helper so employees only see their own units.
