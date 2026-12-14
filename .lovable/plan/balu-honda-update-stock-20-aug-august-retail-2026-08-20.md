# Balu Honda update — stock 20-Aug + August retail

Sync Balu Honda from the two uploaded reports, leaving executive-entered leads, bookings and allocations untouched.

## What the files contain

- `STOCK_REPORT_20-08-2026.xlsx` — 628 units: 588 Received-OK and 40 In Transit. Branch split: MAINLOCATION 325, Peravurani 73, Ayyampettai 41, Thiruvaiyaru 29, Orathanadu 29, Thirukattupalli 28, Sengipattai 17, plus non-branch spots (Showroom display/outside/test drive 29, Bigwing 8, Workshop 5, PDI Yard 2, Demo Van 2). 43 rows carry a BOOKING status with executive and customer name.
- `AUGUST_MONTH_REPORT-2.xlsx` (MAIN SHEET) — 370 BALU AUTOS invoices, 01-Aug to 19-Aug, with frame/engine, customer, mobile, DSE name, model/variant/colour, purchase type, financier, hypothecation.

## Current state in the app (Balu Honda)

- 571 units available, 0 in transit, 317 marked sold.
- 347 August invoices already loaded.

So this run adds the newly received and in-transit units, moves units whose branch changed, marks the extra August retails as sold, and adds ~23 new invoices.

## What will be done

1. **Stock**: upsert all 628 frames by frame number. The 588 Received-OK rows land as Available at the branch named in LOCATION; non-branch spots (Showroom display/outside/test drive, Bigwing, Workshop, PDI Yard, Demo Van) stay at Thanjavur (MAINLOCATION) with the original text kept in the unit's inventory location field. The 40 In Transit rows are set to In Transit with no branch, so they still show in the In-Transit view. Manufacturing date, MRN, dispatch date, HMSI load reference and model/variant/colour are refreshed so the age KPIs stay correct.
2. **Sold units**: any Balu frame not in the stock file but present in the August report is set to Sold with its invoice date and the executive's branch. Frames in neither file keep their current state — nothing is bulk-deleted.
3. **Sales**: upsert the 370 August invoices by invoice number — customer and mobile, invoice date, executive (DSE), purchase type / financier / hypothecation, insurance name and dates, booklet and reference numbers, dealer and branch. The 347 already loaded are updated, not duplicated.
4. **Booked units**: the 43 frames flagged BOOKING keep their booking flag, executive and customer name on the unit.
5. **Catalog**: any missing category / model / variant / colour from either file is created so grid drill-down keeps working.
6. **Leads and bookings stay untouched** — no app-entered lead, booking or allocation is deleted or overwritten.
7. Report back: units created / moved / set in-transit / sold, invoices inserted vs updated, and the final available count per branch.

## Technical details

- Match on `vehicle_units.frame_number` within the Balu Honda dealer; upsert rather than delete-and-reload.
- Branch resolution via `locations.code` (MAINLOCATION, PERAVURANI, AYYAMPETTAI, ORATHANADU, THIRUVAIYARU, THIRUKATTUPALLI, SENGIPATTAI).
- Executives matched to `employees` by name within Balu Honda; unmatched DSE names are reported, not auto-created.
- Invoices upsert into `sales_invoices` keyed on `number`, linking `customer_id` by mobile where the customer exists (created otherwise).
- Model/variant/colour names normalised (trim + upper) before matching to avoid duplicate spellings.
- Data-only change; no schema or code changes.
