# Stock Search actions + sold units moved to Sales

## 1. Stock Search buttons

- Shrink the "Capture Lead" button on variant and colour tiles to a compact icon-first chip so it no longer dominates the tile.
- Add a matching compact "Booking" button next to it at the same levels (variant and colour tiles, and on a selected unit).
- Booking opens the shared booking form already used on the Bookings page and the unit page, pre-filled with the model / variant / colour of the tile (and the unit + frame number when opened from a unit). Everything stays editable.
- Saving refreshes the bookings list, the unit views and the stock counts so the unit immediately shows as booked.

## 2. Stock counts exclude sold units

Today a model tile counts every unit record, so ACTIVA OBD2B reads 351 in stock even though 70 of those are already invoiced or retailed; only the green "281 available" figure was correct.

- Invoiced / retailed / delivered units are excluded from Stock Search and Current Stock at every level: model, variant, colour tiles, the unit list and the page totals.
- After the change Activa OBD2B reads 281 in stock, matching the available count.
- The in-transit and booked pills stay as they are.

## 3. New Sales submenu for sold stock

- New page under Sales: **Retail Units** — units that are invoiced or retailed, i.e. the ones removed from stock above.
- Same look and filters as the stock views: dealer, branch, category, model, variant, colour group, colour, plus search on frame / engine / customer.
- Columns: frame no, engine no, model / variant / colour, customer, executive, invoice number and date, retail status, branch. Row click opens the existing unit detail page.
- Counts at the top: total retailed, invoiced, and this-month retail.
- Added to the Sales menu after Registrations, with its own permission so roles can be granted access from Roles & Permissions.

## Technical notes

- `src/lib/stock-fields.ts`: add `isSold(status)` covering Sold / Retailed / Invoiced / Delivered (case-insensitive); reuse it everywhere.
- `src/components/stocks/CurrentStockView.tsx`: filter sold units out of `filteredUnits` before `modelTiles` / `variantTiles` / `colourTiles`; restyle the Capture Lead chip; add a Booking chip wired to `BookingFormFields` (`src/components/sales/BookingForm.tsx`) and invalidate `BOOKING_QUERY_KEYS` on save.
- New route `src/routes/c.$slug/sales.retail.tsx` reusing `fetchAllRows` against `vehicle_units` with the sold filter; register `/sales/retail` in `ROUTE_PERMISSIONS` (`src/lib/nav.ts`), the Sales submenu list, and a `sales.retail.view` key in `src/lib/roles.ts` with defaults backfilled for existing workspaces.
