# Executive detail page from the Executive Leaderboard

## What you get
- In Executive Performance, each name in the **Executive leaderboard** becomes a link.
- Clicking opens a new **Executive detail** page for that person. It keeps the current dealer, branch and date filters, and has a Back button.

## Executive detail page
Header: executive name, dealer and branch codes, and the date range picker (default This Month).

**Comparison table.** Every parameter gets these columns:

| Parameter | This period | Last period | Change | Team this period | vs Team |
|---|---|---|---|---|---|

- "Last period" is the same length of time just before the selected range (This Month compares with Last Month).
- "Team this period" is the overall figure across everyone in the same dealer/branch scope. Rates are compared directly. Counts are shown next to the team average per executive.
- Change is shown with an up or down arrow, green when it's better and red when it's worse.

**Lead parameters** (from lead enquiries, counted on enquiry date): Enquiries, Open, Booked, Invoiced, Lost, Booking rate, Conversion, Loss rate, Avg follow-ups, Follow-up coverage, Overdue follow-ups, Enquiry → Booking days, Booking → Invoice days.

**Retail parameters** (from app sales, counted on invoice date, live and non-cancelled only): Retails (invoices), Bookings, Allocations, Insurance done, Registration done, Retail share of team (%), and the executive's rank in the team.

**Below the table:**
- **Follow-up breakup for this executive**: the number and percentage of their enquiries with 0, 1, 2, 3, 4 and 5+ follow-ups, plus the average. Columns: this period, last period and team this period. An All / Open-enquiries toggle is included.
- Retails by model, this period vs last period.
- Stage breakup bars, this period vs last period.

## Technical details
- New route `src/routes/c.$slug/leads.executive_.$exec.tsx`. The `$exec` param is the executive name, URL-encoded. Search params carry dealer, branch, preset, from and to. It has its own head() and the same access as leads/executive (add it to ROUTE_PERMISSIONS in nav.ts).
- `ExecScorecard`: new optional `linkFor(name)` prop. The name cell renders a `<Link>` only on the executive page. The Total row is not a link.
- New `src/lib/exec-compare.ts`: `previousRange(from, to)`, `leadMetrics(rows)` (reusing execStats/convPct/lossPct/avgFup plus speed and coverage logic, moved out of leads.executive.tsx and shared), `retailMetrics(...)`, and `delta()`.
- Leads come from the existing cached `useLeadEnquiries` (no extra download), filtered with `leadDealerBranchOf`.
- Retail data: new date-bounded queries (covering the previous range start through the current range end) on sales_invoices, sales_bookings, sales_allocations, sales_insurances and sales_registrations. Each selects only id, date, booked_by_employee_id/executive, dealer_id and location_id, excludes cancelled records, and includes archived rows so last month stays complete. The executive is matched to employees by name through the existing employee lookup, and dealer/branch codes are shown only as codes.
- No database changes.
