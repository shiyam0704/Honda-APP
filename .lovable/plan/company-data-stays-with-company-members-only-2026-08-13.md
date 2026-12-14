# Company data stays with company members only

## What I checked

Signed in as karthivv26@gmail.com in the preview:

- It has the platform-admin role and **no Balu Honda membership record**.
- Despite that, `/c/honda/dashboard`, `/c/honda/employees/basic` and `/c/honda/stocks/current` all opened with the sidebar showing "Balu Honda" and role **ADMIN**.
- The reason: the workspace hook and the access check both fall back to "admin" for any platform admin, even without a membership row (the code marks this fallback as temporary).

## What will change

Every company area becomes strictly members-only:

1. A signed-in user can open `/c/<company>/…` only when there is a membership record for that user in that company. No exceptions for the super-admin account.
2. Without a membership, the page shows "No access to this company" with a sign-out option, instead of loading the company.
3. The role shown and the permissions applied always come from the user's own membership row, never from an assumed admin role.
4. The super-admin account keeps its platform-level pages (company list, company setup) — that is account administration, not company data. It can still create a company and add itself as a member if it genuinely needs to work inside one.
5. The company sign-in page keeps rejecting accounts that are not members, and the admin sign-in page keeps sending platform admins to the platform page.

Result: karthivv26@gmail.com will no longer be able to open Balu Honda (or Smart Marketing System) unless explicitly added as a member of that company.

## Technical notes

- `src/hooks/use-workspace.ts`: drop the `isPlatformAdmin ? "admin"` fallback for `workspaceRole`; when no `workspace_members` row exists, return `membershipDenied` so the shell renders the no-access state. `hasPermission` no longer returns true just because the user is a platform admin.
- `src/lib/access.functions.ts`: `hasAccess` becomes membership-only (`!!mine`), and `role` comes from the membership row only. `isPlatformAdmin` stays in the payload for the platform pages.
- `src/routes/c.$slug.tsx`: show the existing "No access to this company" state whenever membership is missing, including for platform admins.
- Platform routes under `src/routes/_authenticated/platform.tsx` keep working off `user_roles`, unchanged.
- No database change is required; nothing is granted or revoked in the data itself.
