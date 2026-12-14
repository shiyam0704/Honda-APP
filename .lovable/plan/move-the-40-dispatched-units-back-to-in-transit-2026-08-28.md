# Move the 40 dispatched units back to In Transit

The uploaded file lists 40 frames from Balu Honda, load reference 2608-4T3-02329 (26 units) and 2608-3F-03303 (14 units), dispatched 26/08/2026 and marked "In Transit" at the supplier end.

Checked in the database: all 40 exist, all sit at the **Balu Honda Thanjavur** branch as **Available**, and none of them is allocated, invoiced or part of a stock transfer — so they are safe to push back to In Transit.

## What will change

For those 40 units only:

- Branch is cleared, so they leave Balu Honda Thanjavur's current stock.
- Vehicle status and physical status become **In Transit**.
- Received date and MRN date are cleared (they have not physically arrived).
- Dealer stays Balu Honda, so they appear on the **Purchases > In Transit** page under their load reference, ready to be received into a branch when they arrive.

One unit currently has the status stored in lower case ("available"); it is corrected as part of the same update.

No code, screen or permission changes — this is a data correction only.

## Technical note

A single scoped update on `vehicle_units` matching the 40 frame numbers within the Balu Honda workspace: `location_id = NULL`, `vehicle_status = 'In Transit'`, `physical_status = 'In Transit'`, `received_date = NULL`, `mrn_date = NULL`, `inventory_location = NULL`. Existing dispatch date, load reference and invoice fields are left untouched.
