# Read the right sheet in the retail file

## Why it says 0 rows

Your file SEP_MONTH_RETAIL.xlsx has four tabs: EXECUTIVE, VARIANT, FINANCE (three small summary tables) and MAINSHET, which holds the actual 104 retail lines with Frame #, Invoice #, Invoice Date and customer.

The reconciliation screen always reads the **first** tab. That is EXECUTIVE — a summary with only "Row Labels" and a count — so no frames are found and the result is 0 rows.

## Changes

### 1. Pick the tab that has the retail data

Instead of blindly taking the first tab, the upload scans every tab and uses the first one that actually carries retail columns (a frame or chassis column, or an invoice number column). With your file that is MAINSHET, and all 104 rows come through.

### 2. Skip blank lead-in rows

Some HMSI exports start with one or two empty rows before the header line. The reader finds the row that holds the real column names and treats it as the header, so those files work too.

### 3. Say what was read

If no tab contains retail columns, the screen says so and names the tabs it looked at, instead of quietly reporting 0 rows. On success the toast keeps showing the row count and now also the tab name used.

## Technical notes

- `src/components/app/ImportExportBar.tsx`: add a `readRetailSheetRows`-style helper (or extend `readSheetRowsDated`) that iterates `wb.SheetNames`, converts each sheet with `sheet_to_json(..., { header: 1 })` to locate the first row whose cells include a frame/chassis or invoice-number alias, then re-reads that sheet with `range: <headerRowIndex>`, `defval: ""`, `raw: true`. Returns `{ rows, sheetName }`.
- Header detection reuses the alias lists already in `src/lib/retail-recon.ts` (`frame #`, `chassis no`, `invoice #`, …) — export them so both modules share one list; no change to `parseRetailRows`.
- `src/routes/c.$slug/uploads_.retail.tsx` `onFile`: use the new helper, throw a clear message when no sheet matches, and include the sheet name in the success toast.
- No database or schema change.
