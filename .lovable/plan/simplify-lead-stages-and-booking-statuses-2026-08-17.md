# Simplify lead stages and booking statuses

Both lists currently offer choices the system already sets on its own.

## Lead stage

Selectable stages become: **Enquiry, Quotation, Lost**.

- Booking and Invoiced drop out of every stage dropdown (Capture Lead form, the inline stage change on the leads list, and the stage filter).
- Those stages are still reached automatically when a lead is converted to a booking or invoiced, and existing leads sitting at Booking/Invoiced keep showing that label as read-only text — they just can't be picked by hand.

## Booking status

Selectable statuses become: **Draft, Confirmed, Cancelled**.

- Converted drops out of the booking form, the convert-lead-to-booking dialog, and the unit booking dialog.
- The app still sets Converted automatically when a booking turns into an invoice, and bookings already marked Converted keep displaying that label.

## Technical notes

- `src/lib/lead-stages.ts`: keep `SALES_CYCLES` as the full label map (used for display) and add a `SELECTABLE_SALES_CYCLES` list without `booking`/`invoiced`; `stageForCycle` unchanged.
- Use the selectable list in `LeadCaptureDialog.tsx` stage field, `sales.leads.tsx` inline stage `Select` and stage filter; keep label lookups against the full list so legacy values render.
- Booking status options: drop the `converted` entry from the `STATUS` arrays in `sales.bookings.tsx`, `BookingForm.tsx`, `ConvertLeadToBookingDialog.tsx`, and `unit-dialogs.tsx`; keep a shared label map so existing converted rows still display "Converted".
- No changes to the automatic updates in `ConvertBookingToInvoiceDialog.tsx` / `ConvertAllocationToInvoiceDialog.tsx` or to pipeline-stage logic.
