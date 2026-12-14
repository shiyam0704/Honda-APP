# Stock Search: drop List view, add a live total bar

## What changes

1. **Remove the List view entirely** from Stock Search / Current Stock. The Grid/List toggle disappears and the page always shows the drill-down grid (Model → Variant → Colour → Units). The list-only controls ("All products" select, "Hide zero" checkbox, "Total qty" text) go away with it.

2. **Add a summary bar at the top** (above the tiles, below the filters) that always shows the total stock for whatever is currently filtered/selected:
   - Nothing selected: total stock across all dealers/branches.
   - Filters applied (dealer, branch, category, model, variant, colour group, colour, search): totals recomputed for that subset, e.g. selecting Activa shows the Activa total.
   - Drilling into a model / variant / colour narrows the total the same way, and the bar labels what it is counting (e.g. "Activa 125 · Disc · Pearl Siren Blue").
   - Breakdown shown alongside the total, using the same wording as the tile pills: Available, In Transit, Booked, Allocated.

## Technical notes

- File: `src/components/stocks/CurrentStockView.tsx`.
  - Delete the `view` toggle UI, the `list`-branch JSX, `listRows` / `listTotal` / `listSorter`, and the `product` / `hideZero` state used only by the list.
  - Keep the `view` key in the route search schema tolerated but unused (or strip it and default the drill-down) so existing bookmarked URLs with `?view=list` still open normally.
  - Compute the totals from the same already-filtered unit set that feeds the tiles, so the bar can never disagree with the tiles below it.
- Routes that render this component (`stocks.current.tsx` and the Sales stock-search route) need no change beyond dropping any list-specific props if present.
