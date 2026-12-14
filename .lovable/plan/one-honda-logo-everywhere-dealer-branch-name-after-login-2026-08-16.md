# One Honda logo everywhere, dealer/branch name after login

## What changes

1. Honda logo everywhere
   - The uploaded Honda wing logo becomes the single brand mark for every company: sidebar (full and collapsed), mobile top bar, "More" drawer, company sign-in page, installed app icon (home screen / Apple touch icon) and the browser tab icon.
   - Per-company uploaded logos are no longer used for these places, so all companies look identical.

2. Sign-in page wording
   - The company sign-in page shows the Honda logo and the word **Honda** as the heading instead of the company name. The `/c/<slug>` line under it stays so people know which company URL they are on.

3. After login: dealer and branch, not company
   - Once signed in, the sidebar header and mobile top bar show the signed-in employee's **dealer name** and **branch (location) name** instead of the company name.
   - If the signed-in user has no employee record, or no dealer/branch assigned, it falls back to the company name so the header is never blank.

## Technical notes

- Add the Honda mark as a static file (`public/honda-logo.png`) plus `public/favicon.png`, `public/app-icon-default-192.png` / `-512.png` regenerated from it; point `head().links` in `src/routes/__root.tsx` at the new favicon and remove `public/favicon.ico`.
- `src/lib/logo.ts`: `workspaceLogoSrc()` returns the shared Honda asset path for all workspaces (keep the per-company lookup code path unused/dormant so it can be restored later).
- `src/routes/api/public/app-icon.ts`: always redirect to the shared Honda icon; `manifest.webmanifest` keeps per-company name/scope but uses the shared icons.
- `src/routes/c_.$slug.auth.tsx`: heading text becomes "Honda"; logo block uses the shared mark.
- `src/routes/c.$slug.tsx`: use `useCurrentEmployee` plus dealer/location lookups to render `Dealer name` with `Branch name` as the subtitle in `SidebarBody` and the mobile header, replacing `currentWorkspace.name` / "Smart Work Plus".
- Settings → Company logo upload stays in place but no longer affects display; it will be noted as inactive in the UI hint.
