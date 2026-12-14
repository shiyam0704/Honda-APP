# Load the 06-08-2026 opening stock into Balu Honda

The file has 570 rows; 9 are blank filler rows and are skipped, leaving **561 real vehicles** (481 Received-OK, 80 In Transit). Balu Honda currently has 0 vehicle units and none of the 67 product codes in the file exist in its catalog yet, so the catalog is built first, then the vehicles, then the purchases.

## Step 1 — Build the catalog

From the file's own columns, create for Balu Honda:

- **Categories** from `Model Category` (SC, MC, …)
- **Models** from `Model Name` under their category
- **Variants** from `MODEL VARIANT` under their model
- **Colour groups + colours** from `COLOUR`
- **67 products**, SKU = the file's `product name` (e.g. `SCV110FS8IDR355`), each linked to its category, model, variant and colour

Existing catalog rows are reused when the name already matches; nothing is deleted.

## Step 2 — Create the 561 vehicle units

Each row becomes one unit with frame number, engine number, model/variant/colour text and codes, manufacturing date, MRN date, dispatch date, load reference, booking date, booking status, sub status, executive name (linked to an employee where the name matches), customer name and sold date.

**Location rules**

| File LOCATION | Branch | Operational location (free text) |
| --- | --- | --- |
| MAINLOCATION, PERAVURANI, AYYAMPETTAI, THIRUVAIYARU, THIRUKATTUPALLI, ORATHANADU, SENGIPATTAI | matching branch by its location code | empty |
| SHOWROOM DISPLAY / OUTSIDE / TESTDRIVE, WORKSHOP, DEMO VAN, BIGWING (62 rows) | Balu Honda Thanjavur (MAINLOCATION) | the original text |
| In Transit (80 rows) | Balu Honda Thanjavur (MAINLOCATION) | `In Transit` |

All units belong to dealer **Balu Honda**. Everything except the 80 In-Transit rows is marked physically received, with the received date set from the MRN date. In-Transit rows keep vehicle status `In Transit` and no received date, so they still show as In Transit in Current Stock and Aged Stock.

## Step 3 — One purchase per dispatch date

Rows are grouped by `DISPATCH DATE` (about 60 distinct dates, e.g. 2026-08-04 with 79 units). For each date:

- Purchase dated that dispatch date, supplier **Honda**, dealer **Balu Honda**, status **received**, auto-numbered `PUR-xxxx`
- Line items aggregated per product with the unit count as quantity (prices left at 0 — the file carries no amounts)
- Every unit in that group is linked to its purchase

Rows with no dispatch date are grouped into a single purchase dated by their MRN date.

## Step 4 — Current stock

Posting each purchase as received drives the stock ledger and on-hand quantities automatically, so Current Stock, Stock Search, Aged Stock and the dashboard reflect the 561 units immediately after the load.

## Technical notes

- Pure data load — no schema change. Catalog, units, purchases and purchase items are inserted with the data tool inside one pass so the purchase stock-posting trigger fires once per purchase.
- Frame number is the identity key, so re-running the daily **Sync Stock File** screen with tomorrow's file will match these units rather than duplicating them.
- `inventory_location` on the vehicle unit is used as the operational-location free text field already shown on the unit page.
