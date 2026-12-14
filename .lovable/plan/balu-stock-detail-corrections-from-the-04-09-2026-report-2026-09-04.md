# Balu stock — detail corrections from the 04-09-2026 report

## What matches already

All 621 bikes in the report exist in Balu stock in the app, with the same branches (619 on the floor, 2 in transit) and the same load reference numbers. Nothing is missing and there are no extra bikes.

## What is different

| Detail | Bikes affected | What is wrong |
|---|---|---|
| Engine number | 1 (frame ME4JK362DTG154872) | The app holds a frame-style number (ME4JK362FTG184558) instead of the real engine number JK36EG2154938 |
| Manufacturing date | 34 | Dates differ from the report by a few days |
| Dispatch date | 42 | App shows dates from June; the report shows the real dispatch dates (mostly 26-Aug-2026) |

These only affect ageing and dispatch reporting — no bike status, branch, booking, or sale is involved.

## What I will do

- Correct the one wrong engine number to the value in the report.
- Update the manufacturing dates for the 34 bikes to the report values.
- Update the dispatch dates for the 42 bikes to the report values.
- Nothing else changes: no status changes, no branch moves, no write-offs, no touching sold bikes.

## After the change

Every bike in the report will match the app on branch, status, load reference, engine number, manufacturing date, and dispatch date. I will re-run the comparison to confirm zero differences.

## Technical notes

- Data-only update on `vehicle_units` rows for the affected frames (`engine_number`, `manufacturing_date`, `dispatch_date`); no schema change.
- Only rows in this dealer with a live status (not sold, not written off) are touched.
- Verification: re-run the frame-by-frame field diff of file vs app for Balu.
