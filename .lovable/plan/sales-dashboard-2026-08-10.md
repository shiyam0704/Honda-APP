# Sales Dashboard

A dedicated Sales dashboard with its own KPIs, charts and a registration-pending watchlist, filtered by dealer, branch and date range — matching the look and behaviour of the Stock Dashboard.

## Where it lives

New page at **Sales → Dashboard** (first tile on the Sales page, and the default landing card). Visible to anyone with sales view access.

## Filters (top bar)

Dealer → Branch → Date range, in that order, consistent with the rest of the app:

- **Dealer**: all dealers or one dealer
- **Branch**: branches of the chosen dealer
- **Date range**: Today, Yesterday, This week, Last week, This month, plus a custom from–to picker

Every KPI, chart and list below respects all three filters. Date filters apply to each record's own date (booking date, invoice date, registration date, lead created date).

## KPIs (with previous-period comparison)

1. **Retails (invoices)** — units invoiced in the period
2. **Bookings** — new bookings created
3. **Allocations** — units allocated to customers
4. **Registrations** — RTO registrations completed
5. **Pending registrations** — invoiced units with no registration yet (flagged as a "lower is better" metric)
6. **Booking → retail conversion %** — invoices vs bookings
7. **Avg days booking → invoice** — delivery speed
8. **Avg days invoice → registration** — RTO turnaround

## Charts

- **Daily trend** — bookings vs invoices vs registrations per day across the selected range
- **Sales funnel** — Leads → Bookings → Allocations → Invoices → Registrations
- **Model-wise retail** — top models sold in the period
- **Executive-wise retail** — leaderboard of sales executives by units invoiced
- **Branch-wise retail** — units invoiced per branch (only when "All branches" is selected)
- **Purchase type / financier split** — cash vs finance mix

## Top 5 long-pending registrations

A table of the five oldest invoices still without a registration record, sorted by days pending (longest first), showing:

Invoice no · Invoice date · Days pending (colour-coded: green under 15 days, amber 15–30, red over 30) · Customer · Frame no · Model / Variant / Colour · Branch · Sales executive

Frame numbers link to the unit detail page, and the table header links through to the full Registrations page so the whole backlog can be worked through. This list ignores the date filter deliberately — it always shows the genuinely oldest pending items — while still respecting dealer and branch.

## Technical notes

- New route file `src/routes/c.$slug/sales.dashboard.tsx` following the structure of `stocks.dashboard.tsx` (PageHeader, KpiCard, ChartCard, DataTable, recharts bars/lines, shared palette from `src/lib/dashboard.ts`).
- Reuses `DateRangeToolbar`; extends it with an optional branch selector (dealer-dependent) so the main dashboard keeps its current behaviour.
- Data comes from a few filtered reads of `sales_bookings`, `sales_allocations`, `sales_invoices`, `sales_registrations` and `leads`, scoped by `workspace_id`, joined client-side on `invoice_id` / `booking_id` for funnel and pending calculations. Registration-pending is derived from invoices that have no matching row in `sales_registrations`.
- Route permission `"/sales/dashboard": "sales.view"` added to `ROUTE_PERMISSIONS`, plus a Sales index tile.
- Fully responsive: 2-column KPI grid and stacked filters on mobile, 4-column on desktop.
