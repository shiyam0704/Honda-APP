# Full check of the four reports against the app

I compared every row of all four files with the app, bike by bike and invoice by invoice.

## What already matches perfectly

| Check | Result |
|---|---|
| Balu sales 01–04 Sep (55 invoices) | 55/55 match — same invoice numbers, dates and bikes |
| Akshara sales 01–04 Sep (17 invoices) | 17/17 match |
| Akshara stock (237 bikes) | All 237 present, correct branches, correct engine numbers |
| Balu stock (621 bikes) | All present, no extras, engine numbers, load references, manufacturing and dispatch dates all correct |

## What is different

**1. Akshara — day and month swapped on some dates**

- 42 bikes have the manufacturing date swapped (report 03-Aug, app shows 08-Mar)
- 78 bikes have the dispatch date swapped (report 02-Sep, app shows 09-Feb)

Nothing else about these bikes is wrong. It only distorts their ageing.

**2. Balu — 2 bikes should still be in transit**

ME4JK431JSG009793 and ME4JK441KSW013691 are "In Transit" in the report but show as received and available in the app.

**3. Balu — 1 bike in the wrong branch**

ME4JK422HTG059811: report says Main Location, app has it at Thirukattupalli.

**4. One bike sold after the report**

ME4JC94FHTG136214 is in the 04-Sep report but was invoiced on 05-Sep in the app. That is correct, not an error — the report is a day older.

**5. The 4 "Written Off" bikes**

ME4MC56ELSA010128, ME4MC56EDTA012284, ME4MC56ELSA010139, ME4JK430FTG265752 appear in none of these files and in no sale. They stay out of stock.

## What I will do

- Correct the swapped manufacturing dates on 42 Akshara bikes and dispatch dates on 78 Akshara bikes to the report values.
- Put the 2 Balu bikes back to In Transit (no branch, no received date), so Balu reads 619 on the floor + 2 in transit.
- Move ME4JK422HTG059811 to Main Location.
- Rename the 4 "Written Off" bikes to **Not in stock** and make that an explicit out-of-stock state so it can never be counted as available, in transit, booked, allocated, damaged or sold.
- Fix the date reading in the stock import so a future upload cannot swap day and month again.
- Leave every sale, booking and allocation untouched. No write-offs.

## After the change

Re-running this same comparison should show zero differences on both stock files and both sales files, apart from the one bike legitimately sold on 05-Sep.

## Technical notes

- Data updates on `vehicle_units` only: `manufacturing_date` / `dispatch_date` for the 120 Akshara rows; `vehicle_status`, `physical_status`, `location_id`, `received_date` for the 2 Balu transit rows; `location_id` for one Balu row; status label for the 4 out-of-stock rows.
- `src/lib/stock-fields.ts`: add `isOutOfStock()` (`written off`, `not in stock`) checked first in `unitBucket()` and excluded from `isFloorStock()`.
- Date parsing: normalise Excel date cells to real dates in the stock/transit import (`src/lib/stock-xlsx.ts` / `src/lib/supplier-import.ts`) instead of relying on locale-dependent string parsing.
- Verification: re-run the frame-by-frame diff for both dealers and the invoice diff for both sales files.
