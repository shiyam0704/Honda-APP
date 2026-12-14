# Stock Dashboard — more KPIs and demand insights

Add condition/fitting, transfer activity, and demand signals (sales + leads) to the Stock Dashboard, respecting the existing Dealer / Branch filters.

## New KPI cards

Second KPI row (same style as today):

- Full fitting — units with fitting status "Full Fitting", plus % of available stock
- Damaged — units with condition "Damaged" (red tone), plus a count of units with a damage note
- Transfers in progress — transfers not yet received (draft/dispatched/in transit)
- Received this month — transfers received in the current month
- Units moved — vehicle units inside those in-progress transfers

Existing cards (Available, In transit, Booked, Avg age, >90 days, Models) stay.

## New sections

1. Condition & fitting breakdown — compact bar chart of stock by condition (Good / Damaged / Not set) and by fitting (Full Fitting / Not set), so gaps in data are visible.
2. Damaged units list — small table: frame no, model, branch, damage note, age. Only shown when damaged units exist, with a link to the unit page.
3. Stock transfers — recent transfers table (number, date, from → to using short location codes, units, status badge) limited to the latest 10, plus a small status count strip.
4. Most sold models — top 10 models by invoiced units in the selected period, from sales invoices joined to their vehicle unit's model. Shows current stock cover next to each model (units on hand / units sold), so slow and fast movers are obvious.
5. Most interested models — top 10 models by imported lead enquiries in the same period, with a "stock on hand" column so demand vs availability can be compared.

## Period control

Sales and leads sections need a time window; stock KPIs are point-in-time. A small period selector (This month / Last 30 days / Last 90 days / This year, default This month) sits above those two sections and applies only to them.

## Filters and scope

Demand data follows the same Dealer / Branch selection already on the page and the user's role scope (executives/managers see only their permitted dealer/branch), matching how the sales dashboard attributes records.

## Technical notes

- Extend the existing `vehicle_units` query on `src/routes/c.$slug/stocks.dashboard.tsx` with `fitting_status`, `condition_status`, `damage_note` (already used by `CurrentStockView`).
- New queries in the same route: `stock_transfers` with `stock_transfer_items` counts, `sales_invoices` (invoice_date, dealer/location, vehicle_unit_id) resolved to model via the already-loaded units map, and `lead_enquiries` (enquiry_date, model_name, dealer_id, location_id) via the existing `useLeadEnquiries`-style paged fetch.
- All fetching uses `fetchAllRows` with ranged paging; charts use `useChartLayout` so they stay mobile-friendly.
- No schema changes and no writes.
