# Simplify the Insurance step on invoices

The Invoice page already shows an **Insurance** button as the next step (it turns into **Register** once insurance exists). The change is to make the insurance form very short: only the fields you specify.

## Insurance form fields (both places)

Keep only:
- Insurance company (agency name)
- Policy number
- Insurance date

Removed from the form: reference number, expiry date, policy type, agent name, agent phone, premium amount, cover start date, chassis/engine no, notes. Customer, dealer/branch, vehicle unit and chassis/engine still carry over silently from the invoice (shown as read-only summary in the convert dialog), so records stay linked.

Status stays only on the Insurance page's own add/edit form (needed for active/expired/cancelled tracking); the convert dialog saves as Active.

## Where

1. `src/components/sales/ConvertInvoiceToInsuranceDialog.tsx` — show the four fields plus the read-only invoice/vehicle summary; keep the duplicate-insurance guard and the existing insert payload (unused fields saved as null).
2. `src/routes/c.$slug/sales.insurance.tsx` — same three fields plus Customer, Dealer/Branch, Linked invoice and Status; drop the rest from the form. List columns are trimmed to date, policy number, company, customer, status.

No database or permission changes; existing records keep their data.
