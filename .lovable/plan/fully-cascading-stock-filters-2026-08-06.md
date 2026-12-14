# Fully cascading stock filters

Make each filter narrow the ones after it, and only offer values that actually exist in the stock currently in scope (dealer/branch/search included).

## Behaviour

- Category → limits Models to that category, and (through models) Variants.
- Models → limit Variants.
- Category / Model / Variant → limit which Colour Groups appear (only groups that have stock matching the current selection).
- Colour Group (plus Category / Model / Variant) → limits Colours.
- Dealer, Branch and the search box also narrow all of the above, so empty options never show.
- Any selection that becomes invalid after a change upstream is cleared automatically (already partly done for Model/Variant/Colour; extend to Colour Group).
- Filters currently in use stay usable: an option already selected is never hidden from its own list.

## Technical notes

All in `src/components/stocks/CurrentStockView.tsx` (shared by Current Stock and Sales Stock Search):

- Add a `scopeUnits` memo — units filtered by dealer, branch and search text only — as the base for option lists.
- Derive option lists from `scopeUnits` intersected with catalog tables:
  - `modelOptions`: models present in scope, filtered by category.
  - `variantOptions`: variants present in scope whose model passes category + model filters.
  - `colourGroupOptions`: groups of colours present in scope after category/model/variant filters.
  - `colourOptions`: colours present in scope after category/model/variant + colour group filters.
- Add a prune effect for `colourGroup` (clear it from search params when it no longer appears in `colourGroupOptions`), matching the existing model/variant/colour prune effects.
- Grid drill-down params (`model`/`variant`/`colour` in the URL) keep their existing reset behaviour.
