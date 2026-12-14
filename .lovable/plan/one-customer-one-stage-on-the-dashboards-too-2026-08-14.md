# One customer, one stage — on the dashboards too

The sales funnel already applies the rule, but the KPI tiles still count every booking, allocation, invoice and registration, so the same customer is counted more than once. This change extends the same current-stage rule to the dashboard numbers.

## Sales dashboard

- Bookings, Allocations and Invoices tiles count only records that are still the current step of their deal (nothing downstream exists). Registrations stay as they are — it is the last stage.
- Retails (invoices) tile keeps counting all invoices in the range, since retail is a sales result, not an open stage. It gets a short hint saying so.
- New tile: **Customers in pipeline** — the unique customer count across all live stages (Leads + Bookings + Allocations + Invoices + Registrations under the current-stage rule), so the five stage numbers add up to it with nobody counted twice.
- Previous-period comparisons use the same rule, so the up/down deltas stay honest.
- Trend chart is unchanged: it shows activity per day, not open items.

## Main dashboard

- The Bookings tile counts only bookings that have not moved on to allocation, invoice or registration.
- Registrations and Pending registrations are unchanged (registration is the final stage; pending is already "invoices without a registration").
- Booking → Invoice rate keeps using all bookings in range, since it measures conversion over the period rather than open items.

## Technical notes

- Both dashboards read the existing `usePipelineStages(workspaceId)` hook from `src/lib/pipeline-stage.query.ts`; no new query or schema change.
- `src/routes/c.$slug/sales.dashboard.tsx`: filter `cur`/`past` booking, allocation and invoice counts through `pipeline.isCurrent(id)` for the KPI tiles; add the unique-customer tile derived from the same per-stage current sets (unique by pipeline deal key).
- `src/routes/c.$slug/dashboard.tsx`: the Bookings tile switches from `bookingsKpiQuery.total` to a current-stage count; keep the existing query for the conversion KPR.
- `src/lib/pipeline-stage.ts` gains a small helper to return the deal key for a record id, so the dashboard can count unique customers rather than unique rows.
