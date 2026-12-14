# Update Balu Honda and Akshara from the 21-Aug reports

The four uploaded files are the usual daily sync set:

| File | What it is | Rows |
|---|---|---|
| STOCK_REPORT_21-08-2026_1 | Balu Honda live stock | 587 in stock + 40 in transit = 627 |
| AUGUST_MONTH_RETAIL_REPORT_TILL_DATE | Balu Honda August retails (Invoice Report tab) | 411 invoices |
| AKSHARA_OPENING_STOCK_REPORT-4 | Akshara live stock | 195 (194 available, 1 allocated) |
| AKSHARA_SALES_AUG-2026-1 | Akshara August retails | 99 invoices |

## Current gap vs the app

- Balu Honda: app shows 610 available and **0 in transit**; report says 587 in stock plus 40 in transit.
- Balu Honda August retails: app 385, report 411 (26 new invoices).
- Akshara: app shows 202 available; report says 195.
- Akshara August retails: app 92, report 99 (7 new invoices).

## What the sync will do

1. **Stock (both dealers)**
   - Add new frames that are not yet in the app, with model / variant / colour / product links (creating any missing catalog variant or colour first).
   - Move frames that no longer appear in the stock report out of available stock — retired to sold/invoiced when a retail row exists for them, otherwise left flagged for review rather than silently deleted.
   - Refresh location, executive (EXE.NAME), manufacturing / dispatch / MRN dates and status for every matched frame, so ageing KPIs and the branch-wise dashboards are correct.
   - Restore the 40 **In Transit** units for Balu Honda (they carry no branch until received).
   - Carry through the fitting and condition fields already supported by the app: 33 rows with "FULL FITTINGS" become Fitting = Full Fitting (not a customer name), and rows whose status reads "Body Parts Painting", "Side door & sticker Damage", "Key set inner cover" become Condition = Damaged with the text stored as the damage note.

2. **Retails (both dealers)**
   - Insert the missing August invoices (26 Balu Honda, 7 Akshara) with invoice number, date, customer, phone, executive, purchase type / financier / hypothecation, and link each to its vehicle unit by frame number.
   - Create customers that don't exist yet and reuse existing ones by mobile number, so the one-customer-one-stage pipeline stays clean.
   - Mark the matching units as sold with the invoice date.

3. **Preserve everything entered in the app** — captured leads, bookings, allocations, insurance and registration records are untouched. Only units and invoices sourced from the dealer-management reports are refreshed.

## Verification after the sync

Report back the final counts per dealer: available, in transit, allocated and August retails, and confirm they equal 587 / 40 for Balu Honda stock, 411 Balu Honda retails, 195 Akshara stock and 99 Akshara retails, plus a list of any frames that could not be matched.

## Technical notes

- Data-only change; no application code is modified.
- Frames are matched case-insensitively on `vehicle_units.frame_number` within the workspace; invoices are matched on `sales_invoices.number`.
- Missing catalog rows (`vehicle_models`, `vehicle_variants`, `colours`, `products`) are created on demand under the existing category so no unit is imported without links.
- Branch resolution uses the report's LOCATION / Inventory Location text mapped to `locations.code` under each dealer; unmatched location names are reported instead of guessed.
