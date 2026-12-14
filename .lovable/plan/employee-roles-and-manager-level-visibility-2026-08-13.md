# Employee roles and manager-level visibility

## 1. Role selection on the employee form

- Remove **Admin** from the Role dropdown on Employees → Basic Details. Admin stays a valid role in the system (existing admins are unaffected and still show their badge in the Login column), but it can no longer be handed out from the employee page.
- Keep exactly one Role field per employee — the single dropdown inside "Login Access". No second role picker anywhere on the form, and the employee import ignores/rejects an "Admin" value in the role column instead of creating an admin login.

## 2. Manager-level restriction on the employee directory

Who sees what on Employees → Basic Details:

| Role | Sees |
| --- | --- |
| Admin / Senior Manager | All employees in the company |
| General Manager / Manager | Only employees of their own dealer (all its branches) |
| Everyone else | As today (their own branch) |

Changes:
- The dealer filter is locked to the user's own dealer for GM/Manager (no "All dealers" option); the branch filter only lists that dealer's branches.
- The list, the "Showing X of Y" counter, and the row actions all count only employees the user is allowed to see.
- **Download/Export** exports only the visible, scoped rows (currently it exports every employee in the company regardless of filters or scope). Same for the record count shown before export.
- Import stays limited to managers with the manage permission and will not create employees outside the user's own dealer.

## Technical notes

- `src/lib/roles.ts`: add an `ASSIGNABLE_ROLES` list (ROLES minus `admin`) and use it for the employee form's `roleOptions`; `ROLES` stays intact for the Roles & Permissions matrix and label lookups.
- `src/routes/c.$slug/employees.basic.tsx`:
  - `roleOptions` from `ASSIGNABLE_ROLES`.
  - Apply `scopedFilter` / `effectiveScope` to the dealer & branch selects (disable + preselect when the scope level is `dealer`), and hide dealers outside scope in the dropdown.
  - Apply the same scope filter to `employeesQuery` results used by export/import so `exportEmployees` receives only scoped + filtered rows (reuse `transformRows`).
- `src/lib/employees-xlsx.ts`: drop `admin` from accepted role values on import.

## Verification

- Sign in as a General Manager: dealer filter fixed to their dealer, directory and export contain only that dealer's employees.
- Open an employee form as Admin: Role dropdown lists Senior Manager → Staff, no Admin.
