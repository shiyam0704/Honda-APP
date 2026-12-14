# Update Akshara Honda from the August files

I compared both uploaded files against what Akshara Honda currently has in the app.

## What the files say

**Sales report (112 retails, 1–24 Aug 2026)**
- 104 of them are already in the app (invoices TN60000126V00727 … V00830).
- **8 are new** and will be added, with customer, mobile, executive, model, colour, frame/engine, payment type and financier from the file.
- Each of those 8 frames is currently sitting in stock as Available, so invoicing them also moves the unit to Sold.

**Opening stock report (179 units, all "Available")**
- All 179 already exist in the app — nothing new to create.
- The app currently shows **189** available for Akshara, i.e. 10 more than the file.
  - 8 of those 10 are exactly the units invoiced in the new sales file — they get corrected automatically.
  - 2 units are Available in the app but absent from the file with no matching invoice. These will be listed for you rather than silently deleted, so you can confirm whether they were sold, transferred or scrapped.

## What will change

1. Insert the 8 missing August invoices and link each to its vehicle unit (one unit, one invoice).
2. Mark those 8 units Sold and close any linked lead/booking/allocation, as the normal invoicing flow does.
3. Refresh stock attributes for the 179 units from the file: physical/vehicle status, inventory location, dispatch and manufacturing dates, colour and variant where the file differs.
4. Set the branch on each unit from the file's inventory location — 18 units to **Akshara Honda Koothanallur**, the remaining 161 to the default Mannargudi location (both branches currently have no units assigned).
5. Report the 2 unexplained Available units back to you for a decision.

After the update, Akshara Honda should show **112 August retails** and **179 units available**.

## Technical notes

- Data-only change through SQL against `sales_invoices`, `vehicle_units` and the linked lead/booking/allocation rows in workspace `221e664a` / dealer `AKSHARA Honda`; matching is on frame number and invoice number, so re-running is safe and creates no duplicates.
- No schema migration and no application code changes.
