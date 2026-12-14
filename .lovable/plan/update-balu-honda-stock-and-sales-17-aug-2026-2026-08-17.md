# Update Balu Honda stock and sales (17 Aug 2026)

Two files uploaded, both Balu Honda (BALU AUTOS):

- `STOCK_REPORT_17-08-2026.xlsx` — 599 units (598 Received-OK, 1 In Transit), 44 marked BOOKING.
- `AUGUST_MONTH_RETAIL_REPORT-2.xlsx` — 317 invoices, 01–17 Aug 2026, all status New. No frame in the retail file appears in the stock file, so all 317 are sold units.

Current app state for Balu Honda: 835 units (571 available, 82 in transit), 182 August invoices, 24 employees, 186 customers. So the stock file trims stock to 599 and the retail file adds ~135 new invoices on top of the 182 already loaded.

All 18 DSE names in the retail file match existing Balu employees, so executive linking is clean.

## What will be done

1. Stock sync (Balu Honda only, Akshara untouched)
   - Match units by frame number; create new ones, refresh model/variant/colour/dates/HMSI/manufacturing + dispatch dates on existing ones.
   - Map LOCATION to branches: MAINLOCATION → Thanjavur, PERAVURANI, AYYAMPETTAI, ORATHANADU, THIRUVAIYARU, THIRUKATTUPALLI, SENGIPATTAI to their branches. Non-branch locations (SHOWROOM DISPLAY / OUTSIDE / TESTDRIVE, WORKSHOP, BIGWING, PDI YARD, DEMO VAN — 41 units) go to Thanjavur main with the original text kept in the unit's inventory location field.
   - The one "In Transit" row stays In Transit with no branch.
   - Set the 598 remaining rows to Available, and carry BOOKING status, EXE.NAME, customer name and booking date where present.
   - Any Balu unit currently Available/In Transit that is not in the stock file and not in the retail file is retired from available stock, so Current Stock lands exactly on 599.

2. Sales sync
   - Upsert the 317 invoices by invoice number, so the 182 already loaded are updated, not duplicated.
   - Create/match customers by mobile number; link the invoiced unit by frame number (creating the unit if missing), mark it Sold with sold date and sold branch = the DSE's branch.
   - Link each invoice's sales executive from the DSE name.
   - Carry purchase type (Cash/Finance), financier, hypothecation, insurance name and start/end dates, booklet number, reference no, area incharge, network and division area onto the invoice record.

3. Catalog links
   - Auto-create any missing category / model / variant / colour rows found in either file so the stock grid drill-down keeps working.

4. Verification after the load
   - Report units created/updated/retired, invoices created/updated, customers created, plus final Balu available stock split by branch and the August invoice count.

## Technical notes

- Data loads directly into `vehicle_units`, `sales_invoices` and `customers` via database statements — no new UI or import screen.
- Matching keys: `frame_number` for units, `number` for invoices, `mobile` for customers, all scoped to the Honda workspace and the BH dealer.
- Model/variant/colour names are normalised (trim + upper) before matching to avoid duplicate spellings.
- `sold_location_id` on sold units is set from the invoice executive's branch, falling back to the invoice branch.
