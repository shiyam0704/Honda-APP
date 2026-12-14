# Balu Honda stock check — 02-09-2026 report vs app

The uploaded file has 665 frames (625 Received-OK, 40 In Transit). Balu Honda in the app holds 682 live units (605 Available, 2 "available", 36 allocated, 40 In Transit). The two are almost identical — no missing frames and no status conflicts.

## What matches

- All 665 file frames exist in the app; none of them is wrongly marked Sold.
- In Transit is exact: the same 40 frames in both, under the same load references.
- 25 allocated units in the app also appear in the file — correct, allocation keeps the unit in stock.

## Differences found (26 frames)

| Difference | Count |
|---|---|
| Branch wrong in app (shown at Main Location, file says Ayyampettai) | 8 |
| Branch wrong in app (no branch set, file says Thiruvaiyaru) | 1 |
| In app but not in the file | 17 |
| Status written in lower case ("available") | 1 |

### 1. Branch corrections (9)
Eight units sit at MAINLOCATION in the app but are at AYYAMPETTAI in the file:
ME4JK430HTG312705, ME4JK430HTG309961, ME4JK364FTG015437, ME4JC85MHTG194643, ME4JC85MHTG183725, ME4KC407HTA250194, ME4KC407HTA250587, ME4KC407HTA249903.
One allocated unit, ME4JK420HTW015556, has no branch in the app; the file places it at THIRUVAIYARU. Its allocation is kept, only the branch is set.

### 2. In app but not in the file (17)
11 allocated and 6 available units the file no longer lists. Nothing gets deleted — allocated units are legitimately held for customers, and the available ones need your call:
ME4MC56EDTA012284, ME4JK441GSW007049, ME4KC407HTA250195, ME4MC56ELSA010128, ME4JK371JSG012491, ME4KC407ETA201122.

Note: ME4KC407ETA201122 is the Akshara frame from the earlier issue — it is still under Balu and, as expected, is not in Balu's own file. It should go back to AKSHARA Honda / Mannargudi.

### 3. Case fix (1)
ME4JK430HTG305400 is stored as "available" instead of "Available".

## Proposed actions

1. Apply the 9 branch corrections.
2. Fix the 1 lower-case status.
3. Move ME4KC407ETA201122 back to AKSHARA Honda / Mannargudi (honouring transfer ST-0030).
4. Leave the remaining 16 app-only units untouched and list them for your review.

## Technical notes

- Data-only changes on `vehicle_units` scoped to the Balu Honda dealer, matched on `frame_number`; fields touched are `location_id`, `vehicle_status`, and `dealer_id` for the one Akshara unit. Allocated and Sold statuses are never overwritten.
- Verification afterwards: re-run the frame-level diff and confirm zero status/branch mismatches, plus a per-branch count breakdown.
