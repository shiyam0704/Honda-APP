# Outside-dealer transfers: remove from Stock Search, new "Transferred Out" page

## What changes

1. **Stock Search / Current Stock unit cards**: vehicles sent to an outside dealer no longer appear anywhere (unit cards, frame/engine search, lists).
2. **New page: Stocks > Transferred to Other Dealers**
   - New tile on the Stocks menu.
   - Lists every vehicle sent to an outside dealer: frame, engine, model, variant, colour, outside dealer name, from dealer/branch code, transfer number, dispatch date.
   - Filters: outside dealer, dealer, date range, search by frame/engine.
   - Count summary by outside dealer, and Excel download.
   - Clicking a row opens the transfer details.
3. Cancelling an outside transfer still brings the vehicle back into stock (unchanged).

## Technical notes

- `src/components/stocks/CurrentStockView.tsx`: the two unit filters (lines ~470, ~787) also exclude `isOutOfStock(u.vehicle_status)`.
- New route `src/routes/c.$slug/stocks.transferred-out.tsx` (guarded by `stocks.transfers.view`): queries `stock_transfers` with `to_external_dealer_id` not null and status `sent_out`, joined to items, vehicle units, external dealers; shows dealer/location codes only.
- Add tile in `stocks.index.tsx`; Excel via existing xlsx helper pattern.
- No database change.
