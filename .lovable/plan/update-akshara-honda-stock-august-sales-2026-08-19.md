# Update Akshara Honda — stock + August sales

Both uploaded files belong to **AKSHARA MOTO DREAMS PRIVATE LIMITED (AH)**:

- `AKSHARA_OPENING_STOCK_REPORT-1.xlsx` — 214 units, all Available. Locations: DEFAULT LOCATION (197), KOOTHANALLUR (17).
- `AKSHARA_AUG_2026_SALES_REPORT.xlsx` — 80 invoices, 01-Aug to 18-Aug 2026, all status "New". No insurance details in the file.

Current system state for AH: 220 Available units, 75 Sold, 74 invoices (latest TN60000126V00800).

## What actually changes

| Item | Count |
|---|---|
| Stock frames already in the system | 214 (all) — no new units |
| Units refreshed (dates, HMSI refs, branch, catalog fields) | 214 |
| Currently-available units to flip to Sold | 6 (all present in the sales file) |
| New invoices to create (00801–00806) | 6 |
| Existing invoices to refresh | 74 |
| Rows with a permanent registration number | 35 (new registrations created where missing) |
| Insurance records | 0 — file carries no insurance data |

## Steps

1. **Stock refresh (214 units)** — match by frame number; update model / variant / colour / model code / HSN / MTOC / emission norms, manufacturing, dispatch, dealer-invoice and MRN dates, HMSI load & invoice refs, transporter and truck details. Branch mapping: DEFAULT LOCATION → Akshara Honda Mannargudi, KOOTHANALLUR → Akshara Honda koothanallur. All 214 set Available.

2. **Sales sync (80 rows)** — upsert by invoice number so the 74 already loaded are updated rather than duplicated. Per row: match/create customer by mobile, link the unit by frame, mark it Sold with sold date and sold branch, and carry purchase type, financier, hypothecation, booklet number, reference no., area incharge, division area, network name, PDSA / riding-trainer flags and permanent + temporary address.

3. **Executives** — the 7 DSE names (Ajith Kumar S, Arun Anbu M, Maha Bharathi B, Sneha S, Manikandan (Sales) M, Nalini A, Dhurka P) map to existing Akshara employees; unmatched names are created as new Akshara employees with no login.

4. **Registrations** — create registrations for rows with a permanent registration number that don't already have one, with chassis and engine numbers; temporary registration numbers recorded where present.

5. **Catalog** — auto-create any missing model / variant / colour rows so grid drill-down keeps working.

6. **Preserve app-entered data** — leads, capture leads, bookings and allocations created inside the app are not deleted or overwritten.

## Verification after the load

Report units updated, units flipped to Sold, invoices created/updated, customers created, registrations created, and the final available-stock count per branch (expected 214: 197 Mannargudi + 17 Koothanallur) plus the August invoice count (80).

## Technical notes

- Data-only change through database statements; no schema migration and no app code changes.
- Match keys: `frame_number` for units, `number` for invoices, `mobile` for customers, scoped to the Honda workspace and dealer AH.
- Model / variant / colour names normalised (trim + upper) before matching to avoid spelling duplicates.
