# Update Akshara Honda stock and sales

Two files were uploaded and both belong to Akshara Honda (AH):

- `OPENING_STOCK_13-08-2026.xlsx` — 197 units, all "Available / Received-OK", locations: `DEFAULT LOCATION` (180) and `KOOTHANALLUR` (17).
- `12-08-2026_INVOICE.xlsx` — 59 invoices dated 01-Aug-2026 to 12-Aug-2026, all status "New". None of these 59 frames appear in the stock file, so they are sold units.

Current app state for Akshara Honda: 257 units (211 marked available), 46 invoices (latest 11-Aug-2026), 8 employees, 46 customers.

## What will be done

1. Stock sync (Akshara Honda only, Balu Honda untouched)
   - Match units by frame number; create the ones that are new, refresh model/variant/colour/dates/HMSI fields on the ones that already exist.
   - Map branch from Inventory Location: `DEFAULT LOCATION` to Akshara Honda Mannargudi, `KOOTHANALLUR` to Akshara Honda koothanallur.
   - Set the 197 units to Available / Received-OK.
   - Any Akshara unit currently marked Available that is not in the stock file and not in the invoice file is flagged as no longer in stock (marked sold/removed from available) so Current Stock matches the 197.

2. Sales sync
   - Upsert the 59 invoices by invoice number, so the ones already loaded are updated rather than duplicated.
   - Create/match customers by mobile number, and link the invoiced vehicle unit by frame number (creating the unit if it isn't already in the system), marking it sold with sold date and sold branch.
   - Map the DSE name to the existing employee (e.g. `MAHA BHARATHI B` to `S.Maha Bharathi`, `AJITH KUMAR S` to `S.AjithKumar`); an unmatched DSE name is created as a new Akshara employee.
   - Carry purchase type (Cash/Finance), financier, hypothecation, insurance dates, booklet/key/battery numbers, reference number and area incharge onto the invoice record.

3. Catalog links
   - Auto-create any missing category / model / variant / colour rows found in either file, so new models don't break the grid drill-down.

4. Verification after the load
   - Report counts: units created/updated, units retired, invoices created/updated, customers created, and the final Akshara available-stock number split by branch, plus August invoice count.

## Technical notes

- Data is loaded directly into `vehicle_units`, `sales_invoices` and `customers` via database statements — no new UI or import screen is added.
- Matching keys: `frame_number` for units, `number` (invoice #) for invoices, `mobile` for customers, all scoped to the Honda workspace and the AH dealer.
- Model/variant/colour names are normalised (trim + upper) before matching to avoid duplicate spelling variants.
