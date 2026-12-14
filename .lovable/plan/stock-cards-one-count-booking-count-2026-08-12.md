# Stock cards: one count + booking count

## What changes

Since sold units were removed from stock, "281 in stock" and "281 available" are the same number shown twice on every card.

- Drop the grey "in stock" figure. Cards show only the green **available** pill.
- Add an amber **bookings** pill (e.g. "35 bookings") counting units in that model / variant / colour that are booked.
- Keep the existing blue "in transit" pill.
- Applies to model, variant and colour tiles on both Stock Search and Current Stock (shared component).

## Technical notes

- `src/components/stocks/CurrentStockView.tsx`: change `CountsPill` props to `{ available, booked, transit }` and remove the `inStock` span; add a `booked` counter to `modelTiles` / `variantTiles` / `colourTiles` using `isBookedUnit(u)` from `src/lib/stock-fields.ts`; update the three call sites.
