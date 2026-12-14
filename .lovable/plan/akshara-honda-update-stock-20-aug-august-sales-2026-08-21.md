# Akshara Honda update — stock 20-Aug + August sales

Sync Akshara Honda from the two uploaded reports, leaving app-entered bookings, allocations and registrations untouched.

## What the files contain

- `AKSHARA_OPENING_STOCK_REPORT-3.xlsx` — 202 units, all in stock (201 Available, 1 Allocated). Location split: Mannargudi (DEFAULT LOCATION) 184, Koothanallur 18. Three units carry BALU AUTOS as selling dealer but sit in Akshara stock.
- `AKSHARA_AUG-2026_SALES_REPORT-2-2.xlsx` — 92 invoices, 01-Aug to 20-Aug, all status New, with frame/engine, customer, mobile, DSE name, model/variant/colour, purchase type, financier, hypothecation, insurance name and dates.

No frame appears in both files, so all 92 invoiced frames are sold units.

## Current state in the app (Akshara Honda)

- 207 units live (all Available), 88 already marked Sold.
- 87 August invoices loaded — so 5 of the 92 are new.
- 46 bookings, 46 allocations, 61 registrations, 0 leads.
- Every live unit appears in one of the two files, so nothing has to be retired.

## What will be done

1. **Stock**: upsert all 202 frames by frame number — set Available at Mannargudi (184) or Koothanallur (18), refresh model/variant/colour links, manufacturing date, MRN, dispatch date and HMSI load reference so the ageing KPIs stay right. Live units not in the stock file but present in the sales file move to Sold.
2. **Catalog**: create the 8 product codes in the stock file that the catalog does not have yet (CBF125 and SCV125 variants), plus any missing category / model / variant / colour behind them, so grid drill-down keeps working.
3. **Sales**: upsert all 92 August invoices by invoice number — 87 updated, 5 created — with customer and mobile, invoice date, executive, purchase type / financier / hypothecation, insurance name and dates, booklet and reference numbers, dealer and branch. Each invoice links to its unit by frame number, and the unit is marked Sold with sold date and the executive's branch.
4. **Executives**: the report writes names as "DHURKA P" while the app stores "P.Dhurka", so DSE names are matched on initial + surname rather than exact text. Any name that still does not match is reported back, not auto-created.
5. **Customers**: matched by mobile number; new mobiles get a customer record created under Akshara.
6. **Bookings, allocations and registrations stay untouched** — nothing app-entered is deleted or overwritten.
7. Report back: units updated / created / marked sold, invoices created vs updated, new customers, and the final available count per branch.

## Technical details

- Match on `vehicle_units.frame_number` within the Akshara dealer; upsert rather than delete-and-reload.
- Branch resolution via `locations.code` (DEFAULT LOCATION → Mannargudi, KOOTHANALLUR).
- Invoices upsert into `sales_invoices` keyed on `number`, linking `customer_id` by mobile and `vehicle_unit_id` by frame.
- Data loaded through a short-lived staging table plus a merge routine, both dropped again once the sync is verified.
- Data-only change; no schema or application code changes.
