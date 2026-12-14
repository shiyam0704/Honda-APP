# Close bookings and leads at invoice time, and trim the customer search

## What happens today

- Allocations now close when the vehicle is invoiced (last change), but bookings and leads do not always follow. Right now **16 bookings** are still open even though their vehicle already has an active invoice, and **2 leads** are still open even though their booking was invoiced.
- The reason: a booking is only matched to an invoice through the booking link or the customer name/phone. When the invoice was raised from an allocation, from the Invoices page, or the billing name/mobile was changed, that match is missed — so the booking (and the lead behind it) keeps sitting in the pending list.
- The customer record picker lists every customer in the workspace, including people who already bought and were invoiced.

## Changes

### 1. Match by vehicle unit, everywhere

The vehicle unit is the one thing that never changes across the journey. Bookings will be matched to invoices by unit as well (allocations and invoices already are). Any booking whose unit carries an active invoice stops counting as pending, and the lead behind that booking follows automatically.

### 2. Close the record, not just the count

Whenever an invoice is created from any path (allocation dialog, booking dialog, manual entry on the Invoices page):

- the allocation for that unit closes (already done),
- the booking for that unit is marked **Converted**,
- the lead linked to that booking moves to the **Invoiced** stage.

Cancelling or deleting the invoice reverses all three, exactly like the allocation rollback.

### 3. One-time cleanup

Mark the 16 open bookings as Converted and move the 2 leads to Invoiced, matched on the vehicle unit / booking link. Nothing ambiguous is touched.

### 4. Customer record search shows uninvoiced customers first

The searchable Customer record picker will exclude customers who already have an active invoice, so the list only offers people still in the pipeline. A small **"Include invoiced customers"** tick stays available for repeat buyers, and a customer already linked to the record being edited always shows even when invoiced.

## Technical notes

- `src/lib/pipeline-stage.ts` / `pipeline-stage.query.ts`: add `vehicle_unit_id` to the booking entry keys (`u:` key) and to the booking select.
- `src/lib/invoice-status.ts`: extend the shared `closeAllocationForUnit` helper into `closeUpstreamForInvoice` — closes allocation, booking (`status = 'converted'`) and lead (`stage = 'invoiced'`) for the unit; used by `ConvertAllocationToInvoiceDialog`, `ConvertBookingToInvoiceDialog` and `sales.invoices.tsx`.
- `src/lib/stage-rollback.ts`: `rollbackInvoice` also reopens the booking (`confirmed`) and the lead (previous stage) when the invoice is removed.
- `src/components/sales/CustomerField.tsx`: `useCustomers` gains the set of customer ids with an active invoice (single `sales_invoices` read); `CustomerSelect` filters them out unless the toggle is on or the id is the current value.
- Cleanup runs as a data update; no schema change.
