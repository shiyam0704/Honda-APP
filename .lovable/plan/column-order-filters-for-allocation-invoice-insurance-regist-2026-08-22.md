# Column order + filters for Allocation, Invoice, Insurance, Registration

## Allocation page

- Vehicle cell becomes two rows: model on the first line, variant · colour on the second.
- Frame no. and Engine no. merge into one column "Frame / Engine no." (frame on top, engine below in muted mono), matching the Invoice page.
- Final order: Date | Vehicle | Frame / Engine no. | Customer | Executive | Status | Actions.

## Invoice page

Reorder columns to: Date | Number | Vehicle | Frame / Engine no. | Payment | Customer | Executive | Status | Convert | Actions.
(Executive stays hidden for own-scope users; all cells keep their current content.)

## Insurance page

Add the same toolbar as Invoices: Search + All Dealers → All Branches → All Executives (cascading, scope-aware).

New column order: Invoice Date | Invoice No. | Vehicle Frame / Engine no. | Branch Code | Customer Name | Policy Date | Policy No. | Agency | Status | Convert | Actions.
- Invoice date and invoice number are read from the linked invoice; blank when the policy has no linked invoice.
- Branch Code shows the short branch code with dealer suffix (e.g. MNG (BH)).
- Policy Date is the existing insurance date field.

## Registration page

Add the same Search + Dealer + Branch + Executive filters (alongside the existing "Show completed" switch).

New column order: Invoice Date | Invoice No. | Vehicle Frame / Engine no. | Branch Code | Customer Name | Reg Date | Reg No. | Status | Actions.
- Status becomes an inline dropdown (Applied / Plate Issued / Registered / Cancelled) that saves immediately; read-only text for users without manage permission.
- Frame / Engine falls back to the linked vehicle unit when the record's own fields are empty.

## Technical notes

- Allocation: merge the `frame`/`engine` DataTable columns into one, keep both sort accessors under a single `frame` key.
- Insurance/Registration: add a paged `sales_invoices` lookup (id → number, invoice_date) keyed by `invoice_id`, plus a `vehicle_units` map for frame/engine fallback (Insurance already has one).
- Filters reuse `useLocations`, `useSalesEmployees`, and `scopedFilter` from `src/lib/scope.ts`, wired through `CrudPage`'s `toolbar` + `transformRows` props exactly as `sales.invoices.tsx` does.
- `RegistrationsList` gains an optional filter block; the Retail Units usage of the component keeps its current behaviour.
- Branch code uses `shortLocationLabel` from `DealerBranchFields`.
