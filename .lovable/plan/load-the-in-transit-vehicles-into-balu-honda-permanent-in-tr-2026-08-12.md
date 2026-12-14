# Load the in-transit vehicles into Balu Honda + permanent In-Transit upload page

## Part 1 — Load today's file

The uploaded transit file has **81 rows**, all Physical Status "In Transit", inventory location `DEFAULT LOCATION TN140002 BALHON LOC`.

- **80 rows belong to Balu Honda** (Selling Dealer "BALU AUTOS", dispatched 11/08/2026); none of their frame numbers exist yet — all new units.
- **1 row is not Balu Honda**: frame `ME4JH010HSD001422` (CB125 HORNET, dispatched 30/08/2025) belongs to Akshara and already exists in the system. It is skipped.
- Balu Honda currently has no in-transit available units, so Current Stock gains a fresh In-Transit block of 80.

Each of the 80 rows becomes one vehicle unit under dealer **Balu Honda**, branch **Balu Honda Thanjavur** (MAINLOCATION), with frame/engine/battery/key numbers, model / variant / colour text plus model, type and colour codes, MTOC, HSN, manufacturing date, dispatch date, HMSI load reference, HMSI invoice no, truck number, transporter, plant code, emission norms, GR no/date — vehicle status **In Transit**, no received date, operational location `In Transit`.

Model mix: Activa OBD2B 40, SP125 OBD2B 20, Dio OBD2B 8, Shine 100 DX 8, QC1 4.

**Catalog**: 28 of the 29 product codes already exist. One missing — `EFS9001SIDB246` (QC1 / PEARL SHALLOW BLUE, category EV) — gets created and linked to its category, model, variant and colour.

**Purchase**: all 80 share dispatch date 11/08/2026, so one purchase is created — supplier Honda, dealer Balu Honda, dated 11/08/2026, status **in transit** (not received), line items aggregated per product code. No stock ledger posting until the vehicles are received.

## Part 2 — New "In Transit" page under Purchases

A new menu item **In Transit**, placed right after Purchase Orders in the Purchases menu, so this kind of file can be uploaded any time.

**Upload**

- Drag/drop or pick a transit file — CSV (including the UTF-16 tab-separated export format Honda produces), XLS or XLSX.
- Preview before confirming: detected columns, first rows, and a summary — how many rows are new, how many already exist (matched on frame number and updated instead of duplicated), how many belong to another dealer and will be skipped, and any product codes missing from the catalog (created automatically).
- Confirm loads the units as In Transit against the chosen dealer and default branch, and creates one purchase per dispatch date.

**Receiving**

- The page lists all In-Transit units for the user's dealer/branch scope, with filters for dealer, branch, model, variant, colour and a search on frame/engine number.
- **Checkbox selection** on each row, plus select-all for the current filtered list.
- A **"Receive selected"** action asks for the destination branch (and optional operational location) and a received date, then in one go: sets those units to **Available**, moves them to the chosen branch, stamps the received date, and marks the matching purchase received so stock posts to Current Stock.
- A **"Change location"** action moves selected units to a different branch without receiving them, for transit re-routing.

Access is controlled by the existing `purchases.data.view` / `purchases.data.manage` permissions, and the page respects each employee's dealer/branch scope.

## Technical notes

- Frame number is the match key everywhere, so repeat uploads update rather than duplicate.
- The upload reuses the existing stock-sync parsing/matching logic, extended to handle UTF-16 TSV exports.
- New route `src/routes/c.$slug/purchases.in-transit.tsx` plus nav and route-permission entries; no schema changes — `vehicle_units` already carries every field used.
