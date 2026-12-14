# Update Akshara Honda — stock + August sales

Both uploaded files belong to **AKSHARA MOTO DREAMS PRIVATE LIMITED (AH)**:

- `AKSHARA_OPENING_STOCK_REPORT-2.xlsx` — 221 units, all Available. Locations: DEFAULT LOCATION (204), KOOTHANALLUR (17).
- `AKSHARA_SALES_AUG-2026.xlsx` — 74 invoices, 01-Aug to 17-Aug 2026, all status "New". No insurance details in the file.

Checked against the system now: Akshara has 296 units (189 Available, 39 In Transit, 67 Sold, 1 allocated), 67 invoices (up to TN60000126V00792), 10 registrations, 66 customers, 9 employees.

## What actually changes

| Item | Count |
|---|---|
| Stock-file frames already in the system | 221 (all) — no new units to create |
| In-transit units that become Available (received) | 39 |
| New invoices to create (00793–00800) | 8 |
| Existing invoices to refresh | 66 |
| Currently-available units to flip to Sold | 7 |
| Registrations in file with a permanent reg no. | 34 (10 exist → up to 24 new) |
| Insurance records | 0 — file carries no insurance name/dates |

## Steps

1. **Stock refresh (221 units)** — match by frame number and update model / variant / colour / model code / HSN / MTOC / emission norms, manufacturing, dispatch, dealer-invoice and MRN dates, HMSI load & invoice refs, transporter and truck details. Branch mapping stays: DEFAULT LOCATION → Akshara Honda Mannargudi, KOOTHANALLUR → Akshara Honda koothanallur. Mark all 221 Available and stamp a received date on the 39 that were In Transit.

2. **Sales sync (74 rows)** — upsert by invoice number so the 66 already loaded are updated, not duplicated. For each row: match/create the customer by mobile, link the vehicle unit by frame, mark it Sold with sold date and sold branch, and carry purchase type, financier, hypothecation, booklet number, reference no., area incharge, division area, network name, PDSA / riding-trainer flags and the customer's permanent and temporary address.

3. **Executives** — the 7 DSE names (Arun Anbu M, Maha Bharathi B, Ajith Kumar S, Sneha S, Manikandan (Sales) M, Nalini A, Dhurka P) map to existing Akshara employees; any unmatched name is created as a new Akshara employee, no login.

4. **Registrations** — create registrations for the rows carrying a permanent registration number that don't already have one (up to 24 new), with chassis and engine numbers, and also record temporary registration numbers where present.

5. **Catalog** — auto-create any missing model / variant / colour rows so drill-down keeps working.

## Verification after the load

Report units updated, in-transit units received, invoices created/updated, customers created, registrations created, and the final available-stock count per branch (expected 221: 204 Mannargudi + 17 Koothanallur) plus the August invoice count.

## Technical notes

- Data-only change through database statements; no schema migration and no app code changes.
- Match keys: `frame_number` for units, `number` for invoices, `mobile` for customers, scoped to the Honda workspace and dealer AH.
- Model / variant / colour names normalised (trim + upper) before matching to avoid spelling duplicates.
