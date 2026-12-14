# Balu Honda stock update — 01-09-2026 opening stock

The uploaded file is a frame-level export: 674 frames (592 Received-OK, 82 In Transit). Comparing it to Balu Honda stock in the app (649 live units: 535 Available, 6 available, 78 In Transit, 30 allocated) gives the changes below. Data-only — no app code changes.

## What will change

| Change | Count |
|---|---|
| New frames to add (not in app) | 42 |
| Status corrections (In Transit ↔ in stock) | 41 |
| Branch/location corrections | 52 |
| Status case fix ("available" → "Available") | 6 |
| Unit sitting under Akshara that belongs to Balu | 1 |
| In app but not in the file — left untouched | 19 |
| Needs your decision | 1 |

### 1. New frames (42)
7 Dio Std Blk+Blk, 5 Dio Std Blk+Gray, 3 Shine 100 DX Athletic Blue, 6 Shine 100 DX Grey, 3 Shine 100 DX I Red, 6 Unicorn Mat Axis Gray, 10 Unicorn P Black (all In Transit), plus 1 Activa 125 Disc Pearl White and 1 NX200 R Red as received stock. All models/variants/colours already exist in the catalogue except NX200 R Red, which will be created. Units are added under a stock-sync purchase batch, exactly like the supplier import.

### 2. Status corrections (41)
- 39 frames the app shows as In Transit are Received-OK in the file → set to Available, placed at their file branch, received date set.
- 2 frames the app shows as Available are In Transit in the file → set In Transit, branch cleared.
- 1 allocated frame is In Transit in the file → flagged for your decision (see below), not changed automatically.
- 16 allocated frames are Received-OK in the file → allocation is kept, only the branch is corrected. Allocated/sold status is never overwritten by the supplier file.

### 3. Branch corrections (52)
Mostly the 39 units arriving out of transit, plus 8 Ayyampettai units shown at Main Location, 3 Main Location units shown at Orathanadu, 1 Thirukattupalli and 1 allocated Ayyampettai unit.

### 4. Dealer correction (1)
`ME4KC407ETA201122` is currently Available under Akshara Honda but appears in Balu's file. It moves to Balu Honda at its file branch.

### 5. Left untouched (19)
Frames the app still holds but the file no longer lists: 11 allocated and 8 available units. Nothing is removed — sales come from the retail file, so these stay as-is and are only listed for reference.

### 6. Needs your decision (1)
`ME4JK430DTG225306` is Sold in the app against a **draft, unnumbered invoice dated 31-Aug**, but the supplier file still shows it in stock. Either the draft invoice is wrong (unit should go back to Available) or the supplier file is behind. Default if you say nothing: leave it Sold and untouched.

## After the update
Balu Honda would hold 674 units in stock terms: 592 in stock/allocated at branches + 82 In Transit, matching the file frame-for-frame, plus the 19 app-only units that the file no longer carries.

## Technical notes
- Updates run as SQL data changes on `vehicle_units` (workspace `Balu Honda`), matched on `frame_number`.
- New units are inserted with a `purchases` batch (supplier HMSI, status received) and aggregated `purchase_items` per product so `stocks` / `stock_ledger` posting stays consistent; the NX200 R Red product is created first.
- Fields written: `vehicle_status`, `location_id`, `received_date`, `mrn_date`/`dispatch_date`, `manufacturing_date`, `dealer_id` (for the Akshara unit). Allocated/Sold statuses are preserved.
- Verification afterwards: frame-level diff re-run to confirm zero status/location mismatches and a status breakdown per branch.
