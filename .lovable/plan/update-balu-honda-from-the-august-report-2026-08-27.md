# Update Balu Honda from the August report

I compared the uploaded August report (507 retails, 1–26 Aug 2026, all BALU AUTOS) against what the app currently holds for Balu Honda.

## What the comparison shows

- The app already has **506** of the 507 invoices in the file — customer, vehicle and finance details already match.
- **1 invoice is missing**: `TN14000226V02203`, dated 26 Aug 2026.
  - Customer: CLINTON RABINSON PARISUTHANATHAN, mobile 7010808691, Thiruvaiyaru
  - Vehicle: UNICORN OBD2B, MAT AXIS GRAY METALL, frame ME4KC407HTG376873
  - Executive: PRATHIMANNAN T (already an employee in the app)
  - Payment: Cash, no financier
- That frame is still sitting in stock as **Available**, so Balu's available count (490) is 1 higher than it should be.
- Every August invoice already in the app is linked to a vehicle unit, and none of the app's August invoices are absent from the file — so there is nothing to remove or cancel.

## What will change

1. Add the customer record for Clinton Rabinson Parisuthanathan (or reuse the existing record if that mobile number is already known).
2. Create invoice `TN14000226V02203` dated 26 Aug 2026 with the executive, payment type, address and vehicle details from the file, linked to frame ME4KC407HTG376873.
3. Mark that unit **Sold** with sold date 26 Aug 2026 so it drops out of available stock, and close any linked lead / booking / allocation the way the normal invoicing flow does.

After the update Balu Honda shows **507 August retails** and **489 units available**.

## Technical notes

- Data-only change via SQL against `customers`, `sales_invoices` and `vehicle_units` in workspace Honda / dealer `e20b4c07` (Balu Honda). Matching is on invoice number and frame number, so re-running creates no duplicates.
- `booked_by_employee_id` reuses `17b5da88` (PRATHIMANNAN T), the same employee already carried on his other 26 invoices.
- No schema migration and no application code changes.
