# Make Roles & Permissions actually control the app

## What's wrong today

Checked the Smart Marketing System (`sms`) settings for the Executive role in the database:

- `dashboard.view` = OFF, `assistant.use` = OFF — yet Dashboard and Assistant still appear in the menu and open fine, because the sidebar hard-codes them as always visible and neither page has a permission check.
- Service and Marketing are also hard-coded as always visible.
- Stocks and Purchases are actually switched ON for Executive in the saved settings (`stocks.view`, `purchases.view`, `purchases.manage`, `sales.*` all true). So part of what you see is the saved configuration, not only a bug — those toggles need to be turned off for Executive if the role should be Sales + Leads only.
- Many pages (Assistant, Dashboard, Service, Marketing, Employees, and most sub-pages under Stocks, Purchases, Sales and Settings) have no permission gate at all, so anyone who types or guesses the URL can open them even when the menu hides the link.
- Some newer permission keys in the catalog have no saved row for existing companies, so they silently behave as "off" and can't be reviewed on the Roles page until toggled.

## What will be built

1. Menu driven entirely by permissions
   - Dashboard shows only with "View dashboard"; Assistant only with "Use assistant"; Service only with "View service"; Marketing only with "View marketing".
   - Module entries keep needing both the module toggle and the view permission.
   - Sub-menus inside Sales, Stocks, Purchases, Employees and Settings are filtered by their own view permissions, and a parent entry disappears when none of its children are allowed.
   - Same rules applied to the mobile bottom bar and the "More" drawer.

2. Every page enforces its own permission
   - Add the existing access guard to every company page that lacks one, using the matching key (e.g. Assistant → "Use assistant", Aged/Current/Future stock → "View stocks", Transfers → "View transfers", Bookings/Invoices/Registrations/Allocations → their own view keys, Employees/Departments, each Settings page).
   - Typing a URL for a page you aren't allowed to see shows the "No access" message instead of the page.

3. Landing page respects access
   - If the signed-in user can't view the Dashboard, sign-in and any in-app "home" link land on the first page they *are* allowed to see (e.g. Sales), instead of a blocked Dashboard.

4. Complete and consistent saved settings
   - Backfill missing permission rows for every existing company and role so the Roles & Permissions page lists the full catalog, with new keys defaulting to off (Admin keeps full access).
   - Turn Stocks and Purchases off for Executive in Smart Marketing System so the role matches "Sales and Leads only". Other roles and companies are left untouched.

## Technical notes

- `src/routes/c.$slug.tsx`: replace the `show: true` entries for Dashboard/Assistant/Service/Marketing with `hasPermission(...)` checks; build the nav from a single permission-aware definition shared by sidebar and mobile bar.
- `src/lib/modules.ts` / `src/lib/roles.ts`: add a sub-page map (path → required permission key) used by both nav filtering and the route guards.
- Wrap missing pages in `AccessGuard` (`src/routes/c.$slug/*.tsx`).
- Migration: insert missing `role_permissions` rows (`allowed = false`, admin `true`) for existing workspaces; update the Executive row set for the `sms` workspace to clear stock/purchase keys.
- Admin and platform admin continue to bypass all checks, as today.
