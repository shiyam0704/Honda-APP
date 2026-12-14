# Accept both dealer load-plan formats

Yes — the new file is understandable. It is a wide plan: each load is a column, while each model/variant/colour is a row. The existing file uses one row per load item. The new sheet contains 11 loads of 40 bikes each (440 total); three loads were dispatched in August and eight have dispatch dates from September 2026 onward. Its stock, retail and money figures must not become planned bikes.

## Changes
1. Keep the current row-by-row upload working unchanged. Detect the new wide layout automatically when a sheet has the load references across the top and vehicle details down the left.
2. Read each load reference, its dispatch date and its positive quantities by model, variant and colour. Carry down omitted model, variant and category labels; ignore subtotal/grand-total rows and the physical-stock, retail, total and financial columns. Interpret the two dates in each header using the same payment-then-dispatch order as the existing factory plan. Use the sheet's `RECEIVED` / `INTRANSIT` markers where shown.
3. Feed both layouts into the same dealer-specific upload preview, catalogue matching and save flow. For this upload, keep only loads with a dispatch date of **1 September 2026 or later** (including October); skip the three August loads. Preserve the selected dealer boundary and the existing optional replacement behavior; never infer a dealer from a load number or upload automatically.
4. Add tests using both layouts, including the new file's 11 × 40 reconciliation, date/status handling, subtotal exclusion, and September-onward selection. Check that the existing flat-format file still parses and uploads correctly.

## Technical details
Extend `parseLoadPlanFile` with layout detection and a wide-sheet parser producing the existing `ParsedLoadPlan` structure. Prefer the flat `OVERALL PLAN DATA` sheet when present, and otherwise select a recognizable wide sheet. Apply the September 2026 cutoff in the upload preview for this file rather than letting today's month exclude September loads. Keep financial values out of parsed output. Show an actionable error for an unrecognized sheet instead of silently saving incorrect counts. No database changes.
