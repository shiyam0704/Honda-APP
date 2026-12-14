# Sales Dashboard — single flow, most important first

One continuous dashboard (no split sections). KPIs and charts are ordered by importance: headline outcome numbers first, then the journey view, then supporting breakdowns and the pending worklist. Dealer / Branch / Date-range filters at the top stay as they are and drive everything.

## Counting rules

- Each stage is counted **on its own date** — a booking counts in the month it was booked, a registration in the month it was registered.
- A journey is counted at **every stage it has passed**, not only the stage it currently sits at. If a unit is registered, that journey also counts as an invoice, an insurance and an allocation even when no separate row exists for those earlier steps (missing steps implied from the record's links and its customer).
- Result: the funnel always steps down — e.g. 6 leads / 5 bookings / 4 allocations / 3 invoices / 2 insurance / 1 registration for six journeys spread one per stage.
- Cancelled records are excluded, exactly as today.

## KPI order

**Headline (row 1)**
1. Retails (invoices) — units invoiced in the period
2. Registrations — RTO completed
3. Pending registration — invoiced, no RTO record (lower is better)
4. Pending insurance — invoiced, no policy yet (lower is better)

**Journey volume (row 2)**
5. Leads
6. Bookings
7. Allocations
8. Insurance done

**Conversion & quality (row 3)**
9. Lead → booking %
10. Booking → retail %
11. Registration completion % (registered ÷ invoiced)
12. Insurance completion % (insured ÷ invoiced)

**Speed & open work (row 4)**
13. Avg booking → invoice days
14. Avg invoice → registration days
15. Open bookings (booked, not yet allocated) and open allocations (allocated, not yet invoiced)
16. Insurance expiring in 30 days

Every count KPI carries the previous-period comparison as today.

## Charts, in order

1. **Full sales funnel** — Leads → Bookings → Allocations → Invoices → Insurance → Registrations, with step % and overall %, using the cumulative rule above.
2. **Daily trend** — leads, bookings, invoices, registrations per day (unchanged).
3. **Executive-wise retail** — units invoiced per executive.
4. **Model-wise retail** — top models invoiced.
5. **Branch-wise retail** — hidden when a single branch is selected.
6. **Pending ageing** — invoices waiting for insurance/registration bucketed 0–7 / 8–15 / 16–30 / 30+ days.
7. **Purchase type mix** and **Finance company split** (existing, kept last).

**Top 5 long-pending registrations** table stays at the bottom, unchanged.

## Technical notes

- Extend `src/lib/pipeline-stage.ts` with a journey view (`reachedStage(id)` / per-deal step map) so a stage total can include journeys whose earlier rows are missing. Existing `isCurrent` / `movedTo` behaviour stays unchanged — other pages depend on it.
- Add `src/lib/sales-dashboard.ts` for cumulative stage counting, open-stage counts, gap-day averages and ageing buckets, keeping the route file presentational.
- `src/routes/c.$slug/sales.dashboard.tsx`: reorder the KPI grid (2 cols mobile / 4 desktop) and chart grid per the lists above; extend the existing single query's selected columns with the link/customer/status fields (`lead_id`, `allocation_id`, `customer_id`, `customer_phone`, `status`, lead `stage`/`sales_cycle`) needed for journey matching.
- Reuses `KpiCard`, `ChartCard`, `FunnelChart`, `DateRangeToolbar`, `DataTable`, scope filtering and `shortLocationLabel` unchanged.
- No database or schema changes.
