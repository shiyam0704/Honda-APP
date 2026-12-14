# Put the 82 uploaded vehicles into In Transit (with an Akshara transfer)

The uploaded file lists 82 frames, all with Physical Status **In Transit**, inventory location `DEFAULT LOCATION TN140002 BALHON LOC`. Checked against the app:

- 40 frames are already **In Transit** — no change needed.
- 41 frames are currently **Available** sitting in a Balu branch — they must go back to In Transit.
- 1 frame, `ME4JK362GTG208847`, does not exist in the app at all — it will be created as an In Transit unit.
- 2 of the 41 (`ME4JK431KSW024787`, `ME4JK423HTG034699`) currently sit under the **Akshara** dealer (Akshara Honda Mannargudi) — per the file they are being sent to Balu, so they move as a stock transfer.
- No live blockers: no invoices on any of the 82; the only allocation found (`ME4JK420HTW015464`) is already cancelled.

## What will change

**1. 39 Balu units → In Transit**
Branch cleared, status set to In Transit, received date / MRN date / inventory location cleared. Dealer, dispatch date, load reference and HMSI invoice details are kept, so they keep showing under their load reference in Purchases → In Transit.

**2. Missing unit created**
`ME4JK362GTG208847` inserted as a Balu In Transit unit using the file's model, variant, colour, engine number, dates and load reference, matched to the existing product catalogue.

**3. Akshara → Balu stock transfer**
One stock transfer record is created for the 2 Akshara units:
- From: Akshara Moto Dreams / Akshara Honda Mannargudi
- To: Balu Honda (default branch)
- Status: **In Transit** (dispatched, not yet received), with the 2 vehicles as its lines.

Both vehicles end up with no branch and status In Transit, exactly like the rest of the load, and can be received into a Balu branch later from the Stock Transfers page.

## After the change

- All 82 file frames read **In Transit** in Current Stock / Stock Search.
- Balu In Transit count goes from 40 to 82.
- Available stock drops by the 41 units that left the branches.
- Stock Transfers shows one open Akshara → Balu transfer with 2 vehicles.

## Technical notes

Data-only; no schema migration and no application code changes. Unit updates run scoped by workspace and frame number. The transfer is inserted into `stock_transfers` + `stock_transfer_items` with `status = 'in_transit'` and `vehicle_unit_id` set on each line, matching the existing dispatch flow, and the two units are set to In Transit with `location_id = null` in the same step.
