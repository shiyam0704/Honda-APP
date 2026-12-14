# One company logo everywhere

## What's wrong today

- The company logo bucket (`workspace-logos`) is **private**, but the upload code builds a *public* URL. So any logo an admin uploads produces a link that returns "not authorised" for everyone — the sidebar falls back to the generic sparkle icon and the app icon falls back to the default Smart Work Plus icon.
- Both companies currently have no logo saved at all (Balu Honda and Smart Marketing System are both empty), so nothing is showing anywhere right now.
- The logo appears only in the desktop sidebar and the company sign-in page. The mobile top bar, the browser tab icon (favicon) and the "More" drawer still show generic branding.
- When an admin replaces the logo, the old image URL can stay cached in employees' browsers and installed apps, so different people see different logos.

## What will be built

1. Logo storage that actually works
   - Make the company logo bucket publicly readable (uploads/replacements stay restricted to signed-in admins of that company).
   - Store the logo under a stable per-company path so old files don't pile up.

2. One logo, everywhere in the app
   - Desktop sidebar (full and collapsed), mobile top bar and "More" drawer, company sign-in page, and the browser tab icon (favicon) all use the company logo, with the generic mark only as fallback.
   - Installed app icon (home screen) and Apple touch icon keep using the company logo through the existing per-company install link.

3. Stable and instantly consistent for every employee
   - Every logo reference includes a version marker that changes when the admin uploads a new one, so all employees and installed apps pick up the new logo instead of a cached old one.
   - Sensible caching so the image loads fast but never sticks after a change.

4. Admin-controlled in Settings
   - Uploading/removing the logo stays on Settings → Company and is only offered to users with the Company settings permission; everyone else sees it read-only.
   - Show a small preview of how it looks as sidebar mark and as app icon, plus guidance (square image, transparent or white background) so it renders well at small sizes.

## Technical notes

- Migration: `update storage.buckets set public = true where id = 'workspace-logos'`; keep INSERT/UPDATE/DELETE policies scoped to workspace admins, add a public SELECT policy.
- `src/routes/c.$slug/settings.company.tsx`: upload to `<workspace_id>/logo.<ext>` with `upsert`, save `logo_url` plus a cache-busting `?v=<timestamp>`; gate the upload/remove controls behind `settings.company`.
- `src/routes/c.$slug.tsx`: extract a small `CompanyMark` component used by sidebar, mini sidebar, mobile header and the More drawer; add `{ rel: "icon", href: /api/public/app-icon?slug=… }` to the route `head()` so the tab icon is per-company.
- `src/routes/api/public/app-icon.ts`: keep the 302 to `logo_url` (works once the bucket is public), pass through the version query so the CDN/browser cache invalidates on change; shorter `max-age` with `must-revalidate`.
- No change needed to `manifest.webmanifest` beyond forwarding the version marker.
