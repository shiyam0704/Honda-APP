# Cancel option on every sales stage, with cascade from the invoice

Today cancelling is uneven: Allocations have a Cancel button, Bookings and Invoices can only be cancelled by opening the edit form and changing Status, and Insurance and Registration have no cancel action at all (their forms carry a Cancelled status, but nothing exposes it as a one-click action). Cancelling an invoice also leaves its insurance and registration untouched — in fact the invoice is currently blocked from removal while they exist.

## What changes

### 1. A Cancel action on every stage

Bookings, Allocations, Invoices, Insurance and Registrations each get a Cancel button in the row (same style as the existing allocation Cancel), shown only to users who can manage that stage and only when the record is not already cancelled. It asks for confirmation, then sets the record to Cancelled — no data is deleted.

Cancelling keeps the existing rollback behaviour of each stage:
- Booking — releases any held unit and clears the sale stamp.
- Allocation — unit returns to stock, booking is reopened.
- Invoice — unit goes back to its allocation (or free stock), booking and lead fall back one step.
- Insurance — clears the insurance details copied onto the invoice.
- Registration — nothing downstream; the deal falls back to Insurance.

### 2. Cancelling an invoice cancels its insurance and registration

Instead of blocking ("cancel the insurance first"), cancelling an invoice now automatically cancels the insurance and registration linked to that invoice, in order: registration, then insurance (clearing the insurance fields copied onto the invoice), then the invoice itself. The user is told up front what will be cancelled along with it, and the affected lists refresh together.

Deleting an invoice keeps its current guard — deletion still requires the downstream records to be gone first, because deleted records cannot be recovered.

## Technical notes

- New shared helper `src/lib/stage-cancel.ts`: `cancelInvoiceCascade(invoice)` cancels `sales_registrations` and `sales_insurances` rows matching `invoice_id`, running the existing `rollbackRegistration` / `rollbackInsurance` logic, then sets the invoice to `cancelled` and calls `releaseInvoiceUnit`. Also `cancelStage(stage, row)` wrappers for booking / allocation / insurance / registration that set status `cancelled` and call the matching `rollback*` from `src/lib/stage-rollback.ts`.
- Insurance cascade must skip `rollbackInsurance`'s invoice-field wipe conflicting with the invoice update — run it before the invoice row update.
- `guardInsuranceRemoval` / `guardInvoiceRemoval` stay as-is for delete; cancel paths bypass them by design (cascade replaces the guard).
- UI: add a "Cancel" cell to the column lists in `sales.bookings.tsx`, `sales.invoices.tsx`, `sales.insurance.tsx` and `components/sales/RegistrationsList.tsx`, reusing the confirm-dialog pattern already used for row deletes; `sales.allocations.tsx` keeps its button but routes through the shared helper.
- Invalidate `PIPELINE_QUERY_KEYS` after every cancel so all stage lists, chips and dashboards update at once.
- No schema change; cancelled rows are already excluded from KPIs via `src/lib/record-status.ts`.
