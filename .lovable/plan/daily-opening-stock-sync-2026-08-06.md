# Daily Opening-Stock Sync

Today's importer only creates new units and silently skips every frame it already has, so re-uploading the daily opening-stock file appears to "do nothing". Also, several headers in your file are not recognised at all, so their data is dropped even for new rows.

## Headers currently missed in your file

| Column in the file | Status today |
|---|---|
| `VECHICLE STATUS` (spelled without the "hi") | not read — status lost |
| `STATUS` (booking status) | not read |
| `ONE MORE STATUS` | not read |
| `LOCATION`, `BOOKING DATE`, `EXE.NAME`, `Customer Name`, `SOLD DATE` | read |
| `CURRENT DATE`, `MANUFACTURING AGE`, `DISPATCH AGE` | ignored on purpose — ages are always computed live from the dates |

These aliases get added so every column in your daily file lands in the app.

## New: Stock Sync

A "Sync stock file" action in Stocks (and the Smart Assistant can hand the file to the same flow) that compares the uploaded file against what is already in the app, **matching on frame number**:

1. **New units** — frames not in the app → created, exactly like today's import (dealer/branch or In Transit, product/model/variant/colour matching, purchase batch created).
2. **Changed units** — frames already in the app whose location, vehicle status, booking date/status, executive, customer, sub-status, sold date, MRN or dispatch date differ → updated.
3. **Unchanged units** — skipped.
4. **Frames in the app but not in the file** — only listed for information. Nothing is removed; sales come from your separate sales file.
5. **Problem rows** — missing frame/engine, unknown product, unknown branch, unmatched executive → listed and skipped.

Nothing is written until you press Apply.

## The review screen

After the file is parsed you see counts and expandable lists:

```text
Rows in file        570
New units            42     [view]
Changed units        18     [view]  frame · field · old -> new
Unchanged           505
In app, not in file   7     [view]  (information only)
Problem rows          5     [view]  reason per row
```

Changed units show a per-field before/after line so you can see exactly what will move (e.g. `ME4JK...489 · Location: In Transit -> Kovilpatti`, `Status: In Transit -> Received-OK`).

Location changes also post the matching stock movement so branch-wise stock stays correct, and a unit that leaves In Transit gets its received date set.

## Smart Assistant

Uploading the same file in chat produces the same summary as a plan card; confirming it runs the identical sync, so both routes behave the same and neither writes without confirmation.

## Technical notes

- `src/lib/supplier-import.ts`: add aliases `VECHICLE STATUS`, `STATUS`, `ONE MORE STATUS`, `FRAME NUMBER`, `ENGINE NO`, `MRN DATE`, `DISPATCH DATE`; treat `CURRENT DATE`/age columns as ignored.
- New `src/lib/stock-sync.ts`: `diffStockFile(rows, existingUnits)` → `{ created, updated: {id, changes[]}, unchanged, missing, problems }`, matching on normalised `frame_number` (engine as fallback), comparing a fixed field list.
- New `src/components/stocks/StockSyncDialog.tsx`: file picker + dealer/branch selector + the review table + Apply. Reuses product/employee/location maps and the unit-insert mapping already in `SupplierImportDialog.tsx` (extracted into a shared helper so both stay in step).
- Apply performs chunked `insert` for new units and chunked `update` per changed unit; location changes go through the same path as the existing bulk-receive so `stocks`/`stock_ledger` stay consistent.
- Assistant: add a `sync_stock_file` op in `src/lib/assistant/ops.ts` + `apply.functions.ts` that reuses `diffStockFile`, so the plan card shows the same counts.
