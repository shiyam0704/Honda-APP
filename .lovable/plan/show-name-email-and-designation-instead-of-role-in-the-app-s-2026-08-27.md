# Show name, email and designation instead of role in the app shell

The signed-in user's role (admin, manager, staff…) is currently printed under their email in the desktop sidebar footer and in the mobile profile sheet. Roles still control access, they just stop being displayed.

## Changes

- **Desktop sidebar footer** — replace the role line with the user's details:
  - line 1: employee name (falls back to the email when no employee record matches)
  - line 2: email
  - line 3: designation (hidden when the employee has none)
- **Mobile profile sheet** — title becomes the employee name (fallback: email); the description becomes `email · designation`, or just the email when there is no designation, instead of `company · role`.
- No other screen changes: the employee directory Login column, role dropdowns and Roles & Permissions stay as they are.

## Technical notes

- `src/hooks/use-current-employee.ts`: add `designation` to the selected columns and to the `CurrentEmployee` type.
- `src/routes/c.$slug.tsx`: call `useCurrentEmployee(currentWorkspace?.id)` in the layout, drop the `role`-rendering markup in the sidebar footer (around line 247) and in the `SheetHeader` (around line 307-310), rendering name / email / designation instead. `role` stays imported from `useWorkspace()` for the existing nav-permission logic.

## Verification

- Sign in and check the sidebar footer shows name, email and designation with no role text.
- On mobile, open the profile sheet and confirm the same, and that sign-out still works.
