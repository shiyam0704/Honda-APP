# Hide "My Dashboard" from Manager and above

Today "My Dashboard" is visible to every signed-in member, because the pseudo-permission
`dashboard.self` always resolves to true regardless of role. Managers, General Managers,
Senior Managers and Admins should no longer see it — they already have the full Dashboard.

## Who keeps it

- Keeps My Dashboard: Executive, Officer, Staff
- Loses My Dashboard: Manager, General Manager, Senior Manager, Admin (and platform admins acting in a company)

## What changes

1. `dashboard.self` becomes role-aware: it resolves to true only for the non-management roles above.
2. The sidebar and mobile bottom menu drop the "My Dashboard" item for management roles (they read the same nav list).
3. Direct navigation to `/c/<slug>/my-dashboard` is blocked for those roles by the existing route-permission check, which shows the standard "no access" state.
4. Post-login landing keeps working: the first-allowed-page helper skips the entry for management roles and lands them on Dashboard.

## Technical notes

- `src/lib/nav.ts`: `resolvePermission(key, has)` gains an optional `role` argument; the
  `dashboard.self` branch returns `false` when the role is one of
  `admin | senior_manager | general_manager | manager`. `firstAllowedPath` forwards the role.
- `src/routes/c.$slug.tsx`: pass `role` from `useWorkspace()` into the local `can()` helper and
  into `firstAllowedPath`, including the landing-redirect effect.
- No database or permission-table changes; `dashboard.self` stays a derived pseudo-permission.
- The `my-dashboard` route file itself is untouched.
