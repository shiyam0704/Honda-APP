# Executive-level data ownership across the sales flow

## Who sees what

| Role | Sees |
| --- | --- |
| Admin / Platform admin | Everything |
| Senior Manager | All dealers |
| General Manager / Manager | Their own dealer (all its branches) |
| Executive / Officer / Staff | Only records where they are the executive |

"Their own" = records naming them as the executive / booked-by / assigned employee.
When a record has no executive on it, it falls back to the person who created it,
so nothing becomes invisible to everyone.

## Pages this applies to

Capture Leads (list + Kanban), Bookings, Allocations, Invoices, Registrations,
Retail Units, Customers, and the Sales dashboard KPIs/charts — all counts,
lists, exports and detail pages use the same rule so numbers always match.

Unchanged: Stock Search / Current Stock and the catalog (products, models,
variants, colours, categories, locations) stay company-wide, as agreed earlier.

## Behaviour details

- An executive opening a record that isn't theirs (by URL) gets the standard
  "No access" message instead of the data.
- New records created by an executive are pre-filled and locked to themselves,
  their dealer and their branch.
- Branch/dealer filters keep working for managers and above; for executives the
  dealer/branch pickers stay locked and an "Executive" filter is hidden since
  there is only one possible value.
- Roles & Permissions page gets a short read-only note per role describing the
  data visibility level, so the rules are visible where roles are managed.

## Technical notes

- Extend `Scope` in `src/lib/scope.ts` with a new level `"own"` plus
  `employeeId`. `scopeLevelForRole`: admin/platform/senior_manager → `all`;
  general_manager/manager → `dealer`; everyone else → `own`.
- `use-workspace.ts` already resolves the employee row by email; also return
  `employeeId` (and `userId`) in the scope object. If no employee row matches,
  the user falls back to `branch` behaviour as today.
- Add `ownEmployeeColumns` per table to `scope.ts` and extend `applyScope` /
  `scopeRows` / `rowInScope`:
  - `leads` → `executive_employee_id` (fallback `sales_team_employee_id`)
  - `sales_bookings`, `sales_allocations`, `sales_invoices`,
    `sales_registrations` → `booked_by_employee_id`
  - `vehicle_units` (retail) → `exe_employee_id`
  - `customers` → via their linked lead/booking executive; when unlinked, dealer
    scope applies.
  Own-level always also applies the dealer/branch narrowing.
- Update the queries in `sales.leads.tsx`, `sales.bookings.tsx`,
  `sales.allocations.tsx`, `sales.invoices.tsx`, `sales.registrations.tsx`,
  `sales.retail.tsx`, `sales.customers.tsx`, `sales.dashboard.tsx` and
  `LeadsKanban.tsx` to pass the scope through `applyScope`/`scopeRows`.
- Lock the executive field in `BookingForm`, `LeadCaptureDialog`, `LeadWizard`
  and the conversion dialogs when scope level is `own`.
- No database migration; this is filtering layered on the existing roles and
  permissions.
