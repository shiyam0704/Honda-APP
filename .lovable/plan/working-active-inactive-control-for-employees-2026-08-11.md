# Working Active / Inactive control for employees

Today the employee add/edit form has no way to set an employee Active or Inactive — the flag only exists in the database and is shown as a badge in the directory. New employees are always created Active, and an inactive employee can still sign in to the app.

## What will change

**1. Active toggle in the add and edit form**
- A clear "Employment status" switch at the top of the employee form: Active / Inactive.
- Defaults to Active for new employees; edit loads the current value.
- Saving writes the value to the employee record, so the directory badge, the "Active only / Inactive only" filter, and the bottom-of-list ordering all react immediately.

**2. Quick toggle from the directory list**
- Each row gets an Active/Inactive switch (visible only to users who can manage employees) so status can be flipped without opening the form.
- Optimistic update with a toast, reverting on failure.

**3. Inactive actually removes app access**
- When an employee is set Inactive and has a company login, their workspace membership is removed, so they can no longer sign in or see any company data. A confirmation appears before this happens.
- The Login Access section in the form is disabled while the employee is Inactive, with a short note explaining why.
- Setting them back to Active re-enables the section; a role (and password if the login no longer exists) can be assigned again to restore access.

## Technical notes

- `src/routes/c.$slug/employees.basic.tsx`: add `active` to `formInitial`/`transformPayload`, render a Switch field, add a row-level toggle column, and wire the confirmation dialog.
- New `revokeWorkspaceMember` server function in `src/lib/platform.functions.ts`: manager/admin-guarded, deletes the `workspace_members` row for the employee's email (the auth user itself is kept so history and re-activation stay intact). Refuses to revoke the last admin and the caller's own membership.
- No schema change needed — `employees.active` already exists.
