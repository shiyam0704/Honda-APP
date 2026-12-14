# Roles & permissions audit + Executive "own data only"

## What I found
- The "executive sees only their own records" rule exists today only inside the app screens (a filter applied after data is downloaded). The database itself lets **any company member read every booking, allocation, invoice, insurance, registration and customer**. A curious executive could still reach other people's data, and any screen that forgets the filter leaks it.
- Permission switches are checked in the app, but not all pages/buttons are confirmed against their keys, and delete/edit rights are not enforced by the database for most sales tables.

## What will change

### 1. Full permission key audit (every key, every role)
- List every switch on Roles & Permissions and map it to the menu, page, and buttons it controls (view / manage / delete / approve / upload).
- Fix any page or button that ignores its key, uses the wrong key, or still checks the role name directly (about 60 spots).
- Make sure every switch saves, reloads correctly, and new companies get the same starting settings.

### 2. Executive role — own data only, enforced by the database
An executive (also Officer and Staff) sees only:
- **Bookings** where they are the booking executive.
- **Allocations, invoices, insurance, registrations** linked to their own bookings, or where they are the named executive.
- **Customers** attached to their own records.
- **Leads/enquiries** where they are the DSE.
- **Dashboards / My Dashboard / reports** counted from their own records only.
- Stock Search and Products stay company-wide (they need to see available bikes).

Managers/GMs keep their whole dealer; Admin and Senior Manager keep everything. Records with no executive fall back to "who created it".

### 3. Executive walk-through test
- Sign in as a real executive and check each menu: what shows, what's hidden, what they can create/edit/delete, and that counts match only their own records.
- Repeat quickly for Manager and Admin to confirm nothing broke for them.
- Report a simple pass/fail table per role and screen.

## Technical details
- New security-definer helpers: `private.my_scope_level(ws)` (all/dealer/own from workspace_members.role), `private.my_employee_id(ws)` (employees matched by auth email), `private.my_dealer_id(ws)`.
- Replace SELECT/UPDATE policies on sales_bookings, sales_allocations, sales_invoices, sales_insurances, sales_registrations, customers, lead_enquiries with: all → member; dealer → `dealer_id = my_dealer` (or null); own → owner column (`booked_by_employee_id` / `executive_employee_id` / `dse_employee_id`) = my employee, OR linked booking/invoice owned by me, OR `created_by = auth.uid()` when no owner set.
- Add `private.has_perm(ws, key)` checking role_permissions; use it in INSERT/UPDATE/DELETE policies for sales tables so switches are enforced server-side, not just in the UI.
- Keep `src/lib/scope.ts` client filtering as a second layer; audit `rg "role ===|isAdmin"` usages and swap to `can(key)`.
- Verify with Playwright using minted sessions for an executive, manager and admin account (will ask which accounts to use if several).

## Risk
Executives with no matching employee record (email mismatch) would see nothing after this change — the audit will list any such users first so they can be linked before switching on.
