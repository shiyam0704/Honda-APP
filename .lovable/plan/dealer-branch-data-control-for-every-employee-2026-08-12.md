# Dealer & branch data control for every employee

## Rules to apply

| Role | Sees data of |
| --- | --- |
| Admin / platform admin | Whole company |
| Senior Manager | All dealers |
| General Manager | Their own dealer (all its branches) |
| Manager | Their own dealer (all its branches) |
| Executive / Officer / Staff | Their own branch only |

Always company-wide (no scope): **Stock Search**, and the product catalog
(products, models, variants, colours, categories) plus the locations list.

## How a person's dealer/branch is known

Each signed-in user is matched to their employee record by email inside the
company. That record already carries the dealer and branch — checked in the
database: every current Senior Manager, General Manager and Executive login has
both filled in. If a login has no employee record, they are treated as
branch-less and see nothing outside the shared pages until an admin sets their
branch on the employee page.

## What changes in the app

1. A single "my scope" value (all / dealer X / branch Y) is loaded once with the
   company info and made available to every page.
2. Dealer & branch filter dropdowns everywhere (dashboards, sales, leads,
   stocks, purchases, employees, retail units, transfers) show only what the
   person is allowed to pick, and are locked to that value when there is only
   one choice.
3. Every list, KPI, chart and export applies the scope to its query, so counts
   match what the person can see:
   - Main dashboard, Sales dashboard, Stock dashboard, Lead dashboard
   - Bookings, Allocations, Invoices, Registrations, Customers, Retail units
   - Leads details, Current stock, Aged stock, Unit page, Transfers
   - Purchases (requests, orders, load plans, purchase data)
   - Employees / staff directory
4. New records created by a scoped user are pre-filled and locked to their
   dealer/branch, so a branch executive cannot file a booking for another branch.
5. Stock Search and the catalog pages stay unfiltered as agreed.

## Technical notes

- Extend `use-workspace.ts` to resolve the employee row (by `lower(email)`)
  and return `scope: { level: "all" | "dealer" | "branch", dealerId, branchId }`.
  Admin/platform admin and `senior_manager` → `all`; `general_manager` and
  `manager` → `dealer`; all other roles → `branch`.
- Add `src/lib/scope.ts` with helpers: `applyScope(query)` for Supabase
  builders (adds `.eq("dealer_id", …)` / `.eq("location_id", …)`),
  `scopeRows(rows)` for client-side arrays, and `scopedDealerOptions` /
  `scopedBranchOptions` for the filter toolbars.
- Wire the helpers into `DateRangeToolbar`, `DealerBranchFields`,
  `CurrentStockView` (Stocks page only — the Sales "Stock Search" mount passes
  `unscoped`), `dashboard.queries.ts`, and each list route under
  `src/routes/c.$slug/`.
- No database migration and no permission changes; this is filtering on top of
  the existing roles and permissions.
