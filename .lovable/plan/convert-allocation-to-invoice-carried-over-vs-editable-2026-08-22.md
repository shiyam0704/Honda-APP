# Convert Allocation to Invoice — carried-over vs editable

Make the "Convert allocation to invoice" dialog look and behave like the "Convert invoice to insurance" dialog: everything that simply carries over from the allocation sits in a read-only summary box at the top, and only the fields that genuinely need input remain as form fields below.

## Read-only summary box (top)

One bordered muted box showing the values inherited from the allocation, no inputs:

- Customer name (and phone, if present)
- Dealer / Branch (compact label, same helper the insurance dialog uses)
- Sales executive (name from the allocation's employee)
- Frame number
- Engine number

These values are still saved to the invoice exactly as today — they just aren't editable in this dialog. If they're wrong, the allocation itself is the place to fix them.

## Editable fields (below the box)

- Invoice number
- Invoice date
- Status
- Purchase type (Cash / Finance)
- Financier, Hypothecation, Credit status — only when Purchase type is Finance
- Notes

## Unchanged behaviour

- The duplicate-invoice warning banner and its confirm checkbox stay as they are.
- On save: same payload, same unit branch stamping, same allocation → invoiced and booking → converted updates.

## Technical notes

Only `src/components/sales/ConvertAllocationToInvoiceDialog.tsx` changes. The `CustomerSelect`, `TextField` (customer name / phone), `DealerBranchSelect` and `SalesEmployeeSelect` inputs are replaced by summary rows; their values come straight from the `allocation` prop and are kept in state so the insert payload is unchanged. Dealer/branch label uses `formatDealerBranch` + `useLocations` from `@/components/app/DealerBranchFields`; the executive name is read from the `employees` table by `booked_by_employee_id`.
