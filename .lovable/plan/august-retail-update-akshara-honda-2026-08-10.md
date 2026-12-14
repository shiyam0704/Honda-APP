# August Retail Update — Akshara Honda

The uploaded August report has **36 retail (sold) vehicles**, all for AKSHARA MOTO DREAMS PRIVATE LIMITED, all status "New", each with a booking reference, invoice number, customer details and a frame number.

Checked against the system today:

- **11** of the 36 frames already exist as Akshara vehicle units (none currently marked sold) — these need their sales details filled in.
- **25** frames are not in the system — those units will be created first, then marked sold.
- Sales module is currently empty for Akshara: 0 customers, 0 bookings, 0 allocations, 0 invoices, 0 registrations.

## What will be done

### 1. Create the missing stock (25 units)
For each frame not found, create a vehicle unit using the report's Model Name / Model Variant / Colour (matched to the existing catalogue), plus Model Code, HSN Code, MTOC, Key No, Battery Number and Emission Norms from the file. Units are created already in a sold state so on-hand stock figures stay correct.

Dealer: Akshara Honda. Branch: Akshara Honda Mannargudi (DEFAULT LOCATION), since the report carries no branch column.

### 2. Update sales details on all 36 units
Existing and newly created units both get: sold date (invoice date), booking date, booking status, customer name, sales executive (DSE), and status moved to Sold.

### 3. Build the sales records
For every row, in sequence:

- **Customer** record — name, mobile, gender, category, relative name/relation, permanent address and temporary address. (No dates of birth, marriage dates or email addresses are present in this file.)
- **Booking** — booking date, booking reference, customer, vehicle, executive.
- **Allocation** — links the booking to the exact frame/engine number.
- **Invoice** — invoice number, invoice date, purchase type, financier, hypothecation, booklet number, insurance name and start/end dates, PDSA given, riding-trainer flag, area incharge, division area, network name, reference no.
- **Registration** — created only for the **10** rows that carry a permanent registration number, with chassis and engine numbers.

Everything is linked so the Booking → Allocation → Invoice → Registration chain reads correctly in the app.

## Data issue to be aware of

- **`DHURKA P`** appears as a sales executive on the report but is not in the Akshara employee list. She will be created first — name only, Akshara Honda Mannargudi branch, Sales department, Sales Executive designation. No email in the file, so no login is created; one can be added later. The other six DSEs map to existing employees (Ajith Kumar, Arun Anbu, Maha Bharathi, Manikandan, Nalini, Sneha).

## Technical notes

- Frame number is the match key (uppercase, trimmed); engine number is the fallback.
- Product resolution: `Model Variant` + `Color` against `products.vehicle_variant_id`/`colour_id`; any row whose product cannot be resolved is reported rather than silently guessed.
- Writes go through the data tools in a single pass: `vehicle_units` insert/update, then `customers`, `sales_bookings`, `sales_allocations`, `sales_invoices`, `sales_registrations`.
- Re-running is safe: rows key on frame number and invoice number, so the same file will not create duplicates.
- Data-only change — no schema migration and no app code changes.
