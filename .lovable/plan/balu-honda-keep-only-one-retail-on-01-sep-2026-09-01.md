# Balu Honda: keep only one retail on 01-Sep

## What the data shows

Three Balu Honda invoices carry the date 01-Sep-2026. They are three distinct
sales (different customers, frames and bookings), so nothing is duplicated —
the date is simply wrong on two of them.

| Invoice | Branch | Customer | Frame | Booking / allocation date |
|---|---|---|---|---|
| TN14000226V02284 | Thanjavur | FATHIMAMARY J | ME4JC85MGTD170088 | 01-Sep |
| TN14000226V02283 | Orathanadu | SONNDHARYA ELAYARAJA | ME4JK422HTG059775 | 01-Sep |
| (no invoice number) | Thiruvaiyar | ELAGOVAN NADARAJAN | ME4JC94FHTG136825 | 31-Aug |

TN14000226V02284 is the genuine 01-Sep retail.

## Change

Move the other two invoice dates to **31-Aug-2026**, so they count in August
and today shows a single Balu Honda retail.

- ELAGOVAN NADARAJAN — its booking and allocation are already dated 31-Aug, so
  31-Aug is consistent. This one also has no portal invoice number saved; if you
  give me the number I will fill it in at the same time.
- TN14000226V02283 (SONNDHARYA ELAYARAJA) — its booking and allocation were
  entered on 01-Sep. Moving the invoice to 31-Aug leaves the booking dated after
  nothing is broken by that, but tell me if the booking date should move too.

Nothing else changes: units stay Sold, insurance/registration links stay intact,
no cancellation and no deletion.

## After applying

- Today (01-Sep) Balu Honda retails = **1**
- August Balu Honda retails increase by 2
- Day-wise, branch-wise and executive-wise reports follow the corrected dates

## Technical notes

- Data-only update on `sales_invoices.invoice_date` for two rows; the change is
  captured by the existing audit trigger.
- No code or schema changes.
