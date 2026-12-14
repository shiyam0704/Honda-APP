# Managers and above see every executive's leads and bookings

Goal: any user with role manager, general manager, senior manager or admin must see all leads and bookings entered by every executive in the dealerships they cover — never just their own branch or their own records.

## Current state (verified)

- Role mapping: senior manager / admin see everything; general manager and manager are scoped to their whole dealer; everyone else sees only their own records.
- Database access rules on leads, bookings, allocations and invoices are workspace-wide, so nothing is being hidden by the backend — all narrowing happens in the app.
- The Balu managers (balaji, vaishu) are correctly linked to employee records with the Balu dealer, and every lead/booking row carries a dealer, so on paper they should already see everything.

Because the data does not explain the report, the exact cause is unconfirmed. Step 1 reproduces it before changing behaviour.

## Plan

1. Reproduce: sign in as a manager account and compare the row count shown on Capture Leads, Leads Kanban and Bookings against the true dealer totals; note which entries are missing (other branches, other executives, or moved-on pipeline rows).
2. Harden the scoping rule so dealer-level users (manager / GM) always see:
   - every record of their dealer regardless of which branch or which executive it belongs to,
   - records that carry only a branch of their dealer (no dealer stamped),
   - records with no dealer or branch stamped at all (currently these are silently hidden for manager-level users).
3. Make sure list filters never pre-narrow a manager: dealer stays locked to their dealer, branch and executive filters default to "All", and the executive dropdown lists sales staff from every branch of the dealer, not only the manager's own branch.
4. Keep the Executive column visible on Leads, Bookings and Allocations for manager and above.
5. Remove a truncation risk: the shared list page fetches without paging, so any table passing 1000 rows would silently drop entries. Switch it to the paged fetch already used elsewhere.
6. Verify again as a manager: counts on Leads and Bookings match the dealer totals, entries from several different executives and branches are present, and an executive account still sees only their own.

## Technical notes

- `src/lib/scope.ts`: adjust `rowInScope` for the `dealer` level (unattributed rows and branch-only rows) — this is the single filter used by every list.
- `src/components/app/CrudPage.tsx`: replace the single `select("*")` with `fetchAllRows` from `src/lib/paged-query.ts`.
- `src/routes/c.$slug/sales.leads.tsx`, `sales.bookings.tsx`, `sales.allocations.tsx`, `sales.invoices.tsx`: confirm `scopedFilter` leaves branch/executive unlocked at dealer level and that the executive options come from the whole dealer.
- No database or permission changes are needed.
