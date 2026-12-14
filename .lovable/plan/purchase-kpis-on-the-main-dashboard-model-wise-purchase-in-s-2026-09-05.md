# Purchase KPIs on the main dashboard + model-wise purchase in stock demand

## What "purchase" means here

A purchase = a vehicle unit received into stock. Counting is done on the unit's
received date (falling back to MRN date, then dispatch date when the received date
is blank), so the numbers follow the same date-on-the-document rule used for sales.
Cancelled/void purchase paperwork is not counted.

## Main dashboard

Follows the existing Dealer / Branch filters and the selected period.

1. New KPI card — **Total purchase**: units received in the selected period, with a
   small trend line and a footer showing units received today/this month.
2. New chart — **Model-wise purchase**: bar chart of units received per model in the
   period (top 10 models, rest grouped as "Others").
3. New chart — **Branch-wise purchase**: bar chart of units received per branch,
   labelled with the short location code followed by the dealer code (e.g. `THJ (BH)`),
   matching the existing Branch-wise Stock vs Sales chart.

Card sits with the existing KPI row; the two charts go directly under the current
stock/sales charts so the dashboard reads stock → sales → purchase.

## Stock dashboard

In the existing **Demand** block (which today shows "Most sold models" and
"Most interested models"), add a third panel: **Most purchased models** — top 10
models by units received in the same selected demand period, with the current
stock-on-hand count beside each model so intake vs availability is comparable.
The panel uses the same period buttons and Dealer/Branch filters already on the page.

## Technical notes

- New `purchaseKpiQuery`, `purchaseByModelQuery`, and `purchaseByBranchQuery` in
  `src/lib/dashboard.queries.ts`, all reading `vehicle_units` via the existing
  `fetchUnits` paged helper with `received_date` / `mrn_date` / `dispatch_date`,
  `model_name`, `dealer_id`, `location_id`.
- Branch labels reuse the compact code helper already used by the branch stock chart.
- `src/routes/c.$slug/dashboard.tsx`: add the KPI card (existing `KpiCard`) and two
  `ChartCard` bar charts with the same fixed heights as neighbouring charts.
- `src/routes/c.$slug/stocks.dashboard.tsx`: extend the demand section with the third
  model table, aggregated from the units already loaded on that page.
- No schema changes, no writes, no changes to existing stock/sales counts.
