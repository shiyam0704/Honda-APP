# Count sales on the document date, not the entry date

## What is wrong today

Sales are already meant to be counted on their own document date (invoice date, booking date, insurance date, registration date). The problem is a timezone shift in how the date filters are built.

The date range presets ("This Month", "Last Month", "Today") are calculated in India time, but they are converted to a plain date using UTC before being sent to the database. In IST (UTC+5:30) that pushes the boundary back by 5.5 hours:

```text
"This Month" starts 01-Sep 00:00 IST
converted for the filter -> 31-Aug
so a 31-Aug invoice is pulled into September
```

That is exactly the case reported: an invoice entered today with invoice date 31-Aug shows up in the current month instead of last month. The same off-by-one hits the end of the range (a 1-Sep record can leak into an August "last month" view) and the "Today"/"Yesterday" presets.

## The fix

Introduce one shared local-date helper and use it everywhere a date-only column (invoice_date, booking_date, allocation_date, insurance_date, registration_date, sold_date) is compared to a range. No behaviour change other than correct day boundaries.

Screens covered (all four you named):
- Main dashboard: retail/invoice KPI and daily trend, branch stock vs sales chart, registration KPI, insurance KPI, and any other range comparison built the same way.
- Sales dashboard: current period and previous period comparisons for booking, allocation, invoice, insurance, registration; funnel, pending and finance charts follow automatically.
- Retail Units and lead/retail reports (reconciliation, executive performance, enquiry-to-invoice): date attribution uses invoice date with the corrected boundaries.
- My Dashboard: scoreboard and peer standing ranges for each stage.

Timestamp-based filters (leads, purchase requests, audit history) keep using their creation timestamp — those are genuine "when entered" records — but their range boundaries are corrected the same way so the day cut-off is IST, not UTC.

## Verification

- Confirm the 31-Aug dated invoices entered on 1-Sep appear under "Last Month" and disappear from "This Month" on all four dashboards.
- Confirm month totals for August match the retail count already reconciled against the supplier report.
- Confirm "Today" and "Yesterday" presets show the correct days.

## Technical notes

- Add `ymd(date)` to `src/lib/dashboard.ts` using `date-fns` `format(d, "yyyy-MM-dd")` (local time) and export it.
- Replace every `range.from.toISOString().slice(0, 10)` / local `const d = (x) => x.toISOString().slice(0,10)` in `src/lib/dashboard.queries.ts`, `src/routes/c.$slug/dashboard.tsx`, `src/routes/c.$slug/stocks.dashboard.tsx` and any report using the same construction with `ymd(...)`.
- For timestamp columns keep `toISOString()` (full ISO), which is already correct since the range endpoints are real local instants.
- Sweep for remaining `toISOString().slice(0, 10)` used in filtering (not in "default today" form values, which stay as-is unless they also need local dates for new records — those will be switched to `ymd(new Date())` so a record created after 05:30 IST is not stamped with yesterday's date).
- No schema or data changes.
