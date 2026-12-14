# Update Akshara Honda — stock + August sales

Both uploaded files belong to **AKSHARA MOTO DREAMS PRIVATE LIMITED (AH)**:

- `AKSHARA_OPENING_STOCK_REPORT.xlsx` — 189 units, all Available / Received-OK. Locations: DEFAULT LOCATION (171), KOOTHANALLUR (18).
- `AKSHARA_SALES_REPORT_AUG-2026.xlsx` — 66 invoices, 01-Aug to 14-Aug 2026, all status "New".

Checked against the system now: Akshara has 297 units (197 available), 59 invoices (TN60000126V00727–00785), 10 registrations, 59 customers, 9 employees, 0 insurance records.

## What actually changes

| Item | Count |
|---|---|
| Stock-file frames already in the system and available | 189 (all) — refresh details only |
| New invoices to create (nos. 00786–00792) | 7 |
| Existing invoices to refresh | 59 |
| Units to flip Available → Sold (the 7 new sales) | 7 |
| Registrations in file with a permanent reg no. | 11 (10 already exist → 1 new) |
| Insurance records | 0 — the sales file has no insurance name/dates |

No new frames appear in either file, so no vehicle units need to be created.

## Steps

1. **Stock refresh (189 units)** — match by frame number, update model / variant / colour / model code / HSN / MTOC / emission norms, manufacturing, dispatch, dealer-invoice and MRN dates, HMSI load & invoice refs, transporter and truck details. Keep branch mapping: DEFAULT LOCATION → Akshara Honda Mannargudi, KOOTHANALLUR → Akshara Honda koothanallur. Confirm all 189 stay Available.

2. **Sales sync (66 rows)** — upsert by invoice number so the 59 already loaded are updated, not duplicated. For each row: match/create the customer by mobile, link the vehicle unit by frame, mark it Sold with sold date and sold branch, and carry purchase type, financier, hypothecation, booklet number, reference no., area incharge, division area, network name, PDSA / riding-trainer flags and the customer's permanent and temporary address.

3. **Executives** — the 7 DSE names (Arun Anbu, Ajith Kumar, Maha Bharathi, Sneha, Manikandan, Nalini, Dhurka) map to existing Akshara employees; any unmatched name is created as a new Akshara employee, no login.

4. **Registrations** — create the 1 missing registration for the row carrying a permanent registration number, with chassis and engine numbers.

5. **Catalog** — auto-create any missing model / variant / colour rows so drill-down keeps working.

## One item needing your call

Frame **ME4JK430BTG197510** (ACTIVA 125 OBD2B) is currently Available in the app but appears in **neither** file. Default handling: leave it untouched and report it, rather than silently retiring it. Say the word if it should instead be marked out of stock.

## Technical notes

- Data-only change through database statements; no schema migration and no app code changes.
- Match keys: `frame_number` for units, `number` for invoices, `mobile` for customers, scoped to the Honda workspace and dealer AH.
- Model / variant / colour names normalised (trim + upper) before matching to avoid spelling duplicates.
- Verification after the load: units updated, invoices created/updated, customers created, registrations created, and the final available-stock count per branch (expected 189: 171 Mannargudi + 18 Koothanallur, plus the one flagged unit if kept).
