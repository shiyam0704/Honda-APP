# Akshara check — 02-09-2026 stock file + sales report

Both uploaded files were compared against the app.

## Stock (171 frames, all Received-OK / Available)

- All 171 frames exist in the app and are Available — nothing missing, nothing wrongly Sold.
- **1 branch mismatch:** `ME4JK421HTG034822` sits at DEFAULT LOCATION in the app but the file places it at KOOTHANALLUR.
- **1 extra unit in the app:** `ME4KC407ETA201122` is Available at DEFAULT LOCATION but is absent from the stock file — because the sales report shows it as sold (see below). Once its invoice is entered it leaves stock and both sides match at 171.

## Sales report (3 invoices dated 01-Sep-2026)

| Invoice | Customer | Executive | In app |
|---|---|---|---|
| TN60000126V00884 | ATHITHYA A | Maha Bharathi | Yes |
| TN60000126V00885 | SHARMILA S | Ajith Kumar | Yes |
| TN60000126V00883 | ARUN M | Sneha | **Missing** |

For the missing one, the booking for ARUN M already exists and is Confirmed, but there is no allocation and no invoice, so the frame still shows as stock.

## Proposed actions

1. Move `ME4JK421HTG034822` to the KOOTHANALLUR branch.
2. Complete the ARUN M sale on frame `ME4KC407ETA201122`:
   - create the customer record (ARUN M, 8675439374) if not already present,
   - allocate the frame to the existing Confirmed booking,
   - create invoice `TN60000126V00883` dated 01-Sep-2026 with the report's purchase type, financier (Kotak Mahindra Prime), hypothecation and executive Sneha,
   - mark the unit Sold with sold date 01-Sep-2026 and close the booking/allocation.
3. Re-run the frame diff to confirm 171 available frames and 3 Akshara retails on 01-Sep.

## Technical notes

Data-only; no schema migration and no code changes. Writes touch `customers`, `sales_allocations`, `sales_invoices` and `vehicle_units` (`location_id`, `vehicle_status`, `sold_date`, `customer_name`, `exe_name`), scoped to the Akshara dealer and matched on frame number. Invoice date is used as the sale date, so this retail lands on 01-Sep-2026.
