# Invoice actions: Insurance before Registration

Change the invoice row action so that **Insurance** is the required next step and **Registration** only appears after an active insurance record exists.

## Changes

1. **Invoice list action button** in `src/routes/c.$slug/sales.invoices.tsx`
   - Load active insurance records for the workspace (`sales_insurances` where `status != 'cancelled'`).
   - In the "Convert" column, for invoices with status `issued` or `paid`:
     - If no active insurance exists for this invoice → show **Insurance** button.
     - If an active insurance exists → show **Register** button.
   - Keep the existing registration permission gate (`sales.registrations.manage`) for the Register button.
   - Gate the Insurance button behind `sales.insurance.manage`.

2. **New `ConvertInvoiceToInsuranceDialog` component** in `src/components/sales/ConvertInvoiceToInsuranceDialog.tsx`
   - Mirror the pattern of `ConvertInvoiceToRegistrationDialog`.
   - Pre-fill customer, dealer/branch, vehicle unit, chassis/engine, and existing invoice insurance fields (`insurance_name`, `insurance_start_date`, `insurance_end_date`) from the selected invoice.
   - Check for an existing active insurance on the same invoice and warn before creating a duplicate (with a confirmation checkbox, like the registration dialog).
   - Insert into `sales_insurances` and invalidate the relevant queries.

3. **State wiring in `sales.invoices.tsx`**
   - Add `convertInsuranceRow` state alongside the existing `convertRow` state.
   - Render `<ConvertInvoiceToInsuranceDialog>` when the Insurance button is clicked.
   - Keep the existing `<ConvertInvoiceToRegistrationDialog>` for the Register button.

4. **Validation**
   - Ensure the pipeline rule "one customer, one stage" still treats Insurance as the stage between Invoice and Registration (`src/lib/pipeline-stage.ts` already defines this order).
   - Confirm that the dashboard funnel and KPIs remain unchanged because the underlying stage order is already correct.
