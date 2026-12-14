# Wire Roles & Permissions to the Settings screen

## What's wrong today
- 15 switches on the Roles & Permissions screen do nothing. Delete switches for bookings, allocations, invoices, insurance, registration and customers are among them, along with purchases manage/delete, leads manage/delete, marketing manage and the old captured-lead switches.
- 9 checks inside the app have no switch at all, so nobody except Admin can ever get them: My Dashboard, Sales Archive, Settings view, Uploads view, Stock manage (spot change / receive), and booking/invoice/registration saving.
- About 60 places decide access by role name ("is admin") and ignore the settings.
- Saving works (only Admin can change the switches), but other users only see changes after they reload the page.

## What will change
1. **Clean up the list**: remove the captured-lead switches, since that feature was removed. Add the missing switches (My Dashboard, Sales Archive, Settings, Uploads, Stock manage). Point the save checks at the existing Manage switches.
2. **Make every switch count**:
   - View switches hide the menu item and block the page.
   - Manage switches show or hide the Add / Edit / Save buttons.
   - Delete / Cancel switches show or hide the Delete and Cancel buttons on bookings, allocations, invoices, insurance, registration, customers, purchases and leads.
3. **Replace hard-coded "admin only" checks** with the matching switch where a matching switch exists. Admin still always has full access.
4. **Apply changes right away**: after a save, the current user's access refreshes at once, and other users get the new access within a minute (no reload needed).
5. **Set sensible defaults** for the new switches for each role in every workspace, so nobody suddenly loses access.

## Verification
- Turn a switch off for a test role, sign in as that role, and confirm the menu item or button disappears. Turn it back on and confirm it comes back.
- Tests and type checks pass.

## Technical details
- `src/lib/roles.ts`: remove the `sales.leads.*` keys. Add `dashboard.self`, `sales.archive.view`, `settings.view`, `uploads.view` and `stocks.current.manage`. Map `sales.*.upsert` to the existing `.manage` keys.
- Use the `*.delete` keys to gate the delete/cancel actions in CrudPage and the sales/purchase pages.
- `use-workspace.ts`: invalidate the permissions query after role-perm saves, and refetch every 60s.
- Migration: insert default `role_permissions` rows for the new keys in every workspace and role, and update the `seed_role_permissions()` trigger to include them.
