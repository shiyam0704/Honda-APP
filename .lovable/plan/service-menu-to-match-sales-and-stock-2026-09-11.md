# Service menu to match Sales and Stock

Service currently shows a row of tabs across the top. Sales and Stock instead open on a page of clickable tiles. Service will be changed to work the same way.

## What changes

- Remove the tab strip from the Service section wrapper, so Service pages look like Sales pages.
- Rebuild the Service landing page as a grid of tile cards, using the same card style, icons and layout as Sales:
  - Customers & vehicles — sold vehicles and owner details
  - Due list — vehicles due for their next service
  - Appointments — day plan and bookings
  - Follow-up calls — three-day reminder calls
  - Complaints — complaint register
  - Feedback calls — post-service rating calls
- Each tile is hidden when the person doesn't have permission for it, exactly like Sales.
- The current overview figures (today's load, pending calls, open complaints) are dropped from the landing page per your choice.

## Technical notes

- `src/routes/c.$slug/service.tsx`: drop the `TABS` list and nav markup; keep `AccessGuard require="service.view"` around `<Outlet />` and keep the head metadata, mirroring `sales.tsx`.
- `src/routes/c.$slug/service.index.tsx`: replace the KPI overview with a `TILES` array and card grid copied from the `sales.index.tsx` pattern (`PageHeader` + `grid md:grid-cols-2 lg:grid-cols-3`), filtered by `hasPermission`.
- Permissions stay as defined in `src/lib/nav.ts`; no database or permission changes.
- Verify with a typecheck and by loading the Service pages.
