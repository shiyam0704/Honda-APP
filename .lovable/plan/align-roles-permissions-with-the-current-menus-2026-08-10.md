# Align Roles & Permissions with the current menus

The permission list on Settings → Roles & Permissions has drifted from the app's actual menus. Some pages that exist today have no matching switch (so they can't be restricted), and some switches point at pages that no longer exist.

## What's out of sync today

Pages with no dedicated permission (they currently ride on a broader one):
- Sales → Sales Dashboard (uses "View sales")
- Sales → Stock Search (page still exists under Sales)
- Stocks → Stock Dashboard, Current Stock, Aged Stock, Unit detail page (all use "View stocks")
- Settings → Appearance (uses "Company settings")
- Settings → Purchase numbering/approvals (uses "Company settings")
- Employees → login/password provisioning (no separate switch)

Switches with no page behind them any more:
- "Adjust stocks" (Stock Adjustment menu was removed)
- "View ledger" (no ledger page)
- Duplicate stock-search switch under both Sales and Stocks

## What will change

1. Rewrite the permission catalog so every group matches a top-level menu, and every switch inside it matches a real page or action:
   - Dashboard, Assistant
   - Sales: Sales dashboard, Leads, Bookings, Allocations, Invoices, Registrations, Customers, Stock search
   - Stocks: Stock dashboard, Current stock, Aged stock, Vehicle units, Transfers
   - Purchases: Requests, Orders, Load plans, Purchase data (view / manage / approve as today)
   - Service, Marketing, Products, Employees (incl. departments and employee logins), Locations, Settings, Audit
2. Update the route-permission map so each page checks its own new key, and the sidebar / bottom nav hides sub-items the role can't open.
3. Retire the dead keys (stock adjust, ledger, duplicate stock search) from the UI and from stored grants.
4. Database migration to seed the new keys for every existing company and every role, using sensible defaults per role (Admin/Senior Manager full; General Manager cross-department; Manager department-level; Executive sales + leads only; Officer limited; Staff view-only) and to remove the retired keys. Existing customised grants for keys that stay are preserved.
5. Keep the collapsible group layout and the per-module master enable/disable switch already on the page.

## Technical notes

- `src/lib/roles.ts` — rewrite `PERMISSIONS` and `PERMISSION_GROUP_ORDER`; add a shared default-grant map so the UI and the SQL seed stay in one place conceptually.
- `src/lib/nav.ts` — update `ROUTE_PERMISSIONS` for the new keys; extend `resolvePermission` so parent entries (Sales, Stocks, Purchases, Settings) appear when any child permission is granted.
- Sub-menu definitions in the `sales`, `stocks`, `purchases`, `settings` layout routes get per-item permission gating.
- `public.seed_role_permissions()` trigger function updated so new companies get the same catalog.
- Migration: insert missing `role_permissions` rows per workspace/role with the new defaults; delete rows for retired keys.

## Verification

- Sign in as an Executive-role account and confirm only Sales and Leads menus appear, with sub-items limited to the granted ones.
- Toggle a single sub-permission off as Admin and confirm the page becomes inaccessible (direct URL included).
