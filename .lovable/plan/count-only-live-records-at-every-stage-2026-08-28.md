# Count only live records at every stage

## What the check found

Statuses currently in the database:

- Invoices: 687 invoiced, 2 paid, **1 cancelled**
- Bookings: 334 converted, 19 confirmed, 37 draft, 4 booked, **3 cancelled**
- Allocations: 328 invoiced, 23 allocated, **6 cancelled**
- Insurance: 623 active · Registrations: 390 registered, 45 applied (none cancelled today)

The journey engine (`src/lib/sales-dashboard.ts`) already drops cancelled rows, but the Sales Dashboard's headline cards and charts count the raw rows it fetched (`cur.invoices.length`, `scoped.invoices`), which still include the cancelled invoice. The same is true of the main dashboard KPIs and the reports listed below — they query `sales_invoices` with no status filter, so a cancelled retail is still counted, and it also inflates the "insurance pending" and "registration pending" denominators.

## Changes

1. One shared rule for "live" records: cancelled (or void) is never counted, at any stage. Draft invoices are also excluded from retail counts, since a draft invoice is internal and not a sale yet; draft bookings stay counted as bookings (that is a normal booking state).
2. Apply the rule wherever a stage is counted:
   - Sales Dashboard — Retails card, funnel invoice step, all invoice-driven charts (branch, executive, model, purchase type, credit status), insurance/registration pending and their ageing lists, and the trend chart.
   - Main dashboard KPIs — retail units, registration pending/total, insurance pending/total.
   - My Dashboard — own retails and the peer-ranking leaderboard.
   - Retail Units page, Retail Reconciliation and the Enquiry-to-Invoice duration report (the last one already filters cancelled; it is only aligned to the shared helper).
3. Cancelled bookings, allocations, insurance and registrations are excluded from their own counts too, so the funnel and pending numbers stay consistent as more records get cancelled later.

Net effect today: retail totals drop by 1 (the cancelled invoice), and the bookings/allocations counts on the raw-row cards lose the 3 and 6 cancelled rows.

## Technical notes

- Add small predicates in `src/lib/invoice-status.ts` (or a shared `src/lib/record-status.ts`) — `isLiveInvoice(status)` (excludes cancelled/canceled/void/draft) and `isLiveRecord(status)` (excludes cancelled/canceled/void) — reusing the existing `normalizeInvoiceStatus`.
- `src/routes/c.$slug/sales.dashboard.tsx`: filter the fetched arrays once in the `scoped` memo so every downstream memo inherits the filter; no per-chart edits beyond that.
- `src/lib/dashboard.queries.ts`: add `.not("status", "in", "(cancelled,canceled,void,draft)")` to the `sales_invoices` queries in `salesKpiQuery`, `registrationsKpiQuery`, `insuranceKpiQuery` and the recent-invoices list, and the equivalent status filter on the bookings/registrations/insurance queries.
- `src/lib/my-dashboard.queries.ts`: same filter on the owned invoice fetch and on the peer-ranking query.
- `src/components/leads/RetailReconciliation.tsx` and `src/routes/c.$slug/sales.retail.tsx`: filter invoice rows through the helper; `src/lib/enquiry-to-invoice.ts` switches its inline check to the helper.
- No schema, data or permission changes.
