# Insurance page column reorder and status labels

Reorder the Insurance list columns to match the requested layout and standardize the status values to Applied / Active / Cancelled.

## Columns (new order)

Update `src/routes/c.$slug/sales.insurance.tsx` to show:

1. Date
2. Policy No.
3. Agency
4. Vehicle Frame / Engine no.
5. Customer Name
6. Status (Applied / Active / Cancelled)
7. Convert
8. Actions (already rendered by CrudPage)

## Changes

- Add a new **Vehicle Frame / Engine no.** column that displays the linked vehicle unit's frame number and engine number, falling back to the values stored on the insurance record.
- Reorder the `columns` array in the `CrudPage` invocation to the requested order.
- Update the `STATUS` constant in `src/routes/c.$slug/sales.insurance.tsx` to `applied`, `active`, `cancelled` (labels: Applied, Active, Cancelled).
- Update `src/components/sales/ConvertInvoiceToInsuranceDialog.tsx` to save new insurance records with status `applied` (so newly created policies are shown as **Applied**).
- Run a small migration / query to normalize existing records: all current `active` statuses become `applied`; any `pending` or `expired` records become `cancelled`.

## Notes

- No new tables or permissions are needed.
- Existing linked invoice, customer, dealer, branch, and vehicle data remain untouched.
