# Balu Honda stock update — 04 to 10 August

The uploaded file `OPENING_STOCK-10-08-2026_-_new.xlsx` has **156 rows**, all `Received-OK`. Checked against Balu Honda's current 672 units:

| What the file contains | Count |
| --- | --- |
| Frames already in the app, currently **In Transit** → now received | 77 |
| Frames not in the app at all → new units | 79 |
| Rows with a booking (booking date + executive) | 11 |
| Rows with a sold date / invoice data | 0 |

Dispatch dates in the file: 04 Aug (77), 06 Aug (39), 08 Aug (40).

## Step 1 — Receive the 77 in-transit units

Each of these frames stays where it is but flips from **In Transit** to **Received-OK**, with the received date set from its MRN date and the branch taken from the file's LOCATION:

| File LOCATION | Branch |
| --- | --- |
| MAINLOCATION (151 rows) | Balu Honda Thanjavur |
| PERAVURANI (2) | Balu Honda Peravurani |
| ORATHANADU (2) | Balu Honda Orathanadu |
| AYYAMPETTAI (1) | Balu Honda Ayyampettai |

Manufacturing / MRN / dispatch dates and the HMSI load reference are refreshed from the file so the ageing KPIs are correct.

## Step 2 — Catalog gaps

Three product codes in the file don't exist yet and get created (with their category / model / variant / colour links, reusing existing catalog rows where the names match):

- `SCV125S5IDNHC75` — ACTIVA 125 DISC OBD2B, Pearl Deep Ground Gr
- `CBF125S5IDR390` — Shine 125, R390 shade
- `CBF125S6IDNHB05` — Shine 125, NHB05 shade

## Step 3 — Add the 79 new units

Created as received stock at their branch with frame no, engine no, model / variant / colour (name + code), product link, manufacturing date, MRN date, dispatch date, HMSI load reference, received date and status Received-OK — same shape as the existing stock, so Current Stock, Stock Search, Aged Stock and the Stock Dashboard pick them up immediately.

Purchases are grouped by dispatch date (04, 06, 08 Aug), supplier Honda, dealer Balu Honda, status received, auto-numbered `PUR-xxxx`, with quantities aggregated per product — the same pattern as the earlier load, so on-hand quantities and the stock ledger stay consistent.

## Step 4 — Bookings for the 11 booked units

The file marks 11 units as `BOOKING`. Each gets a customer record (where a name is given), a sales booking and an allocation to that exact frame, dated from BOOKING DATE, with the executive matched to the existing employee:

| File EXE.NAME | Employee |
| --- | --- |
| ARDELLIA | ARDELLJA . |
| C ARUNKUMAR | ARUNKUMAR C |
| NK ARUNKUMAR | ARUNKUMAR N K |
| PRATHI | PRATHIMANNAN T |
| LINGARAJ | LINGARAJ . |
| SGP | VENKATRAMAN G (Sengipatti) |

The unit itself is flagged booked (booking date, booking status, executive, customer name) so it shows as booked in stock views and on the Sales Dashboard.

Five of the 11 rows have no customer name (frames …057192, …057142, …376142, …377084, …377131). Those bookings are created as "Walk-in customer" against the executive so the booking count is right, and the name can be edited later.

**No invoices or registrations are created** — this file carries no sold date, invoice number, financier or registration data. The August retail file remains the source for those.

## Technical notes

- Pure data load, no schema change. Matching key is `vehicle_units.frame_number`, so re-running tomorrow's file with the Sync Stock File screen will update these rows rather than duplicate them.
- Existing-unit updates set `location_id`, `vehicle_status`, `received_date`, `mrn_date`, `dispatch_date`, `manufacturing_date`, `hmsi_load_ref`.
- New units + purchase batches inserted in one pass so the purchase stock-posting trigger fires once per purchase.
- Bookings write `customers`, `sales_bookings`, `sales_allocations` with `booked_by_employee_id`, plus `booking_date` / `booking_status` / `exe_employee_id` / `exe_name` / `customer_name` on the unit.
