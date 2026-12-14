# Invoices: real Add invoice button + one shared invoice form

## What changes

1. **Add invoice button**
   The Invoices page header currently only has "New from allocation", which sends you to the Allocations page. It gets a proper **Add invoice** button that opens the invoice modal directly, so an invoice can be created without leaving the page. The allocation shortcut stays as a secondary outline button next to it.

2. **One identical form for Edit invoice and Convert allocation to invoice**
   Both use the same field set, in the same order:
   - Invoice number
   - Date
   - Customer (linked customer record, where available)
   - Customer name
   - Phone
   - Dealer / Branch
   - Sales executive
   - Status
   - Notes

3. **Removed from the Edit invoice modal**
   - Email
   - Delivery checklist section (Booklet number, PDSA given, Riding trainer experienced)
   - Insurance section (Insurance name, start, end) — insurance now lives in its own stage
   - Network section (Area incharge, Division area, Network name)
   - Email is also removed from the Convert allocation to invoice dialog.

   Payment fields (Purchase type, Financier, Hypothecation, Reference no) stay only if they are in both forms — they are dropped from Edit so the two forms match, and the existing values in the database are left untouched.

## Technical notes

- `src/routes/c.$slug/sales.invoices.tsx`: drop `hideCreateButton` so CrudPage renders its create action labelled "Add invoice"; keep the allocation link as a secondary header action. Trim `formInitial`, `transformPayload`, and `renderForm` to the shared field list; remove `YES_NO` / `PURCHASE_TYPES` usage that becomes dead.
- `src/components/sales/ConvertAllocationToInvoiceDialog.tsx`: remove the email state/field/payload key and the booking-email lookup query; add the Sales executive field so both forms line up. Frame/engine summary and the duplicate-invoice warning stay.
- No database or permission changes; removed columns remain in `sales_invoices` and are simply no longer edited from this screen.
