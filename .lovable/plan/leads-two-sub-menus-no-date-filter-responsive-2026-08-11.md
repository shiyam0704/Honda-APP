# Leads: two sub-menus, no date filter, responsive

## What changes

1. **Leads becomes a module with exactly two sub-menus**
   - **Dashboard** — the existing funnel, daily trend, executive scorecard, team comparison, source/model mix, closure reasons.
   - **Details** — the existing lead data page (table + kanban, add/edit wizard).
   - Opening **Leads** shows a small landing with these two tiles (same style as Sales), and the in-page cross-link button on the data page is dropped since navigation now lives in the menu.

2. **Date filter removed from both pages**
   - No preset chips, no from/to pickers, no `preset/from/to` in the URL.
   - Both pages load the full lead set for the workspace (paged fetch, so nothing is truncated).
   - Kept filters: Dealer, Branch, Executive (DSE), Sales Team, Stage, and search on the details page; Dealer and Branch on the dashboard.
   - Charts that were date-range based (daily trend) switch to the last 30 days of lead activity, computed from the data itself.

3. **Desktop + mobile fit**
   - Filter rows become a responsive grid: full-width stacked controls on mobile, inline row from `sm:` up, each select `min-w-0` so labels truncate instead of overflowing.
   - Dashboard KPI cards: 2 columns on mobile, 4 on desktop; charts stack full-width on mobile with reduced height.
   - Details table scrolls horizontally inside its container on mobile; kanban columns scroll horizontally with snap.
   - Page headers use the grid header pattern so the title truncates and action buttons never clip.

## Technical notes

- New route `src/routes/c.$slug/leads.details.tsx` holding the current `leads.index.tsx` content; `leads.index.tsx` becomes the two-tile landing.
- Old `/leads` deep links keep working (landing); `/sales/leads` redirect now points at `/leads/details`.
- `src/lib/nav.ts`: add `/leads/details` → `leads.view` to `ROUTE_PERMISSIONS`; `/leads/dashboard` stays on `leads.report`.
- Remove `DateRangeToolbar`, `resolveRange`, and range search params from both leads routes; queries drop the date bounds and keep `fetchAllRows`.
