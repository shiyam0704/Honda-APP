# My Dashboard — personal performance view for employees

Every employee gets their own dashboard showing only the records they own (leads they captured, bookings/allocations/invoices/insurance/registrations they are the executive on), with the same look and filters as the existing dashboards.

## What the employee sees

New menu item **My Dashboard** (Sales section, visible to every signed-in employee — no special permission needed), route `/c/{slug}/my-dashboard`.

Date range toolbar (This month default, same presets as the main dashboard). No dealer/branch pickers — the page is locked to the signed-in employee's own dealer/branch and own records.

KPI cards (current period vs previous period delta):
- Leads captured
- Quotations
- Bookings
- Allocations
- Invoices (retail)
- Insurance done
- Registrations done
- Lead → booking conversion %

Charts and lists:
- Daily trend: leads vs bookings vs invoices
- My funnel: Leads → Quotation → Booking → Allocation → Invoice → Registration
- Top models I sold (bar)
- Follow-ups due: my leads with a follow-up date today/overdue, with quick call links
- My recent activity: latest 15 records across stages, each linking to its record page

When the signed-in user has no matching employee record, the page shows a short "no employee profile linked" message instead of company-wide numbers.

## Managers and above

Same page, but the numbers stay personal (records they own). Managers keep the existing team dashboards; a small note links back to the main dashboard.

## Technical notes

- Reuse the existing scope system (`src/lib/scope.ts`). The page forces an own-level scope built from `useWorkspace().scope` + `useCurrentEmployee`, so filtering is by `executive_employee_id` / `booked_by_employee_id` (fallback `created_by`), plus the employee's dealer/branch.
- New query module `src/lib/my-dashboard.queries.ts` with per-employee queries for leads, bookings, allocations, invoices, insurances, registrations — each applying `.eq(ownerColumn, employeeId)` server-side rather than filtering client-side, so it stays fast on large datasets.
- New route `src/routes/c.$slug/my-dashboard.tsx` reusing `DateRangeToolbar`, `KpiCard`, `ChartCard`, and the shared chart/format helpers in `src/lib/dashboard.ts`.
- Register the nav entry in `src/lib/nav.ts` with no permission gate (or a new always-allowed `dashboard.self` key seeded true for every role) so executives and staff can reach it.
- Existing pipeline-stage rules (`src/lib/pipeline-stage.ts`) are applied so a customer is only counted at their current stage.
- No schema changes.
