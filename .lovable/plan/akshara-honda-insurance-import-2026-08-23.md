# Akshara Honda insurance import

## What the file contains

`AKSHARA_INSURANCE_REPORT_copy.xlsx` has 6 sheets, one per insurer, 477 policy rows (476 unique chassis numbers):

| Sheet | Rows |
|---|---|
| UNITED INDIA | 345 |
| RELIANCE | 51 |
| NATIONAL | 37 |
| RAYOL INSURANCE | 14 |
| ORIENTAL INSURANCE | 10 |
| SHRIRAM | 20 |

Each row carries customer name, phone, chassis no, engine no, policy number, policy/effective date, model and premium.

## Match check already run

- 84 chassis numbers match a vehicle unit that has a (non-cancelled) invoice — all 84 belong to Akshara Honda.
- 0 of them already have an insurance record, so there is nothing to overwrite.
- The remaining 392 rows are older policies for vehicles that were never invoiced in this system (Akshara has only 104 invoices loaded), so they have no invoice to attach to.

## What I will do

1. Create insurance records for the 84 matched rows with:
   - Agency = sheet name (United India / Reliance / National / Rayol / Oriental / Shriram)
   - Policy number (leading apostrophes stripped)
   - Insurance date from the sheet's policy/effective date (handles both date cells and `dd.mm.yyyy` text)
   - No premium amount stored (only agency, policy number and date are kept)
   - Customer, dealer, branch, chassis and engine copied from the matched invoice/unit, invoice linked so the pipeline moves Invoice → Insurance and the Register button appears
   - Status `active` (policy number present)
2. Skip any duplicate policy number and any invoice that already has a policy.
3. Add any missing agency names to Insurance Agencies settings so the dropdown stays consistent.
4. Report back: created count, the 20 Akshara invoices still without a policy, and the count of file rows with no matching invoice.

## Technical notes

- Data insert only via `run_sql` on `public.sales_insurances`; no schema or code changes.
- Frame match: `upper(trim(chassis)) = upper(trim(vehicle_units.frame_number))`, invoice not cancelled, workspace scoped to the Honda workspace / AKSHARA Honda dealer.
- The 392 unmatched historical rows are left out rather than inserted as orphan records; say the word if you want them loaded as standalone policies without an invoice link.
