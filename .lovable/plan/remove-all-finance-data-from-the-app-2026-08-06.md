# Remove all finance data from the app

The app becomes purely operational: stock, movement, bookings, allocations, invoices and registrations still exist as documents, but no money is captured, calculated, stored or displayed anywhere.

## What goes away

**Products**
- Sale price and cost price fields, table columns, and the price columns in the import template / preview / export.

**Purchases (requests, orders, load plans, purchase entries)**
- Unit price and line total in the line-item editor; each line becomes item + quantity only.
- Document total, amount columns in lists, totals on the printed document.
- Payment fields on purchase entries (paid by, payment reference).

**Sales**
- Bookings: price, advance, balance.
- Invoices: ex-showroom, discount, insurance, accessories, other charges, total — the invoice becomes a customer + unit + date document.
- Leads: the money value field (already replaced by mode of payment earlier).
- Conversion dialogs (lead→booking, booking→invoice, allocation→invoice) drop all money steps and prefill.

**Vehicle units / stock imports**
- Unit price fields on units: invoice amount, net dealer price, dealer billing price, ex-showroom price, CGST/SGST/IGST amounts, GST credit.
- The supplier import and the daily stock sync stop reading, diffing and showing any price/tax column from the spreadsheet — those columns are simply ignored.
- Unit detail page loses its pricing/tax section.

**Dashboards**
- Main dashboard: revenue KPI and any value-based chart/metric removed; remaining KPIs are count-based (leads, bookings, invoices, registrations, stock).
- Stock dashboard is already count-based; only stray value references are cleaned.

**Smart Assistant**
- Money fields removed from the operation schemas, required-field gates, plan previews and the answer tools, so it never asks for or reports amounts.
- System prompt updated to state the system does not track finance.

## Database changes

One migration drops the money columns and their data (irreversible):
- `products`: sale_price, cost_price
- `purchase_items`, `purchase_order_items`: unit_price, total
- `purchases`, `purchase_orders`: total, paid_by, payment_ref
- `sales`: total
- `sales_bookings`: price, advance, balance
- `sales_invoices`: ex_showroom, discount, insurance, accessories, other_charges, total
- `leads`: value
- `vehicle_units`: hmsi_invoice_amount, net_dealer_price, dealer_billing_price, ex_showroom_price, cgst_amount, sgst_amount, igst_amount, credit_of_gst

Currency formatting helpers in the shared format utilities are removed once nothing uses them.

## Order of work

1. Migration to drop the columns.
2. Update generated types, then strip the fields from every form, list, dialog, print view, import/sync parser, dashboard query and assistant schema listed above.
3. Verify each affected page loads and saves correctly (products, purchases, bookings, invoices, unit detail, stock sync, dashboards, assistant).
