# Keep the customer link when billing name/phone changes at invoice time

## The situation today

An invoice stores three separate things: `customer_id` (the link to the customer master record), plus `customer_name` and `customer_phone` as plain text. When an executive edits the name or mobile in the invoice form, only the text changes — but the link is not always carried over: the Booking → Invoice dialog never passes `customer_id` at all, so those invoices end up with billing text and no customer link. Allocation → Invoice does pass it, so the link survives there.

That is why the same buyer can appear as two different people: one row linked to the customer record, another that is only text.

## What we do

1. **Always carry the link forward**
   Booking → Invoice will pass the booking's `customer_id` into the invoice, exactly like the allocation dialog already does. Editing the billing name or mobile never clears the link — the invoice keeps pointing at the same customer while showing the billing details used on the bill.

2. **Show clearly when billing details differ**
   In the invoice conversion dialogs, when the typed name or mobile differs from the linked customer record, an inline note appears: "Billing details differ from customer record: <record name / mobile>", with two choices:
   - **Keep as billing-only** (default) — the invoice carries the new name/mobile; the customer master stays untouched. Use for "bill in my father's name" cases.
   - **Update customer record** — writes the new name/mobile back to the customer master too. Use for corrections.
   Same note and choices in the invoice edit form on the Invoices page.

3. **Link an existing customer, or create one, when nothing is linked**
   If an invoice has no `customer_id`, the dialog offers a searchable customer picker (the existing customer field) pre-searched on the typed mobile/name, so the executive can attach the right master record or create one in a click. Existing invoices without a link keep working; they just show "not linked to a customer record".

4. **Backfill existing invoices**
   A one-time data pass links invoices that currently have no `customer_id` to a customer record when the mobile number matches exactly (falling back to exact name + dealer match). Anything ambiguous is left unlinked rather than guessed.

## Result

Customer history (leads, bookings, allocations, invoices, insurance, registration) stays on one customer record even when the bill is raised under a different name or mobile number, and the invoice/print still shows the billing details the customer asked for.

## Technical notes

- Files: `src/components/sales/ConvertBookingToInvoiceDialog.tsx` (add `customer_id` to state, prefill and insert), `src/components/sales/ConvertAllocationToInvoiceDialog.tsx` and `src/routes/c.$slug/sales.invoices.tsx` (mismatch note, "update customer record" option, picker when unlinked).
- The mismatch check compares trimmed, case-insensitive name and digits-only mobile against the linked `customers` row.
- "Update customer record" issues a scoped `customers` update (`workspace_id` + `id`) alongside the invoice write.
- Backfill runs as a data update matching on normalised mobile within the same workspace; no schema change is needed since `sales_invoices.customer_id` already exists.
