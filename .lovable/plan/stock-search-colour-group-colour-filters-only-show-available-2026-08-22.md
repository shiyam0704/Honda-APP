# Stock Search: colour group / colour filters only show available stock

In Stock Search, when Model and Variant filters are applied, the Colour Group and Colour dropdowns currently list every catalog option that matches any unit in scope — including sold, allocated or in-transit units. They should only list options that still have **available** stock.

## Behaviour

- **Colour Group** options are derived only from units whose `vehicle_status` is available (`isAvailable(u.vehicle_status)`), after applying dealer, branch, search, category, model and variant filters.
- **Colour** options are derived the same way, and also respect the selected colour group.
- A currently selected option stays visible in its own dropdown even if stock drops to zero, so the user can still clear it.
- If the selected colour group or colour no longer has available stock after a filter change, the existing prune effects clear it from the search params.
- Model and Variant filter options are left unchanged.

## Implementation

In `src/components/stocks/CurrentStockView.tsx`:

1. Add a small helper `isUnitAvailable(u)` reusing the existing `isAvailable(u.vehicle_status)` utility.
2. Update `colourGroupOptions` so the `present` set is built by iterating `scopeUnits.filter(isUnitAvailable)` instead of all `scopeUnits`.
3. Update `colourOptions` the same way.
4. Keep the `|| g.id === colourGroupId` / `|| colourFilter.has(c.id)` guards so selected values remain selectable.

No schema, route or query changes are needed — this is a local filter-derivation change only.
