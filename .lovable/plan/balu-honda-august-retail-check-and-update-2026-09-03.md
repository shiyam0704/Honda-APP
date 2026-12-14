# Balu Honda — August retail check and update

The uploaded August report has **600 retail invoices** (all BALU AUTOS, 01–31 Aug 2026). The app has 601 August invoices for Balu. Dates and frame numbers match exactly on every invoice that exists in both — only four items differ.

## What is out of line

**1. Three invoices carry placeholder numbers**

| Frame | App number now | Correct number (report) |
|---|---|---|
| ME4JK430HTG302222 | TN14000226S02027 | TN14000226V02280 |
| ME4JK364GTG032909 | TN14000226S02026 | TN14000226V02279 |
| ME4JC94FHTG136825 | (blank) | TN14000226V02273 |

All three are dated 31-Aug-2026 in both the app and the report, with matching frames and units already Sold. Only the invoice number needs correcting.

**2. TN14BA0226V00234 is in the August report but not in the app**

Invoice TN14BA0226V00234, 31-Aug-2026, RAVICHANDRAN THANGARAJ, frame ME4JC85MGTD170097. This is the invoice deleted earlier on request (it was absent from the September report). The frame is currently free stock, Available at Balu. The August report says it was a genuine 31-Aug retail.

**3. Two cancelled app invoices absent from the report — no action**

TN14BA0226V00228 (ME4JC85MFTG167094) and TN14000226V02223 (ME4JK430HTG305400) are both cancelled in the app, so their absence from the retail report is correct.

## Proposed action

1. Renumber the three placeholder invoices to their report numbers (number only; date, frame, customer and unit state stay as they are).
2. Recreate TN14BA0226V00234 for RAVICHANDRAN THANGARAJ on 31-Aug-2026 against frame ME4JC85MGTD170097, with customer, executive and finance details from the report, and take that frame out of available stock as Sold on 31-Aug.
3. Leave the two cancelled invoices untouched.

After this, Balu August stands at 600 valid retails, matching the report one-for-one, and available stock drops by one.

If you would rather keep TN14BA0226V00234 deleted, say so and I will do steps 1 and 3 only — Balu August then reads 599.

## Technical notes

- Data-only changes: `sales_invoices.number` for the three renumbers; a new `sales_invoices` row plus customer/booking/allocation links and `vehicle_units` sale stamp (status, sold_date, sold_location_id, executive/customer fields) for the restore.
- Existing audit triggers record every change; no schema or code edits.
- Verification re-runs the invoice-number / date / frame comparison against the uploaded file.
