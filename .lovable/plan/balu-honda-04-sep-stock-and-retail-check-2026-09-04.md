# Balu Honda — 04-Sep stock and retail check

I compared both uploaded reports (stock and retail, 04-09-2026) with Balu Honda in the app.

## Stock — almost a perfect match

- 621 bikes in the file, all 621 found in the app.
- Every branch matches (Thanjavur main, Peravurani, Ayyampettai, Orathanadu, Thiruvaiyaru, Thirukattupalli, Sengipattai, Service).
- All load reference numbers match; both in-transit bikes agree.

Only these need fixing:

1. **ME4JK422HTG059775 (DIO)** — still shows as allocated, but it was invoiced on 01-Sep. It should be marked Sold and taken out of available stock.
2. **ME4JC85MFTG163988 (SHINE 125)** — shows as available, but the retail report says it was sold on 04-Sep (see below). It should become Sold, not written off.
3. **ME4JK362GTG208847** — the file shows it received at Thanjavur main; the app still carries a stale "in transit" marker on it.
4. **12 bikes with untidy status wording** — 4 lowercase "allocated", 5 marked Sold but physically "Available", 1 Available but physically "Sold", 1 "Received OK", 1 blank. Counts are unaffected, but bikes can show in the wrong list.

## Retail — 55 sales in the file, 54 in the app

Dates: 6 on 01-Sep, 18 on 02-Sep, 15 on 03-Sep, 16 on 04-Sep. All are live (none cancelled).

1. **1 sale missing**: TN14000226V02316, R KUZHANDHAIVADIVEL, frame ME4JC85MFTG163988, 04-Sep. Needs to be created and the bike marked sold.
2. **3 wrong dates**: TN14000226V02307, TN14000226V02310, TN14000226V02311 show 04-Sep in the app but 03-Sep in the report.
3. **6 wrong invoice numbers** — the app holds a booking-style or frame-number placeholder instead of the real invoice number:
   - ME4JK364GTG035352 → TN14000226V02308
   - ME4JK420HTG065607 → TN14000226V02314
   - ME4JC94EGTD209738 → TN14000226V02318
   - ME4JK420HTG065597 → TN14000226V02320
   - ME4KC407HTA250177 → TN14000226V02323
   - ME4JK420HTG065589 → TN14BA0226V00239
4. No extra sales in the app that are missing from the report.

## What I will do

1. Create the missing 04-Sep sale for R KUZHANDHAIVADIVEL and link frame ME4JC85MFTG163988, marking it sold.
2. Correct the 3 invoice dates to 03-Sep and update the bikes' sold dates to match.
3. Replace the 6 placeholder invoice numbers with the real ones from the report.
4. Mark the invoiced DIO (ME4JK422HTG059775) as Sold and close its allocation.
5. Clear the stale in-transit marker on ME4JK362GTG208847.
6. Tidy the 12 inconsistent status entries so status and physical status agree.

After this Balu will show: 619 bikes on the floor, 2 in transit, and September retails of 6 / 18 / 15 / 16 for 01–04 Sep, matching both reports exactly.

## Technical notes

- Data-only changes to `vehicle_units`, `sales_invoices` and linked `sales_allocations`. No schema or code changes.
- Matching on `frame_number` within dealer BH; invoice date is treated as the sale date and mirrored to `vehicle_units.sold_date`.
