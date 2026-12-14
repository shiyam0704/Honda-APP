# Retail Reconciliation: match on frame and invoice number, then fix the date

## What the data says right now

Checked the Akshara September file against the app: all 17 sales in the file exist in the app with the same invoice numbers and frames. The same holds for the 4 September Balu report (55 rows, 55 invoices). So the sales are right — the trouble is that the page currently uses the dates it reads from the file to decide which app sales to compare, and those dates can be misread, so genuine sales look missing.

## What to change

1. Match only on frame number and invoice number
   - The comparison keys on the frame number first, then the invoice number. The date plays no part in deciding whether a sale is found.
   - Drop the date window entirely: every live sale of that dealer is available for matching, so a sale can never be reported missing because of a date.

2. Once matched, the date is corrected from the file
   - When the app's date differs from the file's, the row shows both and offers the file's date; applying it also updates the bike's sold date.
   - Rows whose date in the file cannot be read are shown as "No date in file" and are simply left alone.

3. Read the date straight from the sheet, ignoring the device clock
   - Take the day, month and year the sheet holds, with no time-zone conversion, so 01-09-2026 15:10 is always 1 September on any device.
   - Text dates keep day-first reading for Indian reports, with automatic detection when a file is written month-first.

4. Show what was read
   - After the file is chosen: rows read, and the first and last sale date found, in the app's usual date format — so a misread file is obvious immediately.

5. Same date reading for the Stock Reconciliation upload, so a stock file cannot land a bike on the wrong day either.

## Technical notes

- `src/lib/retail-recon.ts`: `reconcileRetail` matches by normalised frame, falling back to invoice number; remove any date-based gating. `parseRetailDate` converts Excel serials with pure arithmetic (no `Date` construction) and still accepts `Date`/ISO/day-first text; tests cover afternoon and early-morning serials under UTC and IST.
- `src/routes/c.$slug/uploads_.retail.tsx`: delete the `span` filter so all live dealer invoices are compared; add the read summary (row count, first/last date via `formatDate`).
- `src/components/app/ImportExportBar.tsx`: `readSheetRowsDated` returns raw values (serials) instead of `cellDates`; `readSheetRows` stays as is for other importers.
- `src/lib/supplier-import.ts`: reuse the same serial conversion for received / MRN / dispatch dates, keeping month-first detection for text files.
- No schema changes, no data changes, no write-offs.
