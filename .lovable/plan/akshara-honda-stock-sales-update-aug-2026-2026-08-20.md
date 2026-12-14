# Akshara Honda — Stock & Sales Update (Aug 2026)

Sync the two uploaded reports into Akshara Honda without disturbing anything your team entered in the app.

## What the files contain

- **Opening stock report** — 207 vehicles, all physically received (190 at Mannargudi default location, 17 at Koothanallur). 206 Available, 1 Allocated. Dispatch dates Apr 2025 → 13 Aug 2026.
- **Aug 2026 sales report** — 87 invoiced units (1–19 Aug 2026), 7 sales executives, 36 with permanent registration numbers, no insurance data.

## Current state in the app

- Akshara units: 295 total, 214 currently marked available
- Invoices: 80 (1–18 Aug 2026), Registrations: 35, Bookings: 46, Leads: 0

## What the update will do

1. **Stock reconciliation**
   - Insert any frame in the report that is not yet in the system, with model / variant / colour / dates / location from the file.
   - Refresh existing units (colour, dispatch & manufacturing date, location, HMSI references, status).
   - Any unit currently shown as available but absent from the report is either matched to an August invoice (marked sold) or moved out of available stock, so live stock lands exactly on the report's 207.
   - Branch assignment follows the report's inventory location (Mannargudi vs Koothanallur).

2. **Sales update**
   - Upsert all 87 invoices by frame number: customer name, mobile, invoice date/number, purchase type, financier, hypothecation, model/colour, and the sales executive from "Assigned To (DSE) Name".
   - Link each invoice to its vehicle unit and mark that unit sold with the sold date and sold location.
   - Match executives to existing employee records; create missing ones as inactive-safe entries under the right branch so attribution works.
   - Create/refresh registrations for the 36 units that have a permanent registration number.

3. **Preserved**
   - All app-entered leads, bookings, and allocations stay untouched. Bookings whose unit becomes invoiced are left as-is (their pipeline stage already reflects the invoice).

## Technical notes

- Matching key is frame number (uppercased, trimmed) across `vehicle_units`, `sales_invoices`, `sales_registrations`.
- Missing colours / models / variants in the report are created under Akshara's workspace catalogue so drill-downs stay consistent.
- Data is written with parameterised bulk inserts in one pass; existing rows are updated rather than duplicated.
- After the run I will report: units inserted / updated, units marked sold, invoices inserted / updated, registrations touched, and the final live-stock count for verification against 207.
