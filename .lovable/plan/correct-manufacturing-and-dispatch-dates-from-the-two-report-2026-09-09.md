# Correct manufacturing and dispatch dates from the two reports, and read all upload dates as DD-MM-YYYY

Nothing is added, removed or moved. Only the manufacturing date and dispatch date of units already in stock are corrected, plus a fix so future uploads never read a date in the wrong order.

## 1. Date correction for units in stock

Source of truth:

```text
STOCK_REPORT_02-09-2026    665 rows   Manufacturing Date
OPENING_STOCK-03-09-2026   650 rows   Manufacturing Date + Dispatch Date
```

Steps:

1. Match each report row to a unit already in the app by frame number (engine number as fallback).
2. For units the app shows as in stock (available, booked, allocated, damaged or in transit — not sold), compare the stored manufacturing date and dispatch date with the file.
3. Where they differ, set them to the file's value. Dispatch date comes from the opening-stock file, which is the only one carrying it.
4. Sold units, and any frame in the app that is not in these files, are left untouched.
5. I will show a summary before/after: how many manufacturing dates and dispatch dates changed, and a sample of the corrections (frame, old date, new date), so the ageing figures can be checked.

Unit age, ageing buckets and average manufacturing age recalculate from these dates automatically.

## 2. Uploaded dates always day-first

All report files come in DD-MM-YYYY. The app currently guesses the order from the file, so 05-09-2026 can be read as 9 May instead of 5 September and the age becomes wrong by months.

- Every upload lane (In Transit / supplier import, Stock Sync, Retail Reconciliation, Lead imports) reads dates strictly as day, month, year.
- The guessing step is removed, so a file with only low day numbers can no longer be misread.
- Spreadsheet uploads read the date as shown in the file rather than a value the spreadsheet already converted; two-digit years (05-09-26) stay 2026.

## 3. Technical notes

- `src/lib/supplier-import.ts`: drop `detectMonthFirst`; `parseDate` becomes day-first only and is applied to every date field; XLSX date columns read the displayed text, keeping the Excel-serial path (`fromSerial`) for numeric cells.
- `src/lib/retail-recon.ts`: `parseRetailDate` day-first only; remove the `monthFirst` parameter and its detection in `parseRetailFile`. The "value above 12 must be the day" safety stays.
- `src/lib/lead-enquiries.ts`: already day-first; align it on the shared helper.
- Tests for 05-09-2026, 05/09/26, 2026-09-05 and Excel serials; update the retail-recon tests that pass `monthFirst`. Verify with `bunx tsgo --noEmit` and `bunx vitest run`.
- Data fix: `UPDATE public.vehicle_units SET manufacturing_date = ..., dispatch_date = ...` matched on frame number within the Balu dealer, restricted to non-sold units, values taken straight from the report date cells. No inserts, no deletes, no status or branch changes.
