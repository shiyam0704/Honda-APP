# Akshara: retails 104 vs lead-app 102, and a date-parsing bug

## What the check found

Matching each Akshara invoice to the imported lead-app enquiries on mobile number (and confirming with customer name):

- 104 invoices exist in Sales for AKSHARA Honda.
- 102 of them match an enquiry whose stage is Invoiced — an exact one-to-one match on both mobile and name.
- 2 invoices have no enquiry at all in the uploaded file:
  - TN60000126V00748, 04-Aug-2026, DINESHBABU S, 9092136735
  - TN60000126V00747, 04-Aug-2026, CHANDRAPRASATH P, 8098283322
- No enquiry marked Invoiced is missing an invoice (0 orphans on that side).

So the app is not losing rows. The lead-app export simply has no enquiry for those two walk-in sales, so the lead report can only ever show 102.

## Second issue found during the check

Imported enquiry dates are being read as month/day instead of day/month. Evidence in the stored data: 30 enquiries carry future dates and the range runs to 12-Dec-2026, which is impossible for an export taken today. A row shown as 09-08 is 9 August read as 8 September. This shifts records out of every date filter on the Lead Dashboard and Executive Performance pages. Also, 71 rows have no enquiry date at all.

## Proposed work

1. Fix the import date parsing: treat portal dates as day-first (dd/mm/yyyy and dd-mm-yyyy, with or without a time part) instead of letting the browser guess. Applies to created, quotation, booking, invoiced, test-ride and follow-up dates.
2. Repair the already-imported rows with a one-off correction so existing enquiries stop sitting in the wrong month, then re-verify the min/max date range looks sane.
3. Add a small reconciliation panel on the Leads pages: "Retails in Sales: 104 · Matched to enquiries: 102 · Not in lead app: 2", with the two unmatched invoices listed by number, date, customer and mobile so the branch can raise the missing enquiries in the portal.
4. Match on mobile first, then fall back to a normalised customer-name match, so a mistyped number still reconciles.

## Technical notes

- Date parsing lives in `toIso`/`toDate` in `src/lib/lead-enquiries.ts`; add an explicit day-first parser before the `new Date(s)` fallback and keep the existing Excel serial-number path.
- The correction pass rewrites `enquiry_date`, `quotation_date`, `booking_date`, `invoiced_date`, `last_follow_up_date` and `next_follow_up_date` on `lead_enquiries` for rows whose stored day/month pair is unambiguously swapped; ambiguous pairs (day and month both <= 12) are safest re-derived by re-uploading the enquiry export after the parser fix.
- The reconciliation panel reads `sales_invoices` (dealer-scoped) against `lead_enquiries` on `mobile_norm`; no schema change needed.
