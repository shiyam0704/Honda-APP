# Update Akshara Honda from the 26-Aug files

I compared both uploaded files against what Akshara Honda has in the app right now. The app is already very close to the files — only five records are out of date.

## What the files say

**Sales report — 123 invoices (1–26 Aug 2026, TN60000126V00727 … V00849)**
- 118 already exist in the app.
- **5 are new** (V00845–V00849, all dated 26 Aug).
- Every invoice in the app matches an invoice in the file — nothing extra, nothing cancelled.

**Opening stock report — 208 units, all Received-OK / Available**
- All 208 already exist in the app, all already Available, and all already on the right branch (17 Koothanallur, 191 Mannargudi). No branch or status corrections needed.
- The app currently shows **213** available — exactly 5 more, and those 5 are the frames sold on the new invoices.

## What will change

1. Create the 5 missing invoices with customer, mobile, executive, model, frame/engine, payment type and financier from the file:

```text
V00845  26-Aug  GOMATHI       9585026256  ACTIVA OBD2B  SNEHA S          Finance  Muthoot Capital
V00846  26-Aug  TAMILALAGI    8072181841  ACTIVA OBD2B  MAHA BHARATHI B  Finance  Shriram Finance
V00847  26-Aug  AKALYA        9345751697  ACTIVA OBD2B  ARUN ANBU M      Finance  Others
V00848  26-Aug  GANDHI        8508500646  ACTIVA OBD2B  SNEHA S          Finance  Shriram Finance
V00849  26-Aug  ABDUR RAHMAN  9750898987  DIO OBD2B     ARUN ANBU M      Cash     —
```

2. Link each invoice to its vehicle unit and mark that unit Sold with the invoice date, and close any linked lead / booking / allocation, exactly as the normal invoicing flow does.
3. Leave the 208 stock units untouched — they already match the file.

After the update Akshara Honda shows **123 August retails** and **208 units available**.

## Technical notes

- Data-only change against `sales_invoices` and `vehicle_units` (plus linked lead/booking/allocation rows) in workspace `221e664a` / dealer `AKSHARA Honda`.
- Matching is on invoice number and frame number, so re-running creates no duplicates.
- No schema migration and no application code changes.
