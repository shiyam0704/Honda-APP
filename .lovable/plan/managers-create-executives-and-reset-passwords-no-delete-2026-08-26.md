# Managers: create executives and reset passwords, no delete

## What's happening now

Balaji (Balu Honda) is a Manager. All employee-login actions — create login, reset password, and even listing who has a login — are locked on the server to Admin and Senior Manager only. So when a manager tries to set a new password for someone like Hariharan, the request is rejected. The button can still show on screen, which makes it look broken rather than restricted.

Also, the Manager role today does not include the "Manage employees" or "Manage employee logins" permissions by default.

## What will change

Managers (and General Managers) get:

- Add a new employee and create their login (Executive and below only — never a role at or above their own).
- Reset the password of staff below their rank.
- See the login badge / role of staff in their directory.

Managers do NOT get:

- Deleting employees.
- Removing (revoking) an employee's login.

Deletion of employees and removal of logins stays with Admin and Senior Manager only, for everyone at Manager level and below.

## Details

1. Server side, employee-login actions move from "Admin/Senior Manager only" to a permission + rank check:
   - caller must be platform admin, workspace admin, or a member whose role grants "Manage employee logins";
   - the target's role must rank strictly below the caller's role (a Manager can act on Executive/Officer/Staff, never on another Manager, GM, Senior Manager, or Admin);
   - the target must belong to the same company, and for non-admin callers also to the caller's dealer/branch scope.
2. Revoking a login keeps the stricter Admin / Senior Manager check.
3. On the Employees page: the reset-password button and the password field show only for targets the caller may act on; the delete/deactivate-removal control is hidden for Manager and below.
4. Manager default permissions gain "employees.manage" and "employees.logins" (create/edit staff and logins), while all `.delete` permissions stay off for Manager, as today.
5. Clear messages instead of a bare "Forbidden" — e.g. "You can only reset passwords for staff below your role".

## Technical notes

- `src/lib/platform.functions.ts`: add `assertCanManageLogins(context, workspaceId, targetUserId?)` resolving the caller's `workspace_members` role, checking `role_permissions` for `employees.logins`, and enforcing `ROLE_RANK` ordering plus dealer/branch scope. Use it in `upsertWorkspaceMember`, `resetWorkspaceMemberPassword`, and `listWorkspaceMemberEmails`. `revokeWorkspaceMember` keeps `assertWorkspaceAdmin`.
- Reuse `ROLE_RANK` / `outranks` from `src/lib/roles.ts` and existing scope helpers so behaviour matches the rest of the app.
- `src/routes/c.$slug/employees.basic.tsx`: gate the reset button and per-row password field on `!outranks(myRole, memberRole)`; gate the delete row action and the login-revoke path on Admin / Senior Manager.
- `src/lib/roles.ts`: add `employees.manage` and `employees.logins` to `DEFAULT_ROLE_PERMISSIONS.manager`; a data update grants the same two permissions to the `manager` role in existing companies (Balu Honda, Akshara Honda), leaving delete permissions untouched.

## Verification

Sign in as Balaji: add a new Executive with a login, reset Hariharan's password, confirm login works with the new password, and confirm no delete option appears and Admin/Senior Manager accounts cannot be reset.
