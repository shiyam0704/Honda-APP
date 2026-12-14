# Balu Honda in-transit update — 01-09-2026 file as final

The uploaded file lists 80 frames, all Physical Status "In Transit", under two loads: 2608-4T3-02329 (40) and 2608-3F-04270 (40). The app currently shows 81 in transit. Taking the file as final, here is what changes. Data-only — no app code changes.

## What will change

| Change | Count |
|---|---|
| Load reference / dispatch details filled in on units that have none | 40 |
| Load reference corrected to the file's value | up to 39 |
| Allocated unit that the file still shows in transit | 1 |
| In app as in-transit but not in the file | 2 |
| Already correct, no change | rest |

### 1. Load reference backfill (40)
The 40 units created from yesterday's opening-stock reconciliation have a blank load ref and a placeholder dispatch date of 01-09-2026. Each gets its real HMSI load reference, dispatch date, MRN/manufacturing date, HMSI invoice no and truck number from the file. After this they appear under their proper load in the In Transit dropdown.

### 2. Load reference corrections
Units already carrying 2608-4T3-02329 / 2608-3F-03303 are re-stamped with the load reference the file gives for that exact frame, so both loads end at 40 units each and the dropdown matches HMSI.

### 3. Allocated unit (1)
`ME4JK420HTW015556` is allocated to customer VIGNESH in the app but the file shows it in transit. The allocation is kept — only its load/dispatch details are corrected. Allocated and sold units are never pushed back to In Transit automatically.

### 4. In app but not in the file (2)
`ME4JK423HTG034699` (load 2608-3F-01566, dispatched 21-08-2026) and `ME4JK431KSW024787` (load 2510-4F-01425, dispatched 19-10-2025) are in transit in the app but absent from the file. Since the file is final, these two are treated as no longer in transit and are moved out of the transit list — flagged in the verification output so you can confirm which branch actually received them.

## After the update
Balu Honda holds exactly 80 units in transit — 40 under 2608-4T3-02329 and 40 under 2608-3F-04270 — matching the file frame for frame, with every unit selectable by load reference.

## Technical notes
- SQL data updates on `vehicle_units` for the Balu Honda workspace, matched on `frame_number`.
- Fields written: `hmsi_load_ref`, `dispatch_date`, `mrn_date`, `manufacturing_date`, `engine_number` (where blank), truck/invoice reference fields; `vehicle_status` left as-is except for the two frames in section 4.
- No inserts needed — all 80 file frames already exist in the app.
- Verification afterwards: frame-level diff confirming 80 in-transit units and per-load counts of 40/40.
