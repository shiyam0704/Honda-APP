# Balu Honda update — 12 August stock + August retail

Rechecked against the latest files (stock as of 12 Aug, retail through 11 Aug). The stock file's 571 rows match your three decisions exactly — `ME4JK430GTG278784` is gone, `ME4JK422HTG057148` is present, and `ME4JK430DTG225306` is still listed. Retail holds 182 invoices (1–11 Aug). Every available unit in the app appears in one of the two files, so nothing is left unaccounted for after this run.

Balu Honda currently holds 751 units (599 available/in-transit, 152 sold).

| Check | Result |
| --- | --- |
| Stock file rows | 571, all Received-OK, all already exist in the app |
| Retail rows | 182 invoices (1–11 Aug); 150 already imported, **32 new** |
| Units still In Transit in the app | 34 (31 appear as received in the stock file, 3 were retailed) |
| Frames in retail but missing from the app | 3 |
| Branch/location differences vs file | ~100 units |


## 1. Receive the 34 in-transit units

31 of them are listed as Received-OK in the 12-Aug stock file and 3 appear in the retail file, so none are still in transit. They get status Received-OK, received date from the file's MRN date, plus refreshed manufacturing / MRN / dispatch dates and HMSI load reference. **In transit drops to 0.**

## 2. Fix branch locations (100 units)

Branch set from the file's LOCATION column:

| File LOCATION | Branch |
| --- | --- |
| MAINLOCATION (301) | Balu Honda Thanjavur |
| PERAVURANI (71), AYYAMPETTAI (50), THIRUKATTUPALLI (32), ORATHANADU (27), THIRUVAIYARU (24), SENGIPATTAI (18) | matching branch |
| SHOWROOM DISPLAY / OUTSIDE / TESTDRIVE, WORKSHOP, DEMO VAN, BIGWING (48) | Balu Honda Thanjavur, with the original text kept as the operational location |

## 3. Add the 3 missing units

`ME4HC155HSG000227`, `ME4JC94FGTG132713`, `ME4JK362KSG107740` are retailed but were never loaded as stock. They are created from the retail row's model / variant / colour and immediately marked sold, so they never inflate on-hand stock.

## 4. Import the 32 new retail rows (8, 10 and 11 Aug)

3 rows on 8 Aug, 21 on 10 Aug, 8 on 11 Aug, across 14 executives (all already exist as employees). For each row: customer record, booking, allocation to the exact frame/engine, invoice (purchase type, financier, hypothecation, booklet, insurance, reference no), and a registration only where a permanent registration number is present. The unit is then marked Sold with sold date, booking date, customer name and executive.

August retail then reads **182 invoices / 182 sold units**.

## 5. Bookings marked in the stock file

49 stock rows carry `BOOKING`. Their units get booking date, booking status, executive and customer name so they show as booked in stock views. No invoice is created for them — they are not retailed.

## 6. Three exceptions (confirmed)

- `ME4JK430DTG225306` — **returned to stock**: its 7-Aug sale records are removed and the unit goes back to Received-OK at its branch from the stock file.
- `ME4JK430GTG278784` — **stays sold**; left out of stock even though it appears in the stock file.
- `ME4JK422HTG057148` — **stays in stock** as available at Thanjavur.

With those choices, available stock lands at exactly **571** — matching the 12 Aug stock file row for row.


## Technical notes

- Data-only load; no schema or code change.
- Frame number is the match key, so re-running either file will update rather than duplicate.
- Writes: `vehicle_units` (status, received/MRN/dispatch/manufacturing dates, load ref, `location_id`, `inventory_location`, booking + sold fields), then `customers`, `sales_bookings`, `sales_allocations`, `sales_invoices`, `sales_registrations`.
- Dates parsed from the files as-is; no purchase batches are created since every unit already exists.
