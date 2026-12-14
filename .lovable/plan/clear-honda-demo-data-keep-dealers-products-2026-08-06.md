# Clear Honda demo data (keep dealers + products)

Wipe the transactional demo records in the Honda company while leaving the dealer/branch network and the full product catalogue intact.

## What gets deleted (Honda company only)

| Area | Records today |
|---|---|
| Vehicle units | 96 |
| Stock rows / stock ledger / stock transfers | 20 / 29 / 5 |
| Purchases (and their line items) | 6 |
| Leads | 25 |
| Bookings | 19 |
| Invoices | 4 |
| Registrations | 2 |
| Allocations, sales records | 0 |
| Smart Assistant conversations, messages and plans | 2 |

## What stays untouched

- Locations: 12 dealers/branches
- Products: 78
- Catalogue: 2 categories, 14 models, 27 variants, 7 colour groups, 28 colours
- Employees (1), departments (2), roles, permissions, module settings, appearance/branding
- The other company (sms) is not touched at all

## Technical notes

Single data-change statement scoped to `workspace_id = 221e664a-…` (Honda), deleting children before parents: `sales_registrations` → `sales_invoices` → `sales_allocations` → `sales_bookings` → `leads` → `stock_transfer_items`/`stock_transfers` → `stock_ledger` → `stocks` → `purchase_items`/`purchases` → `vehicle_units` → assistant messages/plans/conversations.

Purchase deletes fire the stock-reversal trigger, so `stocks`/`stock_ledger` are cleared after purchases are removed to guarantee an empty end state.
