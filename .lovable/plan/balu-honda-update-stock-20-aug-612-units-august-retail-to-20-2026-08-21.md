# Balu Honda update — stock 20-Aug (612 units) + August retail to 20-Aug

Sync Balu Honda from the two new uploads, leaving executive-entered leads, bookings and allocations untouched.

## What the files contain

- `STOCK_REPORT_20-08-2026_2.xlsx` — 612 unique frames, all Received-OK (no In Transit rows this time). Branch split: MAINLOCATION 347, Peravurani 77, Ayyampettai 40, Thiruvaiyaru 28, Thirukattupalli 28, Orathanadu 27, Sengipattai 17, plus non-branch spots (Showroom display/outside/test drive 33, Bigwing 7, Workshop 4, PDI Yard 2, Demo Van 2). 51 rows carry a BOOKING status with executive and customer name.
- `AUGUST_MONTH_REPORT-1.xlsx` (MAIN SHEET) — 386 BALU AUTOS invoices, 01-Aug to 20-Aug, with frame/engine, customer, mobile, DSE name, model/variant/colour, purchase type, financier, hypothecation.

## Current state in the app (Balu Honda)

- 588 available, 40 in transit, 369 sold.
- 371 August invoices, 41 leads, 208 bookings.

So this run adds newly received units, clears the 40 in-transit units that have now landed, moves units whose branch changed, marks the extra August retails as sold, and adds ~15 new invoices.

## What will be done

1. **Stock**: upsert all 612 frames by frame number as Available at the branch named in LOCATION. Non-branch spots (Showroom display/outside/test drive, Bigwing, Workshop, PDI Yard, Demo Van) stay at Thanjavur (MAINLOCATION) with the original text kept in the unit's inventory location field. Manufacturing date, MRN, HMSI load reference and model/variant/colour are refreshed so the age KPIs stay correct. Units leaving In Transit get a received date.
2. **In transit**: since the file has no in-transit rows, the 40 units currently in transit are resolved — those present in the stock file become Available at their branch; any not in either file are retired from live stock rather than left floating.
3. **Sold units**: any Balu frame not in the stock file but present in the August report is set to Sold with its invoice date and the executive's branch. Frames in neither file are retired from available stock; nothing is hard-deleted.
4. **Sales**: upsert the 386 August invoices by invoice number — customer and mobile, invoice date, executive (DSE), purchase type / financier / hypothecation, insurance name and dates, booklet and reference numbers, dealer and branch. The 371 already loaded are updated, not duplicated.
5. **Booked units**: the 51 frames flagged BOOKING keep their booking flag, executive and customer name on the unit.
6. **Catalog**: any missing category / model / variant / colour / product from either file is created so grid drill-down keeps working.
7. **Leads and bookings stay untouched** — no app-entered lead, booking or allocation is deleted or overwritten.
8. Report back: units created / moved / received / sold / retired, invoices inserted vs updated, and the final available count per branch.

## Technical details

- Match on `vehicle_units.frame_number` within the Balu Honda dealer; upsert rather than delete-and-reload.
- Branch resolution via `locations.code` (MAINLOCATION, PERAVURANI, AYYAMPETTAI, ORATHANADU, THIRUVAIYARU, THIRUKATTUPALLI, SENGIPATTAI).
- Executives matched to `employees` by name within Balu Honda; unmatched DSE names are reported, not auto-created.
- Invoices upsert into `sales_invoices` keyed on `number`, linking `customer_id` by mobile where the customer exists (created otherwise).
- Model/variant/colour names normalised (trim + upper) before matching to avoid duplicate spellings.
- Data-only change; no schema or code changes.
