# Release the unit fully when an invoice or booking is cancelled

## What happens today

Cancelling or deleting an invoice, allocation or booking puts the unit back into stock (status returns to Available), but the sale details stamped on the unit are left behind: executive name and executive link, and in some cases the customer name, booking status, sold date and sold branch.

Confirmed on frame **ME4JK430FTG257920** — status is Available with no customer, but it still carries executive "RAJESH KANNAN V". Across the workspace **40 in-stock / in-transit units** still hold an executive, and **40** still hold leftover customer, booking-status, sold-date or sold-branch values.

The executive is stamped onto the unit at invoicing time (invoice ownership propagation and the sold-branch stamp), and nothing removes it on the way back.

## Changes

### 1. Clear the sale stamp on every rollback path

When an invoice, allocation or booking is cancelled or deleted and the unit returns to stock, the unit is also cleared of:

- executive name and executive link,
- customer name and booking status/date,
- sold date and sold branch.

This applies from all paths: Invoices page (cancel, edit-to-cancelled, delete), Bookings page, allocation removal, and the unit page dialogs.

Nothing is cleared if the unit is still committed elsewhere (an active booking, allocation or invoice on the same unit) — in that case the remaining live record's executive stays.

### 2. One-time cleanup

Clear the stale executive / customer / sold fields on the units currently sitting in stock or in transit with no live booking, allocation or invoice — including ME4JK430FTG257920. Units with any live record are left untouched.

## Technical notes

- `src/lib/invoice-status.ts` — extend `releaseInvoiceUnit` into a shared `clearUnitSaleStamp` that also nulls `exe_employee_id`, `exe_name`, `customer_name`, `booking_status`, `booking_date`, `sold_date`, `sold_location_id`, guarded by a check for any other live `sales_invoices` / `sales_allocations` / `sales_bookings` row on the same `vehicle_unit_id` (live = not cancelled/void, invoice also not draft, per `record-status.ts`).
- `src/lib/stage-rollback.ts` — `rollbackInvoice`, `rollbackAllocation` and `rollbackBooking` call the shared helper instead of their partial unit updates.
- Cancellation handling in `src/routes/c.$slug/sales.invoices.tsx`, `sales.bookings.tsx` and `src/components/stocks/unit-dialogs.tsx` routes through the same helper.
- Cleanup is a data update on `vehicle_units`; no schema change.
