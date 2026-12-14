# Payment details on the invoice forms

## What changes

Both invoice forms — **Add / Edit invoice** on the Invoices page and **Convert allocation to invoice** — get a payment block, placed after Status:

- **Purchase type**: Cash or Finance (required)
- When **Finance** is selected, three more fields appear:
  - **Financier** (text)
  - **Hypothecation** (text)
  - **Credit status**: Yes / No

When Cash is selected the three finance fields are hidden and cleared, so a switch from Finance to Cash does not leave stale financier data on the record.

The Invoices list already has a Payment column; it will show the purchase type and financier, plus a "Credit: Yes/No" hint when finance.

## Technical notes

- `sales_invoices` already has `purchase_type`, `financier`, `hypothecation`. A new nullable `credit_status boolean` column is added by migration (no data backfill; existing rows stay null).
- `src/routes/c.$slug/sales.invoices.tsx`: extend `formInitial`, `renderForm` (conditional finance fields), and `transformPayload` (null out finance fields when purchase type is cash). Add `credit_status` to the `Invoice` interface and the Payment column cell.
- `src/components/sales/ConvertAllocationToInvoiceDialog.tsx`: same four fields in the same order and the same clearing rule, added to state and the insert payload.
- No permission or RLS changes.
