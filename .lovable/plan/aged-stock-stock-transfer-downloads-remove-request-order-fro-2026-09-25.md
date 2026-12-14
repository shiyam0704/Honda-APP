# Aged Stock & Stock Transfer downloads; remove Request/Order from Purchases menu

## What you'll see

1. **Aged Stock Analysis — Excel download**
   - A **Download** button on the Aged Stock page (Stocks > Aged Stock).
   - Exports exactly what's on screen: respects the chosen age basis (Manufacturing / Dispatch / MRN), dealer & branch filters, and the selected age bucket.
   - Columns match the table: Model / Variant, Colour, Frame No., Dealer / Branch, Status, MRN Date, Mfg Age, Dispatch Age, Age (days), Bucket.
   - File named `aged-stock-<date>.xlsx` with a heading row, using the existing `writeWorkbook` helper.

2. **Stock Transfers — Excel download**
   - A **Download** button on the Stock Transfers page (Stocks > Transfers).
   - Exports the currently filtered transfer list: transfer number, date, from dealer/branch, to dealer/branch, status, unit counts, and notes.
   - File named `stock-transfers-<date>.xlsx`.

3. **Purchases menu — remove Purchase Requests & Purchase Orders**
   - The **Purchase Requests** and **Purchase Orders** tiles are removed from the Purchases menu.
   - Remaining tiles: Load Plans, Purchases (data), In Transit, Purchase Action Board.
   - The request/order pages and their data stay in the system (nothing deleted); they're just no longer linked from the menu. If you want them fully removed later, say so.

## Technical details

- `src/routes/c.$slug/stocks.aged.tsx`: add download button in PageHeader actions; build rows from the already-filtered `vehicleList`; new `downloadAgedStockXlsx` in `src/lib/stock-xlsx.ts`.
- `src/routes/c.$slug/stocks.transfers.tsx`: add download button; new `downloadTransfersXlsx` in `src/lib/stock-xlsx.ts`; uses existing location labels and status labels.
- `src/routes/c.$slug/purchases.index.tsx`: filter `request` and `order` out of the rendered tiles.
- `src/lib/nav.ts`: remove `/purchases/requests` and `/purchases/orders` permission mappings so the routes are no longer reachable by menu or direct URL guard.
- No database changes. Verify with typecheck + existing test suite.
