# Audit history: changes only + one executive across the retail chain

Two changes: strip "Added" events out of the audit trail, and make insurance, registration and retail unit records carry the same executive (and branch) as the invoice.

## 1. Audit history shows only changes and removals

- Stop recording "Added" events entirely — the audit trail keeps only Changed and Removed (a cancellation is a status change, so it stays).
- Remove the "Added" option from the action filter and delete the 3 existing "Added" rows already stored.
- Everything else on the page (filters, expand-to-see before → after, CSV export) is unchanged.

## 2. Same executive on insurance, registration and retail units

Today insurance and registration records are created from an invoice but the executive is not copied across: of 582 insurance records 175 have no executive, and of 435 registrations 317 have none. That is why branch-wise pending insurance/registration cannot be trusted.

Changes:
- When converting an invoice to insurance or registration, copy the invoice's executive along with the dealer and branch (already copied) into the new record.
- When an invoice's executive, dealer or branch is edited later, push the same values onto its insurance and registration records so all three stay in step.
- Stamp the invoice's executive on the linked vehicle unit at invoicing time, so the Retail Units page shows the same name from the stored value rather than a fallback.
- Backfill: fill in the executive (and align branch) on all existing insurance and registration records from their linked invoice, and on retail units from their invoice. Records with no linked invoice are left as-is.

Result: insurance and registration lists filtered by branch/executive show the same figures as invoices, so pending insurance and pending registration can be read per branch reliably.

## Technical notes

- Migration: recreate the audit triggers on `sales_invoices`, `sales_insurances`, `sales_registrations` as `AFTER UPDATE OR DELETE` only (drop the INSERT arm); `DELETE FROM public.audit_events WHERE action = 'insert'`.
- `src/routes/c.$slug/sales.audit.tsx`: drop the `insert` filter option and its label/badge entries.
- `src/components/sales/ConvertInvoiceToInsuranceDialog.tsx` and `ConvertInvoiceToRegistrationDialog.tsx`: add `booked_by_employee_id: invoice.booked_by_employee_id` to the insert payload.
- Invoice edit path in `src/routes/c.$slug/sales.invoices.tsx`: after saving, update child `sales_insurances` / `sales_registrations` rows (`booked_by_employee_id`, `dealer_id`, `location_id`) for that invoice.
- Unit stamping alongside `stampUnitSaleBranch` in `src/lib/sales-branch.ts` (add `exe_employee_id`/`exe_name`); `sales.retail.tsx` keeps its existing fallback chain.
- One-off data statements backfilling `sales_insurances` / `sales_registrations` / `vehicle_units` from their invoice; run before the audit triggers so the backfill does not flood the trail (or tag it with `reason = 'Executive alignment backfill'`).
