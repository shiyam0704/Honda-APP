# Main Dashboard KPI update

## What changes

1. **Insurance pending** becomes its own card — count of all live invoices that still have no insurance policy, across all time (not limited to the chosen date range).
2. **Registration pending** becomes its own card — all live invoices still without an RTO registration, across all time.
3. **Invoices cancelled** becomes its own card — number of invoices cancelled inside the selected date range (and selected dealer/branch), counted on invoice date.
4. **Top 5 models by bookings** chart is removed from the dashboard.

The existing "Total insurance" and "Total registrations" cards stay, but their small "Pending" footers are dropped since pending now has dedicated cards.

## Technical notes

- `src/routes/c.$slug/dashboard.tsx`: add three `KpiCard`s using values already loaded (`insCur.data.pending`, `regCur.data.pending`, `cancelledCur.data.invoices`); remove the pending footers from the insurance/registration cards; delete the "Top 5 models" `ChartCard` block, the `topModels` query, and the now-unused `topModelsQuery` import.
- `insuranceKpiQuery` / `registrationsKpiQuery` in `src/lib/dashboard.queries.ts` already compute `pending` over all live invoices with no date filter, so no query change is needed; `cancelledKpiQuery` already returns range-scoped cancelled invoice counts.
- No database or business-logic changes.
