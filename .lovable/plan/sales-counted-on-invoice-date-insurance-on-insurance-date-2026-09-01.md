# Sales counted on invoice date, insurance on insurance date

## Current state (verified)

This rule is already active across the app:

- Dashboards and reports filter invoices on `invoice_date`, not the entry timestamp, using the local-date helper `ymd()` so IST day boundaries are correct.
- Insurance uses `insurance_date`, registration uses `registration_date`, booking uses `booking_date`.
- New invoice/insurance/registration forms default the date field to today, and the user can change it to the real document date before saving.

So an invoice typed today with yesterday's invoice date is already counted on yesterday.

## The one remaining gap

When an invoice's date is **edited later**, the vehicle unit's `sold_date` stays at the date stamped when the invoice was first created. Any screen that falls back to `sold_date` (Retail Units) can then show the old day.

## The change

1. When an invoice is created or its date is edited, re-stamp the linked unit's `sold_date` to that invoice date.
2. Backfill existing units so `sold_date` matches their live invoice's `invoice_date`.
3. Small UI clarity: on the invoice and insurance date fields, label the helper text as the document date (the date on the paper), so entry-day vs document-day is unambiguous.

No change to how any dashboard counts — that logic is already document-date based.

## Technical notes

- `src/lib/invoice-status.ts`: reuse the existing stamp path so an invoice update, not just creation, writes `sold_date = invoice_date`.
- Invoice edit handler in `src/routes/c.$slug/sales.invoices.tsx` calls that stamp after a successful update.
- One data migration/update aligning `vehicle_units.sold_date` with the live invoice date for already-invoiced units.
- Save the rule to project memory so future work never reverts to created-date attribution.
