# Add insurance for invoice TN14000226V03215 (By Party)

## What changes
Add one insurance record for the November vehicle that shows as "Insurance pending 1" on the dashboard:
- Invoice: TN14000226V03215 (10-11-2026), customer JAYA, BH MAINLOCATION
- Frame: ME4JC94EKTG883661, SP125 OBD2B DLX DISK
- Policy number: 3005/461962741/00/000
- Insurer / agency: BY PARTY (customer arranged own insurance)
- Insurance date: 10-11-2026 (invoice date, since no policy date was given)
- Status: active; kept archived like its invoice so it stays in November records

After this, the dashboard "Insurance pending" count becomes 0.

## Technical details
- Single insert into `sales_insurances` with invoice_id, vehicle_unit_id, chassis_no, engine_no, customer_name, dealer_id, location_id copied from the invoice/unit; `policy_number`, `agency_name='BY PARTY'`, `notes='By party'`, `insurance_date='2026-11-10'`, `archived_at` = invoice's archived_at.
- No code or schema change. Verify by re-running the pending count query.
