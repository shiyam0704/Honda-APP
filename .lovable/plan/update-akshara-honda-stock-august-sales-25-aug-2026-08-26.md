# Update Akshara Honda — stock + August sales (25 Aug)

I compared both uploaded files against what Akshara Honda holds in the app today.

## What the files say

**Sales report — 118 retails, 1–25 Aug 2026**
- Invoices run TN60000126V00727 … V00844.
- 112 are already in the app (up to V00838).
- **6 are new** (V00839–V00844, all dated 25 Aug): Vijayabaskar, Thinakaran, Saravanan, Kannappan, Manikandeswari, Natarajan.
- 71 rows carry a permanent registration number; no temporary numbers, no insurance data in the file.
- 7 executives: Arun Anbu M (27), Maha Bharathi B (26), Ajith Kumar S (25), Sneha S (20), Manikandan (Sales) M (13), Nalini A (6), Dhurka P (1).

**Opening stock report — 213 units, all Received-OK / Available**
- Locations: 196 default (Mannargudi), 17 Koothanallur.
- 174 of these frames already exist in the app.
- **39 frames are new** — fresh receipts not yet loaded.
- The app currently shows 179 available; 5 of those are absent from the stock file.

## What the update will do

1. **Insert the 6 new invoices** (V00839–V00844) with customer name, mobile, invoice/booking date, purchase type, financier, hypothecation, model/variant/colour, frame & engine, and the DSE as executive; link each to its vehicle unit and mark that unit Sold with the sold date and branch.
2. **Refresh the 112 existing August invoices** from the file (customer, executive, finance and reference fields) — matched by invoice number, so nothing duplicates.
3. **Insert the 39 new stock units** with model / variant / colour / model code / HSN / MTOC / emission norms, manufacturing, dispatch, dealer-invoice and MRN dates, HMSI load & invoice references, transporter and truck details.
4. **Refresh the 174 existing units** from the file and set status Available.
5. **Branch mapping** from the file's inventory location: 17 units to Akshara Honda Koothanallur, 196 to Akshara Honda Mannargudi.
6. **Registrations** — create/refresh registrations for the 71 rows with a permanent registration number, with chassis and engine numbers.
7. **Catalogue** — create any missing model / variant / colour rows so stock drill-down keeps working.
8. **The 5 available units absent from the stock file** will be listed back to you for a decision rather than silently removed (they have no matching invoice, so they may be transfers, damages or a reporting lag).

After the update Akshara Honda should show **118 August retails** and **213 units available** (196 Mannargudi + 17 Koothanallur), less any of the 5 you decide to retire.

## Technical notes

- Data-only change in workspace `221e664a` against `vehicle_units`, `sales_invoices`, `sales_registrations`, `customers`, `employees`; no schema migration and no app code changes.
- Match keys: `frame_number` for units, invoice `number` for invoices, mobile for customers — all normalised (trim + upper), so re-running is safe.
- Unmatched DSE names are created as Akshara employees without login access; app-entered leads, bookings and allocations are left untouched.
- Verification after the run: units inserted/updated, units flipped to Sold, invoices created/updated, registrations touched, and the final available count per branch.
