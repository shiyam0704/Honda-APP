# Insurance button on Invoices, Register button on Insurance

Right now the Invoices page shows an **Insurance** button only until a policy exists, then that same cell switches to **Register**. The Insurance page has no conversion action at all.

## Changes

1. **Invoices page** — every issued/paid invoice shows an **Insurance** button as its next step. Clicking it asks only for insurance company, policy number and insurance date. On save the record moves to the Insurance page, and the invoice row shows a plain "Insured" marker instead of turning into Register (it also drops out of the pending list, as today).

2. **Insurance page** — each insured unit gets a **Register** button. Clicking it opens the existing registration dialog, pre-filled from the insurance record (customer, dealer/branch, vehicle unit, chassis and engine number). Gated by the registration manage permission; it disappears once the unit has been registered.


## Technical notes

- `src/routes/c.$slug/sales.invoices.tsx`: simplify the Convert cell to only render the Insurance button (disabled + "Insured" when `insuranceByInvoiceId` has the row); drop the Register branch and the `ConvertInvoiceToRegistrationDialog` usage from this route.
- `src/routes/c.$slug/sales.insurance.tsx`: add a "Convert" column with a Register button, `convertRow` state, and `<ConvertInvoiceToRegistrationDialog>` fed by an `InvoiceForRegistration` object built from the insurance row (`invoice_id` as id, customer, dealer/branch, `vehicle_unit_id`, notes). Use `hasPermission("sales.registrations.manage")` and `pipeline.isCurrent` for visibility.
- No database or permission changes.
