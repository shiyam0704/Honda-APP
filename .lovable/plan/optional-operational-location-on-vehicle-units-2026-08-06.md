# Optional "Operational Location" on vehicle units

Add a free-text, optional field on each vehicle unit for extra location detail (e.g. "Yard B", "Showroom floor", "Workshop"). It never replaces the branch/dealer location — it is only extra info, filled when needed.

## What changes

**Unit details page**
- New "Operational Location" line in the unit's location/details section, showing the value or a dash when empty.
- An inline edit (pencil) next to it opens a small dialog with one text box: type a value, save, or clear it to blank.

**Change Location dialog** (same page)
- Add an optional "Operational Location" text box below the branch selector, pre-filled with the current value, saved together with the location change.
- When a unit is switched to In Transit, the field is kept as-is (still editable).

**Bulk receive** (Current Stock / Stock Search toolbar)
- Add one optional "Operational Location" text box next to the destination branch. If filled, the same value is written to all units being received; left blank, existing values are untouched.

**Not included** (per your answers)
- No filter or column for it in stock views, no admin-managed list, no import mapping.

## Technical notes

- Reuses the existing `vehicle_units.inventory_location` text column (already in the schema, nullable, currently only written by supplier import) — no migration needed.
- Empty input saves `null` so the field stays clean.
- Files touched: `src/routes/c.$slug/stocks.units.$unitId.tsx` (display, edit dialog, location mutation) and `src/components/stocks/CurrentStockView.tsx` (bulk receive mutation + toolbar input).
