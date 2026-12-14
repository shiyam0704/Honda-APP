# Clear-filters button in Current Stock & Stock Search

Add a single "Clear" button to the filter toolbar in `src/components/stocks/CurrentStockView.tsx` (shared by Current Stock and Stock Search) that resets every filter at once.

## Behaviour

- The button appears only when at least one filter is active, so the toolbar stays clean by default.
- Clicking it resets **all** filters:
  - URL search params (via `onPatchSearch`): `q`, `category`, `colourGroup`, and the grid drill-down `model`/`variant`/`colour`. The `view` toggle (grid/list) is kept.
  - Local state: `dealer`, `branch`, `product` (list view), `hideZero` back to its default, and the three multi-selects `modelFilter`, `variantFilter`, `colourFilter` (each emptied to a fresh `Set`).
- Dealer/branch scoping is respected: for a scoped employee (branch-level), clearing the dealer/branch selectors returns them to their locked scope, not to "all dealers" — because `effDealer`/`effBranch` fall back to the user's scope when the local override is empty.
- Place the button at the trailing edge of the filter row (`ml-auto`) with an `X` / "Clear" label and `variant="ghost"` so it reads as a reset, not a primary action. In list view it sits alongside the existing "Total qty" readout.

## Active-filter detection

A `hasFilters` boolean drives visibility:

```
hasFilters = !!q || !!categoryId || !!colourGroupId || !!modelId || !!variantId || !!colourId
  || !!dealer || !!branch || !!product || !hideZero
  || modelFilter.size || variantFilter.size || colourFilter.size
```

(`hideZero` is `true` by default, so a `false` value counts as an active filter.)

## Technical notes

- No new files, no schema or query changes — purely a toolbar addition inside `CurrentStockView.tsx`.
- The clear handler is a single function `clearFilters()` called from the button; reuse the existing `setModelFilter`/`setVariantFilter`/`setColourFilter` setters and `onPatchSearch`.
