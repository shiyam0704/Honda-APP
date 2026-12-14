# Balu Honda registration update (July 1 – Aug 18 sheet)

## What the file contains

929 rows of invoiced bikes with RTO status: frame number, reg date, vehicle number, RTO office/location and status text.

| Slice | Rows | Notes |
|---|---|---|
| July invoices | 578 | None of these frames exist in the app (only August retails were loaded) — skipped, per your answer |
| August invoices | 351 | 244 with a registration number + date, 102 UNREG, 5 other (Akshara Honda / Aara Motors / cancelled invoice) |

Current app state for Balu Honda: 413 August invoices, only 32 registration records.

## What the update will do (August rows only)

1. **Match by frame number** to the existing Balu Honda invoice. Unmatched frames are reported, never guessed.
2. **Registered rows (244)** — create or update the registration record with:
   - Registration date from REG DATE
   - Permanent reg no from VEHICLE NO
   - RTO office from the LOCATION / branch column
   - Status **Registered**
   Since Registered rows drop out of the Registrations queue, they appear in Retail Units with the Reg No column filled.
3. **UNREG rows (102)** — create a registration record with status **Applied** and no number, so they sit in the pending queue.
4. **Rows marked AKSHARA HONDA / AARA MOTORS / CANCEL INVOICE (5)** — skipped and listed in the report; they are not Balu Honda registrations.
5. Existing 32 registrations are updated in place (matched by invoice) rather than duplicated.

## After the update

Report back: registrations created, updated, skipped, and any August frames from the sheet that had no matching invoice in the app — plus the final Registered / Applied counts for Balu Honda.

## Technical notes

- Data-only change; no application code is modified.
- Frames matched case-insensitively on `vehicle_units.frame_number` scoped to the Balu Honda workspace/dealer, then to `sales_invoices.vehicle_unit_id`.
- Writes go to `sales_registrations` (`invoice_id`, `vehicle_unit_id`, `customer_id`, `customer_name`, `dealer_id`, `location_id`, `chassis_no`, `engine_no`, `registration_date`, `permanent_reg_no`, `rto_office`, `status`), one row per invoice.
- July rows are parsed and counted for the report only — no units or invoices are created for them.
