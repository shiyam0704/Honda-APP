# Update Akshara stock from the 10 Sep opening stock report

## What the comparison shows

The uploaded Akshara report has 237 bikes, all "Received / Available" (220 at Mannargudi, 17 at Koothanallur).

Akshara in the app currently shows 235 available bikes, and every one of them matches the report exactly — same branch, no extras, no wrong statuses.

Only two bikes from the report are missing:

| Frame | Model | Branch in report |
|---|---|---|
| ME4JK441GSW007049 | DIO 125 SMART OBD2B, Parl Dep Ground Grey | Mannargudi |
| ME4JK371JSG012491 | ACTIVA DLX-AE OBD2B, Mat Steel Black | Mannargudi |

Both of these currently sit under Balu Honda marked "Written Off" — they were removed during an earlier Balu clean-up even though they belong to Akshara.

## What I will do

- Add these two bikes back into Akshara stock at the Mannargudi branch (their records already exist in the system under Balu Honda as written off, so they will be moved back rather than duplicated).
- Set them to Available / Received, keeping their engine number, load reference, and dates as in the report.
- No write-offs will be used, and nothing else in Akshara stock will be touched.


## After the change

Akshara stock will show 237 available bikes: 220 at Mannargudi and 17 at Koothanallur, matching the report exactly. I will re-run the comparison to confirm zero differences.

## Technical notes

- Straight data update on the two `vehicle_units` rows (dealer, branch, status, physical status, load reference, dates); no schema changes, no new tables.
- Product/model/variant/colour links already exist for both models, so the catalogue links are reused.
- Verification: re-run the frame-by-frame diff of file vs app for Akshara and confirm 0 missing / 0 extra / 0 branch mismatches.
