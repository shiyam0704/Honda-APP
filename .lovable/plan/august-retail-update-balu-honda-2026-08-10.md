# August Retail Update — Balu Honda

The August retail report has **154 retail (sold) vehicles**, all for BALU AUTOS, all status "New", each with a booking reference, invoice number, customer details and a frame number.

Checked against the system today:

- **43** of the 154 frames already exist as vehicle units in stock — these need their sales details filled in.
- **111** frames are not in the system at all — these were retailed from stock that was never loaded, so the units must be created first, then marked sold.
- Sales module is currently empty for Balu Honda: 0 customers, 0 bookings, 0 allocations, 0 invoices, 0 registrations.

## What will be done

### 1. Create the missing stock (111 units)
For each frame not found, create a vehicle unit using the report's Model Name / Model Variant / Colour (matched to the existing product catalogue, which is keyed exactly that way), plus Model Code, HSN Code, MTOC, Key No, Battery Number and Emission Norms from the file. Unit is created already in a sold state (not counted as available stock) so on-hand figures stay correct.

Dealer: Balu Honda. Branch: Balu Honda Thanjavur (MAINLOCATION), since the report carries no branch column.

### 2. Update sales details on all 154 units
Existing and newly created units both get: sold date (invoice date), booking date, booking status, customer name, sales executive (DSE), and status moved to Sold.

### 3. Build the sales records
For every row, in sequence:

- **Customer** record — name, mobile, gender, date of birth, marriage date, category, relative name/relation, permanent address and temporary address. (49 of 154 rows carry birth/marriage dates; no email addresses in the file.)
- **Booking** — booking date, booking reference, customer, vehicle, executive.
- **Allocation** — links the booking to the exact frame/engine number.
- **Invoice** — invoice number, invoice date, purchase type, financier, hypothecation, booklet number, insurance name and start/end dates, PDSA given, riding-trainer flag, area incharge, division area, network name, reference no.
- **Registration** — created only for the **32** rows that have a permanent registration number, with chassis and engine numbers.

Everything is linked so the Lead → Booking → Allocation → Invoice → Registration chain reads correctly in the app.

## Data issues to be aware of

- **`V.RAJASEKAR .`** appears as a sales executive on the report but is missing from the employee list. It will be created first — name only, Balu Honda Thanjavur (MAINLOCATION) branch, Sales department, Executive designation/role. No email is in the file, so no login is created; a login can be added later. All 18 report executives then link correctly.
- No customer email addresses in the file, so no logins/emails will be set.
- Dates in the file are day/month/year — parsed accordingly (e.g. `1/8/2026` = 1 August 2026).


## Technical notes

- Frame number is the match key (uppercase, trimmed); engine number is the fallback.
- Product resolution: `Model Variant` + `Color` against `products.vehicle_variant_id`/`colour_id`; any row whose product cannot be resolved is reported rather than silently guessed.
- Writes are done through the data tools in a single pass: `vehicle_units` insert/update, then `customers`, `sales_bookings`, `sales_allocations`, `sales_invoices`, `sales_registrations`.
- Re-running is safe: rows are keyed on frame number and invoice number, so the same file will not create duplicates.
