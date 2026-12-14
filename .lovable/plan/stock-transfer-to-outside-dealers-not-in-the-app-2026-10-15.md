# Stock transfer to outside dealers (not in the app)

## What changes

**New Stock Transfer form**
- New "Transfer to" choice: **Our dealer** (today's behaviour) or **Outside dealer**.
- Outside dealer: pick a saved outside dealer name or type a new one. Names are remembered for next time and can be edited later (Settings > Outside dealers, plus an edit pencil next to the name in the transfer).
- Vehicle selection works exactly as today (frame/engine search from the From branch).

**What happens to the vehicle**
```text
Draft      unit stays in our branch
Dispatch   unit leaves our stock -> status "Transferred out" (no dealer/branch of ours)
Cancel     unit returns to the source branch, Available
```
- No "Receive" step for outside dealers — dispatch completes the transfer (status shows **Sent out**).
- Transferred-out units disappear from BH/AH Available, In Transit, Aged and Free stock counts, but stay searchable in Stock Search with the outside dealer's name.

**Lists and downloads**
- Transfers table "To" column shows the outside dealer name with an "Outside" tag; filter chip "Outside dealer".
- Excel download includes the outside dealer name.

**Dashboard**
- New KPI card **"Transferred to other dealers"** for the selected period (counts by dispatch date), clickable to a breakdown by outside dealer and model. Shown on the main Dashboard and Stock Dashboard, respecting the dealer filter (source dealer).

## Technical details
- Migration: new table `external_dealers` (workspace_id, name, code, is_active) with GRANTs + RLS (members read, managers+ write). Add nullable `to_external_dealer_id` to `stock_transfers`; add status `sent_out` to check constraint.
- `dispatch_stock_transfer`: when `to_external_dealer_id` set, set units `vehicle_status/physical_status = 'Transferred Out'`, `dealer_id`/`location_id = NULL`, post stock_ledger outward movement, mark transfer `sent_out`. `cancel_stock_transfer` restores source as today.
- Stock bucket logic (`isUnitInTransit`, current stock queries) treats `Transferred Out` like sold — excluded. Add test in `stock-transit-bucket.test.ts`.
- `stocks.transfers.tsx`: destination mode toggle, external dealer combobox with inline create/rename; skip `DealerBranchSelect` for To when outside. Permissions: source-dealer managers only (existing rule).
- `stock-xlsx.ts`: To column uses external name. Dashboard queries: count transfers with `to_external_dealer_id` in range.
