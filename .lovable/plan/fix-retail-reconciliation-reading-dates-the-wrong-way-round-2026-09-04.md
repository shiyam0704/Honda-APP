# Fix Retail Reconciliation reading dates the wrong way round

## What is happening

The Akshara September file is correct and the app is correct, but the check reads the file's sale dates with the day and month swapped:

- 1 Sep 2026 is read as 9 Jan 2026
- 2 Sep 2026 is read as 9 Feb 2026, and so on

Because of that, the check thinks the file covers January to April, looks at the app for that period, finds nothing (`0 live invoices in app`), and reports all 17 sales as "In file, not invoiced in app". The safety note on each row ("this bike is already marked sold") is the app correctly telling you those sales already exist.

Cause: the spreadsheet stores real dates, but the file reader turns them into short US-style text (9/1/26) before the date is understood, and the reader then assumes day-first.

## The fix

1. Read date cells as real dates
   - Read the retail and stock files keeping true date values instead of re-formatted text, so 1 Sep stays 1 Sep regardless of how the sheet displays it.
   - Accept a real date value directly in the date parser; keep the existing text handling for CSV files that only contain text.

2. Make text dates unambiguous
   - Keep day-first for dd/mm/yyyy text (the Indian format used in these reports), and continue to auto-correct when the day is clearly over 12.
   - Show the file dates in the app's normal date style in the comparison table so a swap like this is visible at a glance.

3. Verify against this file
   - After the fix, the same Akshara September upload should read 1–4 Sep, match the existing app invoices, and show no false "not invoiced in app" rows.

## Technical notes

- `src/components/app/ImportExportBar.tsx`: add a date-safe read option (`cellDates: true` with `raw: true` for date cells) used by the reconciliation readers; existing importers keep their current behaviour.
- `src/lib/retail-recon.ts`: `parseRetailDate` accepts `Date`/ISO datetime and returns `yyyy-mm-dd` in app time (Asia/Kolkata) without a day shift; `parseRetailRows` picks the raw cell value.
- `src/lib/stock-recon.ts`: same treatment for any date columns it reads.
- Add unit tests covering Excel date cells, `1/9/2026` style text, and `01-09-2026` text.
- No schema or data changes.
