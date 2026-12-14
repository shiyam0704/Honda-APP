# Link the two remaining Balu Honda invoices to customers

## Background

Of 541 invoices, 4 have no linked customer record. None were ambiguous — none of the four billing mobiles matched any existing customer.

| Company | Invoice | Date | Billing name | Billing phone |
|---|---|---|---|---|
| Balu Honda | TN14000226V02142 | 2026-08-22 | THANGADURAI | 6383953747 |
| Balu Honda | TN14000226V02143 | 2026-08-22 | SILAMBARASAN S | 9003415424 |
| Smart Marketing System | (no number) | 2026-08-17 | dfsdf | sdfsd |
| Smart Marketing System | inv0125 | 2026-07-29 | af | asf |

## What will change

- Create two customer records in Balu Honda: THANGADURAI (6383953747) and SILAMBARASAN S (9003415424), each with the dealer/branch taken from its invoice.
- Link each of the two invoices to its new customer record.
- Leave the two Smart Marketing System test invoices untouched.

After this, 539 of 541 invoices are linked and the only unlinked rows are the two test entries.

## Technical notes

A data update (not a schema change): insert into `public.customers` with `workspace_id`, `name`, `mobile`, `dealer_id` copied from the invoice, then set `sales_invoices.customer_id` for the two invoice ids. Guarded so it re-checks that no customer with the same normalized mobile exists before inserting.
