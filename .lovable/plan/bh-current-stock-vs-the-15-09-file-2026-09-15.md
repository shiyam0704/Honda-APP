# BH current stock vs the 15-09 file

## What I checked

The file holds 546 bikes, all "Available", all for Balu Honda. The app holds 549
bikes for BH that still count as stock (511 Available, 28 Allocated, plus 10 more
saved with lower-case "available"/"allocated" spelling).

### 1. The 3 differences are invoiced bikes still sitting in stock

| Frame | Invoice | Invoice date | App status |
|---|---|---|---|
| ME4JC85MHTG183967 | TN14000226V02430 | 14-09-2026 | Available |
| ME4KC407HTA250169 | TN14BB0226V00374 | 08-09-2026 | Available |
| ME4JK430ATG179156 | TN14000226V02333 | 05-09-2026 | Allocated |

Cause confirmed: when an invoice is **created fresh on the Invoices page** (not
converted from a booking or allocation), the step that takes the bike out of
stock is handed an empty vehicle, so the bike is never marked Sold. The newest of
the three was never touched at all after invoicing; the other two got a sold date
but kept their old status.

### 2. Colours do not fully agree

Frame counts match overall, but colour totals differ on both sides — so some
bikes that exist in both are stored under the wrong colour:

- Decent Blue Metallic: file 35, app 31
- P S Blue: file 1, app 0
- Pearl Siren Blue-A: file 118, app 121
- Pearl Precious White: file 51, app 53
- Pearl Deep Ground Grey: file 11, app 13
- Grey: file 13, app 14

Everything else matches exactly. Manufacturing/dispatch dates and branches are
not compared by the reconciliation screen at all today.

## What to change

1. **Take the bike out of stock when a new invoice is saved.** Creating an
   invoice on the Invoices page will mark its bike Sold with the invoice date,
   the same way the booking and allocation routes already do.
2. **Repair the 3 bikes** above so BH stock immediately reads 546.
3. **Reconciliation stops reporting invoiced bikes as differences.** A bike with
   a live invoice is treated as out of stock, so it never appears in the
   "in app, not in file" list again.
4. **Add colour, manufacturing date and dispatch date to the stock
   reconciliation report**, as their own groups with tick-and-apply, so the six
   colour differences above can be corrected from the same upload instead of the
   separate audit screen.
5. **Tidy the status spelling** so no bikes remain saved as lower-case
   "available"/"allocated".

## Technical notes

- `src/routes/c.$slug/sales.invoices.tsx`: `onAfterSave` passes
  `editing?.vehicle_unit_id`, which is null on create — pass the saved row's
  `vehicle_unit_id` (and invoice id) so `closeUpstreamForInvoice` runs on insert.
- `src/lib/stock-recon.ts`: skip "extra" rows whose unit id is in the invoiced
  set; add `colour`, `mfg` and `dispatch` diff kinds with patches
  (`colour_id`/`colour_name`, `manufacturing_date`, `dispatch_date`) reusing
  `buildColourLookup` from `src/lib/product-match.ts`; extend
  `src/lib/stock-recon.test.ts`.
- `src/routes/c.$slug/uploads_.stock.tsx`: select colour/date columns on the unit
  query, pass the colour lookup, render the new groups.
- Data migration: set the 3 units to Sold with their invoice dates, and
  normalise `vehicle_status`/`physical_status` casing. No schema change.
