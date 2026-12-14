# Employee Login Options

Role-based employee login already exists in the app, but it is easy to miss: the role dropdown sits at the bottom of the employee form with no clear label, the password box is plain text with no show/hide, and the import/export template has no Role or Password columns at all. This plan makes login setup an explicit part of adding, editing and importing employees.

## What you'll get

**1. A clear "Login Access" section in Add / Edit Employee**

- A visually separated block at the end of the form titled "Login Access", with a short line explaining that giving a role creates a company login for that employee's email.
- Role dropdown (Admin, Senior Manager, General Manager, Manager, Executive, Officer, Staff) plus a "No login" option to leave the employee without access.
- Password field with an eye icon to show/hide what you typed (same control used elsewhere in the app).
- A "Generate password" button that fills a strong random password you can copy and hand over.
- Live status line: "New login will be created", "Existing login — leave blank to keep current password", or "Enter an email first".

**2. Login state visible in the employee list**

- The Role column becomes a "Login" column showing the role badge plus an "Active login" / "No login" indicator, keeping the existing reset-password key button.

**3. Import template and import/export include login fields**

- Template and export gain two columns: `Role` and `Login Password`.
- The template's sample row shows valid role values so it is obvious what to type.
- On import, any row with a Role and an Email creates or updates that person's login; a password is required for new logins, optional (blank = unchanged) for existing ones.
- Import result reports login outcomes separately: logins created, logins updated, and rows skipped because the role or password was invalid.

## Permissions

Login controls (role, password, generate, reset, and the login columns on import/export) only appear for company admins / users with the manage-users permission — exactly as the reset-password button behaves today. Everyone else sees the employee fields without the login section.

## Technical notes

- `src/routes/c.$slug/employees/basic.tsx`: restructure `renderForm` into a bordered "Login Access" card, swap the plain password `TextField` for `PasswordInput`, add a password generator, gate the whole block on `canAssignRole`, and add the login-status cell. Existing `onAfterSave` logic calling `upsertWorkspaceMember` stays.
- `src/lib/employees-xlsx.ts`: add `Role` and `Login Password` to `EMPLOYEE_COLUMNS`, export current role per employee, and validate role values on import against `ROLES` from `src/lib/roles.ts`.
- Import login creation calls the existing `upsertWorkspaceMember` server function per row (sequentially, collecting per-row errors); no new server function or database change is needed.
- Passwords are never stored in the `employees` table — they only pass through to the auth service.
