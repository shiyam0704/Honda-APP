# August insurance import (4 insurers)

## What the file contains

Each sheet in `AUGUST_MONTH_INSURANCE_REPORT.xlsx` is one insurance company, 365 policies total:

| Sheet | Rows | Policy number | Match key |
|---|---|---|---|
| ROYAL SUNDARAM | 50 | POLICY | CHASSISNO (frame) |
| RELIANCE | 209 | PolicyNo | ChassisNo (frame) |
| SHRIRAM | 34 | Policy Code | Vehicle Chassis No. |
| ORIENTAL | 72 | policy_number | mobile_number + customer name (no frame in sheet) |

Insurance date comes from each sheet's own start/issue date column (INCEPTIONDATE, PolicyStartDate, Policy Start Date, transaction_date_derived).

## Match check already run against Balu Honda

- Frame sheets: 292 unique frames, **270 matched** to an invoiced unit, 22 not found.
- Oriental: 72 mobiles, **53 matched** to an invoice customer phone, 19 not matched by phone (will retry on customer name, remainder reported).

## What I will do

1. Create insurance records (`sales_insurances`) for every matched row, filled with:
   - Insurance company = sheet name (Royal Sundaram / Reliance / Shriram / Oriental)
   - Policy number (cleaned: leading apostrophes stripped)
   - Insurance date from the sheet
   - Customer, dealer, branch, frame and engine copied from the matched invoice/unit, and the invoice linked so the pipeline moves Invoice → Insurance and the Register button appears.
2. Skip rows where the invoice already has an active policy (no duplicates), and skip duplicate policy numbers.
3. Oriental matching order: exact mobile against invoice phone → then customer record mobile → then normalised customer name. Anything still ambiguous is left out, not guessed.
4. Report back the exact counts: created, skipped as already insured, and the unmatched rows listed with frame / customer / policy number so you can fix them manually.

## Technical notes

- Insert via a single migration/batched inserts scoped to workspace `Balu Honda`.
- Frame match: `upper(trim(frame)) = upper(vehicle_units.frame_number)`, invoice must not be cancelled.
- Phone match: digits-only suffix comparison on `sales_invoices.customer_phone`.
- `status = 'active'`, `cover_start_date`/`cover_end_date` left null (per the 3-field insurance form).
