# Simplify invoice statuses + fix the missing Insurance button

## Status options

Invoice status will have only three options everywhere (Add invoice, Edit invoice, Convert allocation → invoice, Convert booking → invoice, unit page invoice dialog):

- **Draft** — internal use only, not yet a real invoice
- **Invoiced** — the single "done" state (replaces the current Issued / Paid options)
- **Cancelled** — invoice voided, the vehicle unit goes back to stock

New invoices default to **Invoiced**.

Existing data: the 1 `issued` and 1 `paid` invoice in the database will be updated to `invoiced` so no row shows an old status. (Verified: 510 rows are already `invoiced`.)

## Cancelling releases the unit

When an invoice is set to Cancelled:

- The vehicle unit is put back into stock (status returned to available/allocated, sold branch and sold date cleared), so it shows again in Stock search and can be allocated.
- The linked allocation is returned to "allocated" so the unit can be re-invoiced or swapped to another unit.
- Any insurance/registration record for that invoice is left untouched but the invoice no longer counts as a current pipeline stage.

## Insurance button (the current bug)

The Convert column only rendered the Insurance button for status `issued` or `paid`, which is why every row showed a dash. With the new statuses, the **Insurance** button shows for every invoice with status **Invoiced** that has no active policy yet; Draft and Cancelled show a dash, and invoices that already have a policy show "Insured".

## Technical detail

- `src/routes/c.$slug/sales.invoices.tsx` — STATUS list, default status, Convert column eligibility check.
- `src/components/sales/ConvertAllocationToInvoiceDialog.tsx`, `ConvertBookingToInvoiceDialog.tsx`, `src/components/stocks/unit-dialogs.tsx` — same three-option STATUS list and `invoiced` default.
- Cancellation handling: on save, when status changes to `cancelled`, update `vehicle_units` (`vehicle_status`, `sold_location_id`, `sold_date`) and roll the linked `sales_allocations` row back to `allocated`.
- Data update: `UPDATE sales_invoices SET status='invoiced' WHERE status IN ('issued','paid')`.
