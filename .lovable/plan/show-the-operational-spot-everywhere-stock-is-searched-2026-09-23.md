# Show the operational spot everywhere stock is searched

Bikes now carry an operational spot (Showroom Display, BigWing, PDI Damage, …, or Default). Today it is only visible on the bike's own page. This makes it visible and filterable wherever stock is searched or picked.

## Stock Search / Current Stock

- **New filter** in the toolbar, next to Model / Variant / Colour: "Spot", a multi-select listing the spots that actually exist in the stock currently in scope, plus a "Default" choice for bikes with no spot set. It cascades like the other filters and is cleared by the existing Clear button.
- **Unit card**: a new "Spot" block right next to Location, showing the spot name or "Default". Same styling as the Location block (four blocks on a row become two rows of two on narrow screens).
- **List view**: a "Spot" column after Location, and the Excel download gets the same column.

## Allocation

In the Allocate Unit dialog:

- Each bike row in the pick list shows its branch and, beneath it, its spot (or "Default").
- The selected-bike summary gets an "Operational Location" line under the existing "Location" line.
- Typing a spot name in the search box also matches bikes.

Nothing about how allocation works changes — this is display and filtering only.

## Technical notes

- `src/components/stocks/CurrentStockView.tsx`: add `inventory_location` to the vehicle_units select; add `spotFilter` state (`Set<string>`, empty string = Default) applied in the filtered-units memo; derive `spotOptions` from `scopeUnits` the same way `colourOptions` is derived; render a `MultiSelect`; include it in `hasFilters` / `clearFilters`; add `Spot` to the export row builder (near the existing `Location:` key at ~line 640), the list-view header/cell, and a new block in the card grid at ~line 1374 (change `grid-cols-2` to `grid-cols-2 sm:grid-cols-4` or add a second row).
- `src/components/sales/AllocateUnitDialog.tsx`: add `inventory_location` to the unit select string (~line 258), include it in the search haystack (~line 449), render under `formatDealerBranch` in the row (~line 883) and as an extra line in the selected-unit detail grid (~line 938).
- No migration, no query or permission changes.
