# Make reconciliation differences fixable

## Why nothing can be ticked today

On the Stock Reconciliation screen the two rows you saw are of type "Missing in app". That group is built as review-only on purpose — the note even says "Add through the In-Transit / stock upload first" — so the tick box and the Apply button stay disabled. The same is true on Retail Reconciliation for "In file, not invoiced in app" and for "Live in app, not in file".

So the screen can currently correct only what already exists (branch, status, load reference, invoice date, invoice number, write-offs), never add or remove.

## What to change

### Stock reconciliation
- Make "Missing in app" rows selectable and applyable. Applying creates the bike in the app for the chosen dealer, exactly the way the stock/in-transit upload does: match or create the model/variant/colour, then create the unit with frame number, load reference, dispatch/MRN/manufacturing dates, and either On floor at the matched branch or In Transit as the file says.
- If a row's branch text does not match any location, keep it review-only and show why, so nothing lands in the wrong branch.
- Group summary changes to "2 can be added" so it is clear what Apply will do.
- No more write-offs: the "Extra in app" group becomes review-only and is renamed "In app, not in file". Nothing is marked Written Off from this screen any more, and the existing write-off action is removed.

### Retail reconciliation
- Make "In file, not invoiced in app" rows applyable. Applying creates the invoice with the file's number, date and customer name, links it to the unit with the same frame number, marks that unit sold on the invoice date, and closes any open booking/allocation for it.
- If the frame is not in the app, the row stays review-only and points to fixing stock first.
- Make "Live in app, not in file" rows applyable as a cancel action (invoice cancelled through the existing cancel path, which also releases the unit and rolls the stage back). This stays behind the same manager permission as the cancel buttons elsewhere.

### Both screens
- Show a short confirmation before applying anything that creates or cancels records, listing how many will be added, changed, or cancelled.
- Keep the downloadable report unchanged.

## Technical notes

- `src/lib/stock-recon.ts`: give "missing" rows an `applyable` flag plus a `create` payload (SupplierRow) instead of `patch`; keep unmatched-branch rows non-applyable.
- `src/routes/c.$slug/uploads_.stock.tsx`: in the apply mutation, route rows with a `create` payload through the existing `import_supplier_vehicle_units` RPC (same path as the transit upload, so product/colour creation and load-ref fill-only rules are reused), and rows with `patch` through the current update.
- `src/lib/stock-recon.ts`: drop the `Written Off` patch on "extra" rows (review-only, renamed group label).
- `src/lib/retail-recon.ts`: mark "missing" applyable when a unit with that frame exists (pass a frame→unit map into `reconcileRetail`), and mark "extra" applyable as a cancel.
- `src/routes/c.$slug/uploads_.retail.tsx`: create invoices via the same insert used by the invoice page (workspace, dealer, unit, customer, number, invoice_date) and reuse `closeUpstreamForInvoice`; cancel via `src/lib/stage-cancel.ts`.
- No schema changes. Existing audit triggers on `vehicle_units` and `sales_invoices` record who applied what.
