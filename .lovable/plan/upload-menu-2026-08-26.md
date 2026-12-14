# Upload menu

Add a dedicated **Upload** item in the main menu, placed right after Dashboard, visible only to Manager and above. It opens a simple hub page with two shortcuts:

- **Lead Upload** — daily enquiry export / follow-up summary (existing lead upload page)
- **In-Transit Upload** — supplier dispatch file (existing in-transit page)

## Behaviour

- Menu item appears for roles Admin, Senior Manager, General Manager, Manager only. Executives and below never see it, even if they hold the underlying import permissions.
- Each shortcut card is shown only if the user also has the matching permission (lead import / transit upload). If a manager has neither, the menu item is hidden.
- Opening the hub directly by URL is blocked for anyone below Manager.
- The existing pages stay exactly where they are; nothing is moved or removed, this is only a faster entry point.

## Technical notes

- New route `src/routes/c.$slug/uploads.tsx` — hub page with two cards (styled like the Settings index cards) linking to `/c/$slug/leads/upload` and `/c/$slug/purchases/in-transit`.
- `src/lib/nav.ts`:
  - Insert nav entry `{ key: "uploads", label: "Upload", icon: UploadCloud, path: "/uploads", perm: "uploads.view" }` immediately after the Dashboard entries.
  - Add `"/uploads": "uploads.view"` to `ROUTE_PERMISSIONS` so the shell's page guard applies.
  - Add `uploads.view` to `resolvePermission` as a derived pseudo-permission: management role (admin / senior_manager / general_manager / manager) AND (`leads.import` OR `purchases.transit.upload` OR `purchases.data.manage`).
- No database or permission-table changes; `uploads.view` is derived, so nothing to seed per role.
