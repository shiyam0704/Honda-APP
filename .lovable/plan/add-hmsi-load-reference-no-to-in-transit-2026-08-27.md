# Add HMSI Load Reference No to In Transit

## Goal
Make the HMSI Load Reference No (`hmsi_load_ref`) visible, searchable, and selectable on the Purchases → In Transit page, so users can quickly find and bulk-select all units from a specific load/dispatch.

## Current state
- `vehicle_units.hmsi_load_ref` already exists and is fetched by the In Transit query (`src/routes/c.$slug/purchases.in-transit.tsx`), but it is not shown in the table and not included in search.

## Changes (frontend only — `src/routes/c.$slug/purchases.in-transit.tsx`)

1. **Table column**: add a "Load Ref" column (between Invoice and Truck) showing `hmsi_load_ref ?? "—"`.
2. **Search**: include `hmsi_load_ref` in the search filter; update the search placeholder to mention load reference.
3. **Load Reference dropdown filter** (easy selection):
   - Build a list of distinct load refs from the loaded units, shown with a unit count, e.g. `LR12345 (12 units)`.
   - Selecting a load ref filters the rows to that load (combined with the existing dealer/search filters).
   - Add a "Select all in load" convenience: when a load ref filter is active, provide a button to select all its units for Receive / Change destination.
4. **KPI card**: optionally swap the "Dispatch invoices" card count to also reflect distinct load refs (keep invoice count; add load ref count only if it fits cleanly — otherwise skip).

No database or permission changes needed — the column already exists and is populated by the transit import.

## Verification
- Load the In Transit page, confirm the Load Ref column renders, searching by load ref works, the dropdown filters rows, and bulk receive on a filtered load succeeds.
