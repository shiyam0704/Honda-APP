# Remove the Total stock count from Stock Search / Current Stock

## What changes

1. **Summary bar**: drop the big total number. The bar keeps its label (what is being counted) and the four separate figures: Available, In Transit, Booked, Allocated.
2. **List tables** (model / variant / colour levels): remove the "Total" column, keeping the four count columns.
3. **Tiles**: unchanged — they already show only the four count pills, no total.

## In Transit stays In Transit

The counting rule already in place is kept and confirmed: a unit that is in transit is counted as In Transit even when it is allocated or booked, and it only leaves that bucket once it is received. It is never added to Available.

## Technical notes

- File: `src/components/stocks/CurrentStockView.tsx`
  - Summary bar (~line 988): remove the total figure; keep the label line and breakdown row.
  - `totals` memo (~line 724): drop the `total` field.
  - `CountsTable` header/body (~lines 205, 222): remove the Total `<th>` and the summed `<td>`.
- Classification stays in `unitBucket()` in `src/lib/stock-fields.ts`, which already gives transit priority over allocated/booked — no change needed there.
- Display-only change; no data, query or schema work.
