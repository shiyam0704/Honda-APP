# Balu Honda update — stock 18-Aug + August retail

Sync Balu Honda from the two uploaded reports, without touching the leads and bookings that executives entered in the app.

## What the files contain

- `STOCK_REPORT_18-08-2026.xlsx` — 572 units, all "Received-OK", spread over MAINLOCATION (322), Peravurani, Ayyampettai, Orathanadu, Thiruvaiyaru, Thirukattupalli, Sengipattai plus non-branch spots (Showroom display / outside / test drive, Bigwing, Workshop, PDI Yard, Demo Van). 46 rows carry a BOOKING status with executive and customer name.
- `AUGUST_MONTH_REPORT.xlsx` (MAIN SHEET) — 346 invoices for BALU AUTOS, 01-Aug to 18-Aug, with frame/engine, customer, DSE name, model/variant/colour, purchase type, financier, hypothecation.

## Current state in the app (Balu Honda)

- 599 units in stock (598 Available + 1 allocated), 317 units marked Sold.
- So this update adds the newly received units, marks the 29 extra August retails as sold, and moves units whose branch changed.

## What will be done

1. **Stock**: upsert all 572 frames as in-stock at the branch named in LOCATION. Non-branch spots (Showroom display/outside/test drive, Bigwing, Workshop, PDI Yard, Demo Van) stay at Thanjavur (MAINLOCATION) with the spot kept in the unit's inventory location field. Carry over manufacturing date, MRN, dispatch date, HMSI load reference, model/variant/colour and product link so age KPIs stay correct.
2. **Sold units**: any Balu Honda frame that is not in the stock file but appears in the August report is set to Sold with its invoice date; frames in neither file keep their existing state (no blanket deletion).
3. **Sales**: upsert the 346 August invoices by frame number — customer, mobile, invoice date and number, executive (DSE), purchase type / financier / hypothecation, and the dealer + branch from the network. Existing rows are updated, not duplicated.
4. **Booked units**: the 46 frames flagged BOOKING in the stock file keep their booking flag, executive and customer name on the unit.
5. **Leads and bookings stay untouched**: no lead, capture-lead, booking or allocation created in the app is deleted or overwritten by this sync. Only unit-level status and invoice records change; app bookings that now point at an invoiced unit simply show as converted.
6. Report back the counts: units added / moved / sold, and invoices inserted vs updated.

## Technical details

- Match on `vehicle_units.frame_number` within the Balu Honda dealer; upsert rather than delete-and-reload.
- Branch resolution uses `locations.code` (MAINLOCATION, PERAVURANI, AYYAMPETTAI, ORATHANADU, THIRUVAIYARU, THIRUKATTUPALLI, SENGIPATTAI).
- Executives are matched to `employees` by name within Balu Honda; unmatched DSE names are reported, not auto-created.
- Invoices upsert into `sales_invoices` keyed on the unit + invoice number, linking `customer_id` where the customer already exists.
- No writes to `leads`, `sales_bookings`, or `sales_allocations` other than leaving them as they are.
