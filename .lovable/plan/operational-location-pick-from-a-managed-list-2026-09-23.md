# Operational Location: pick from a managed list

Replace the free-text "Operational Location" box with a dropdown, and let admins manage the list in Settings.

## Starting list

Seeded for every company, editable afterwards:

- Showroom Display
- Showroom Outside
- Showroom Test Drive
- PDI Damage
- BigWing
- Demo Van

Plus a built-in "Default (same location)" choice that simply means no special spot — it is always there and cannot be deleted or renamed.

## Settings > Operational Locations

- New page listing the company's spots with Add, Edit (name, active on/off) and Delete.
- Deleting a spot that bikes still use is blocked with a clear message; switching it off instead keeps existing bikes as-is but hides it from new choices.
- Same permission style as the existing Locations settings page (view / manage), and it appears as a tile on the Settings page.

## Where the dropdown appears

- **Vehicle details page**: the Operational Location line shows the chosen spot or "Default"; the pencil edit opens the dropdown.
- **Change Location dialog** (same page): dropdown instead of the text box, pre-filled with the bike's current spot.
- **Bulk receive** (Current Stock / Stock Search toolbar): dropdown; "Default" leaves existing spots untouched, any other spot is applied to all bikes being received.

Values recorded earlier that are not in the list still display, and stay selectable for that bike until changed.

## Technical notes

- Migration: new `public.operational_locations` table (`workspace_id`, `name`, `sort_order`, `active`, timestamps + update trigger), unique on `(workspace_id, lower(name))`, GRANTs for `authenticated`/`service_role`, RLS mirroring the `locations` table policies (workspace members read; managers write), plus a seed insert of the six starter spots for each existing workspace.
- `vehicle_units.inventory_location` stays a nullable text column storing the chosen name (`null` = Default) — no data migration, no FK, so history and supplier imports keep working.
- New files: `src/routes/c.$slug/settings.operational-locations.tsx` (CRUD page, modelled on `settings.locations.tsx`) and a small `useOperationalLocations` hook/query helper.
- Edited: `src/routes/c.$slug/stocks.units.$unitId.tsx` (display + both dialogs), `src/components/stocks/CurrentStockView.tsx` (bulk receive), `src/routes/c.$slug/settings.index.tsx` (tile), nav/permission lists as used by the other settings pages.
- Dropdowns use the existing `SelectField`; a legacy value not in the list is appended as an option for that record only.
