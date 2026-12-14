# Fix allocations left "pending" after invoicing + searchable customer link

## Why an already-invoiced unit still shows in Allocation

Only one path marks an allocation as invoiced: the **Convert allocation → invoice** dialog. Every other way an invoice can be created for the same vehicle unit — Booking → Invoice, a manually added/edited invoice on the Invoices page, or imported invoices — writes the invoice without touching the allocation, and also without setting `allocation_id`.

Checked against live data: **14 allocations are still `allocated` even though their unit already has an active invoice**, and in all 14 cases the invoice has no `allocation_id`. That is exactly what the screenshot shows — the allocation is still in the pending list, and opening its convert dialog correctly warns "This vehicle unit is already invoiced".

## Changes

1. **Close the allocation from every invoice path**
   When an invoice is created for a vehicle unit (Booking → Invoice, and invoice create/edit on the Invoices page), find the open allocation for that unit and mark it `invoiced`, and stamp the invoice's `allocation_id` so the two stay linked. Cancelling/deleting the invoice rolls the allocation back to `allocated`, same as the existing rollback behaviour.

2. **Don't show already-invoiced allocations as pending**
   The allocations list and the pending count treat an allocation whose unit has an active invoice as invoiced, so a stale row can never be double-converted or inflate the pending figure.

3. **One-time cleanup**
   Update the 14 existing stuck allocations to `invoiced` and link them to their invoice.

4. **Searchable customer record picker**
   Replace the plain dropdown in "Customer record (history stays on this record)" with a search box (type name or mobile, filtered list, clear option) — same style as the Link-lead search in the booking form. Applies everywhere the picker is used: allocation → invoice, booking → invoice, and the invoice edit form.

## Technical notes

- `src/components/sales/CustomerField.tsx`: turn `CustomerSelect` into a searchable command/popover picker over the existing `useCustomers` data (name + mobile match), keeping the same props so callers are unchanged.
- Allocation closing logic: shared helper used by `ConvertBookingToInvoiceDialog.tsx` and `sales.invoices.tsx` — look up `sales_allocations` by `workspace_id` + `vehicle_unit_id` with status not cancelled/invoiced, set `status = 'invoiced'`, and set the new invoice's `allocation_id`.
- Rollback path lives with the existing stage-rollback code in `src/lib/stage-rollback.ts`.
- Allocations page/`StageCountChip`: derive effective status from the invoice-by-unit map already available on the sales pages.
- Cleanup is a data-only update; no schema change.
