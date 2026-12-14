# Purchase Action Board

A new **Purchase Action Board** tile and page under Purchases that puts demand beside supply for this month, so you can see which models to buy more of.

## What it shows
Filters: Dealer (all or one), Category, and a small **Show last month** tick box (off by default). Everything is for the current month (India date).

**Count cards (top row)**
1. **Demand**: enquiries created this month
2. **Old stock**: bikes already in stock on the 1st of this month (last month's closing stock)
3. **Purchased this month**: bikes dispatched to us this month (in transit or received)
4. **Sales this month**: invoices dated this month (cancelled ones excluded)
5. **Future purchase**: bikes still pending in this month's load plan (same figure as the "future" count in Stock Search)
6. **Gap**: Demand − (Old stock + Purchased + Future). Red means you're short, green means you have enough.

When **Show last month** is ticked, the Purchased and Sales cards also show last month's figure and the change (for example "Last month 210, +12%").

**One chart per model** (in a grid, 2 across on desktop, 1 on phone)
- A bar chart with five bars: Demand, Old stock, Purchased, Sales, Future, each in its own colour.
- When **Show last month** is ticked, two lighter bars are added: **Purchased (last month)** and **Sales (last month)**.
- Title shows the model name and a small Short / OK badge based on the gap.
- Models with the biggest shortage come first. A search box finds a model quickly.
- Excel download with one row per model, including last-month purchase and sales columns.

## Counting rules
- **Demand:** enquiries with an enquiry date this month, grouped by model name.
- **Old stock:** bikes that arrived before the 1st and were still in stock on the 1st, meaning not sold before the 1st. This includes bikes sold during this month.
- **Purchased this month:** bikes whose dispatch date falls in this month. If there is no dispatch date, the received date is used.
- **Future:** pending load-plan bikes that haven't been matched to a real bike yet.
- **Sales:** invoice date in the month (document date, never the entry date), including archived invoices, excluding cancelled.
- **Last month:** the same purchase and sales rules applied to the previous calendar month.
- Model names from enquiries, stock and plans are matched to the product list, ignoring letter case and the "OBD2B" suffix.

## Technical notes
- New route `src/routes/c.$slug/purchases.action-board.tsx`, tile in `purchases.index.tsx`, permission mapping in `nav.ts` (reuses the purchases view permission).
- Data: `lead_enquiries` (enquiry_date, model_name, dealer), `vehicle_units` (dispatch_date / received_date / mrn_date, sold_date, vehicle_status, including archived), `sales_invoices` (invoice_date over last month + this month, non-cancelled, with linked unit/variant for model), and `fetchLoadPlanProgress` for pending.
- Last-month tick box is local page state; last-month data is loaded in the same query, so ticking it is instant.
- Add a roadmap.md entry for this feature when building.
- Charts use the existing ChartCard + recharts pattern from the dashboards; the Excel download uses the existing xlsx pattern.
- Read-only, no database changes.
