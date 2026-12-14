# Admin-only delete for Leads, Bookings, Allocations, Invoices

Today anyone with "manage" permission on a sales record can delete it. Delete should be limited to the company Admin, while everyone else keeps create/edit and status actions.

## What changes

1. **Leads** (Sales > Capture Leads, table and Kanban): the delete action only renders for Admin.
2. **Bookings**: delete row action only for Admin.
3. **Allocations**: the "release" action keeps working for managers as a *cancel* (status change), but the hard delete variant only for Admin.
4. **Invoices**: delete row action only for Admin.
5. All other pages (products, locations, purchases, stock transfers, taxonomy) keep their current behaviour — no change.

Non-admins simply won't see the trash icon; they keep edit and convert buttons.

## Technical notes

- `useWorkspace()` already exposes `isAdmin` (workspace role `admin`).
- `CrudPage` renders the delete button whenever `canManage` is true. Add an optional `canDelete` control: default stays as-is for existing pages, but Bookings and Invoices pass admin-only. The Actions column keeps rendering for edit even when delete is hidden.
- `sales.leads.tsx` renders its own actions cell — gate the delete control there on `isAdmin`.
- `sales.allocations.tsx` calls `release.mutate({ row, cancel })`; keep the `cancel: true` path for managers and gate the `cancel: false` (hard delete) path on `isAdmin`.
- Backend enforcement: add RLS DELETE policies on `leads`, `sales_bookings`, `sales_allocations`, `sales_invoices` so only members whose `workspace_members.role = 'admin'` can delete, keeping SELECT/INSERT/UPDATE unchanged. This ensures hiding the button isn't the only protection.

## Verification

- Sign in as a manager/executive: no delete on the four pages; edit and convert still work; a direct delete attempt is rejected by the database.
- Sign in as Admin: delete works on all four pages.
