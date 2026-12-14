# In-transit upload lands units as Stock instead of In Transit

## Confirmed cause

The HMSI transit export has two status columns:

- `Physical Status` = **In Transit** (the real one)
- `Vehicle Status` = **Available** (ownership status, always "Available" until sold)

The importer decides transit only from `Vehicle Status` and the inventory-location text. Both say "Available"/"DEFAULT LOCATION …", so every row is treated as received stock, and `Physical Status` is stored but never used for the decision.

## What happened to today's upload

All 40 frames of load `2608-3F-03345` (Akshara, dispatch 01-09-2026) are now in the app as:

- dealer AH, branch DEFAULT LOCATION, `vehicle_status = Available`, `physical_status = Available`, received date 02-09-2026

They should be In Transit, no branch, no received date. The load reference itself imported correctly.

## Fix

1. **Transit detection** — treat `Physical Status` containing "transit" as In Transit, in addition to today's checks. Applied in the shared rule (`isTransitRow` in `src/lib/stock-sync.ts`) and in the matching inline check in `SupplierImportDialog.tsx`, so the Purchases → In Transit upload, the Stock Sync upload and the supplier import all agree.
2. **Store the file's physical status** — write `physical_status = "In Transit"` (not "Available") for transit rows so the two fields stay consistent.
3. **Preview clarity** — the upload preview keeps showing the In-Transit count so you can confirm before applying; a transit row also clears branch and received date on update, not only on insert.
4. **Correct the 40 units already uploaded** — set them back to In Transit: clear branch and received date, `vehicle_status`/`physical_status` = In Transit, keeping load ref, dispatch/manufacturing dates and truck details. Units of that load that are allocated or sold are left alone (none currently are).

## Verification

- Re-upload `INTRANSIT_02.09.26.xlsx` and confirm the preview reports 40 in-transit rows and applying changes nothing further.
- Purchases → In Transit shows load `2608-3F-03345` with 40 units under Akshara, receivable into a branch.
- Akshara current stock drops those 40 from available branch stock.
