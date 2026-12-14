# Guard invoices against missing or reused vehicle units

## Goal
Make it impossible to create an invoice without a linked vehicle unit, keep one unit tied to one active invoice, and clearly warn on the downstream convert dialogs when an existing invoice has no unit (so Frame/Engine show "—").

## Changes

### 1. Block invoicing without a linked unit
In both invoice-creating dialogs (allocation → invoice, booking → invoice):
- If the source allocation/booking has no `vehicle_unit_id`, show a red warning banner at the top of the dialog: "No vehicle unit linked — allocate a unit before invoicing. Frame and engine numbers cannot be recorded."
- Disable the Create invoice button in that case, and also reject it in the save handler with the same message.

### 2. One unit, one invoice
- On dialog open, look up existing non-cancelled invoices that already use the same `vehicle_unit_id`.
- If any exist, show a blocking red banner listing them (number, date, status) and disable saving — no "confirm anyway" override, since a unit can only be sold once.
- Re-check in the save handler before insert so a stale dialog can't slip through.
- The existing "already invoiced from this allocation" amber warning (with its confirm checkbox) stays as is.

### 3. Warning on the downstream convert dialogs
In convert invoice → insurance and convert invoice → registration:
- When the invoice has no `vehicle_unit_id`, replace the "—" placeholders with an amber warning banner: "This invoice has no vehicle unit linked, so frame and engine numbers are unavailable. Link a unit on the invoice to record them."
- Frame/Engine chassis fields remain manually editable where they already are, so the record can still be completed.

## Technical notes
- Files: `src/components/sales/ConvertAllocationToInvoiceDialog.tsx`, `src/components/sales/ConvertBookingToInvoiceDialog.tsx`, `src/components/sales/ConvertInvoiceToInsuranceDialog.tsx`, `src/components/sales/ConvertInvoiceToRegistrationDialog.tsx`.
- Unit-conflict check: `sales_invoices` filtered by `workspace_id`, `vehicle_unit_id`, `status <> 'cancelled'`, via react-query enabled only when the dialog is open.
- No database or schema changes; this is a UI/validation-level guard on existing tables.
