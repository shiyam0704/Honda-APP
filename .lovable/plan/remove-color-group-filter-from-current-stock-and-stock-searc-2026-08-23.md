# Remove Color Group filter from Current Stock and Stock Search

## What changes

Remove the "Colour Group" filter from the shared stock view, keeping only the "Colour" filter. This affects both **Current Stock** (`/c/:slug/stocks/current`) and **Stock Search** (`/c/:slug/sales/search`).

## Scope

1. `src/routes/c.$slug/stocks.current.tsx`
   - Drop `colourGroup` from the `searchSchema`.

2. `src/routes/c.$slug/sales.search.tsx`
   - Drop `colourGroup` from the `searchSchema`.

3. `src/components/stocks/CurrentStockView.tsx`
   - Remove `colourGroup` / `colourGroupId` from `CurrentStockSearch` and `CurrentStockPatch` types.
   - Remove `colourGroupId` destructuring and `colourGroups` from `useVehicleCatalog`.
   - Remove the colour-group branch in the main `filteredUnits` memo.
   - Remove `colourGroupOptions` memo entirely.
   - Update `colourOptions` to no longer narrow by colour group; derive only from scoped units + category/model/variant filters.
   - Remove the colour-group prune effect and the effect that clears colours when the group changes.
   - Remove `colourGroup` from `hasFilters` and `clearFilters`.
   - Remove the Colour Group `<select>` from the filter toolbar.
   - Keep the Colour multi-select and all other filters unchanged.

## Out of scope

- Products page, Retail Units page, Booking/Lead forms, and Colour settings still use Colour Group; leave them untouched.

## Verification

- Run `bun run build` (or the project's typecheck/build command) to confirm no TypeScript errors after the schema and prop changes.
