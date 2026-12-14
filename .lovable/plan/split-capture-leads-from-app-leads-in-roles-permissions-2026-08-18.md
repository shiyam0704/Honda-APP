# Split Capture Leads from App Leads in Roles & Permissions

Today one set of switches ("View leads / Manage leads / Delete leads / Convert to booking") controls **both** Sales → Capture Leads (leads entered inside this app) and the separate Leads menu (the enquiry data uploaded from the external lead app). They can't be granted independently.

Insurance switches already exist under Sales (View / Manage / Delete insurance) and are saved for every company — this change keeps them and makes sure the defaults per role actually include them.

## What changes on the Roles & Permissions page

Two clearly separated groups:

**Leads (App data)** — the external lead-app menu
- View enquiries
- Leads dashboard
- Upload lead Excel

**Sales → Capture Leads** (inside the Sales group)
- View captured leads
- Manage captured leads (add / edit / change stage)
- Delete captured leads
- Convert lead to booking

**Sales → Insurance** (unchanged keys, confirmed present)
- View insurance, Manage insurance, Delete insurance

So a role can, for example, capture and convert leads in the app without ever seeing the uploaded enquiry data — or the reverse.

## Behaviour

- Sales → Capture Leads page, its Add/Edit/Delete buttons, the Kanban view and the "Book" button check the new capture-lead keys.
- Leads menu (Enquiries, Leads dashboard, Upload) keeps checking the app-data keys.
- The Sales tile grid and the sidebar/bottom-nav hide Capture Leads when the new view key is off, and hide the Leads menu when none of its own keys are granted.
- Direct URLs are blocked the same way.

## Defaults per role (seeded for existing companies)

| Role | Capture Leads | App Leads data | Insurance |
| --- | --- | --- | --- |
| Admin / Senior Manager | Full | Full | Full |
| General Manager | View, manage, convert | View, dashboard, upload | View, manage |
| Manager | View, manage, convert | View, dashboard, upload | View, manage |
| Executive | View, manage, convert | View only | View, manage |
| Officer | View, manage | — | View |
| Staff | View | — | View |

Existing customised grants for keys that stay unchanged are preserved.

## Technical notes

- `src/lib/roles.ts`: add `sales.leads.view|manage|delete|convert`; retire `leads.convert` from the app-data group; rename the `Leads` group label to "Leads (App data)"; update `DEFAULT_ROLE_PERMISSIONS` and `RETIRED_PERMISSIONS`.
- `src/lib/nav.ts`: `ROUTE_PERMISSIONS["/sales/leads"]` → `sales.leads.view`; extend `resolvePermission` so the Sales parent appears when any Sales child (incl. capture leads / insurance) is granted, and the Leads module entry only when an app-data key is granted.
- `src/routes/c.$slug/sales.leads.tsx`: swap `leads.manage` / `leads.delete` / `leads.convert` checks for the `sales.leads.*` equivalents; same in `LeadsKanban.tsx` and the lead→booking conversion action.
- `src/routes/c.$slug/sales.index.tsx`: Capture Leads tile `perm` → `sales.leads.view`.
- `src/lib/modules.ts`: leads module `viewPerm` stays `leads.view` (app data).
- Migration: insert the four new `role_permissions` rows per workspace/role with the defaults above; delete rows for retired keys; update `public.seed_role_permissions()` so new companies get the same catalog.

## Verification

- As Executive: Capture Leads works, Leads menu shows enquiries only (no upload).
- Turn off "View captured leads" for a role and confirm both the Sales tile and the direct URL are blocked while the Leads menu still opens.
