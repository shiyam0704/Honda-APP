# Stock views: toolbar placement + list view at every level

Applies to both Current Stock and Stock Search (both render the same shared stock view component).

## What changes

1. **Toolbar moves to the right**
   - In the summary bar, the totals label/number stays on the left, followed by the Available / In Transit / Booked / Allocated chips.
   - Download button moves to the far right corner of that bar.
   - The Cards / List toggle moves next to Download, on its right.

2. **List view at every drill level**
   - Today the Cards/List toggle only exists on the last level (unit cards). It becomes a view mode for the whole screen and applies to:
     - Model level: table with Model, Available, In Transit, Booked, Allocated, Total. Row click drills into the model.
     - Variant level: table with Variant + the same count columns, plus Lead / Booking actions in the last column. Row click drills in.
     - Colour level: table with Colour (swatch + name) + count columns, plus Lead / Booking actions. Row click drills in.
     - Unit level: existing unit table, unchanged.
   - The chosen mode persists as you drill in and out.

3. **Download follows the current level**
   - At the unit level it exports the drilled-in units (unchanged).
   - At model/variant/colour levels it exports all units matching the current filters (current behaviour), so the button is always meaningful.

The in-transit "Receive units" strip and the unit Sort control stay where they are, at the unit level.

## Technical notes

- File: `src/components/stocks/CurrentStockView.tsx`.
- Rename the existing `unitView` state to a shared `viewMode` state used by all four levels; keep the same "cards" | "list" values.
- Extract the toggle into a small inline control rendered in the summary bar row (`ml-auto` group holding Download + toggle).
- Add three small list renderers reusing the existing `modelTiles`, `variantTiles`, `colourTiles` arrays and `CountsPill` values as plain table cells; no data/query changes.
