# Sales Dashboard — pending-first KPI layout

Reorder the Sales Dashboard around retails and pending work, drop the pipeline-customer KPI and the long-pending table, and add a credit-status chart. Dealer / Branch / Date filters and journey-based counting stay exactly as they are.

## KPI rows

**Row 1**
1. Retails (invoices) — units invoiced in the period, with previous-period comparison
2. Allocation pending — allocated but not yet invoiced, shown as `count / total allocations` with %
3. Booking pending — booked but not yet allocated, `count / total bookings` with %
4. Leads pending — leads not yet booked, `count / total leads` with %

**Row 2**
5. Registration pending — invoiced with no RTO record, `count / total invoices` with %
6. Insurance pending — invoiced with no policy, `count / total invoices` with %
7. Avg booking → invoice days
8. Avg invoice → registration days

Removed: Customers in pipeline, Registrations, Leads/Bookings/Allocations volume cards, Lead→booking, Booking→retail, Registration/Insurance completion %, Open bookings/allocations, Insurance expiring 30d.

## Charts, in order

1. Sales funnel (unchanged)
2. Daily trend (unchanged)
3. Executive-wise retail — top 15 (was 10)
4. Model-wise retail — top 15 (was 8)
5. Branch-wise retail (hidden when a single branch is selected)
6. Pending ageing (unchanged)
7. Purchase type mix
8. Finance company split — when the financier is "Other"/blank on a financed invoice, the hypothecation name is used as the label instead
9. Credit status — Yes / No counts for financed invoices (new)

The "Top 5 long-pending registrations" table is removed.

## Technical notes

- `src/routes/c.$slug/sales.dashboard.tsx` only; no schema or query-shape changes beyond adding `hypothecation` and `credit_status` to the invoice select.
- Pending counts come from the existing journey model: `openAtStage(journeys.list, 'lead' | 'booking' | 'allocation')` for the pre-invoice pendings, and the existing `pendingAll` / `insuranceStats.pending` for the post-invoice pendings. Percentages use the matching journey stage total (`jCur.*`) as the denominator.
- KPI cards use the existing `KpiCard` with `positiveIsGood={false}` for pending metrics; the `%` shown in the value/hint, e.g. `12 / 80` with hint `15% pending`.
- Credit status chart: bar chart over invoices where `purchase_type === 'finance'`, grouping `credit_status` true → "Yes", false → "No", null → "Not set".
- Unused imports, the `topPending` memo and `pendingTone` helper get removed with the table.
