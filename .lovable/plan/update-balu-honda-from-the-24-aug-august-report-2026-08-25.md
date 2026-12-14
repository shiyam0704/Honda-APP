# Update Balu Honda from the 24-Aug August report

The uploaded file (MAIN SHEET) holds **477 BALU AUTOS invoices**, 01–24 Aug 2026, all status "New", no duplicate invoice numbers or frames, every row has an executive.

## Gap vs the app today

| | Report | App |
|---|---|---|
| August invoices | 477 | 435 |
| Rows with permanent reg no | 317 | 244 |
| Units marked Sold | — | 435 |

- **43 invoices** in the report are not in the app yet.
- **1 invoice in the app is not in the report**: `TN14000226V02099` (19-Aug, RAMADOSS SUBRAMANIAN). It has no registration attached — it looks cancelled/re-issued at the dealer end.
- **1 frame is not in the app**: `ME4JK430HTG311646` (ACTIVA 125 DISC OBD2B, PEARL DEEP GROUND GR, invoice `TN14000226V02080` — already loaded). All other 476 frames exist.

## What the update will do

1. **Add the 43 missing invoices** with invoice number and date, customer name/mobile/address, frame and engine, model/variant/colour, executive (DSE), purchase type, financier, hypothecation, booklet and reference numbers, insurance name and dates. Customers matched by mobile, created only when new.
   Executive split: RAAJINI 8, STALIN 7, LINGARAJ 7, RAGUNATH 3, ABIRAMI 3, AJMAL IMRAN 3, VENKATRAMAN 3, THIRUNAVUKKARASU 2, PRATHIMANNAN 2, and one each for VENKATASEELAN, ARDELLJA, ARUNKUMAR N K, SURESH KUMAR S, RAJESH KANNAN V.
2. **Refresh the 434 existing August invoices** where the report differs (executive, purchase type, financier, hypothecation, booking date/reference). Matching on invoice number, so nothing duplicates.
3. **Link every invoice to its vehicle unit by frame number**, mark the unit Sold with the invoice date and the executive's branch. Create the one missing unit (`ME4JK430HTG311646`) so its invoice is no longer unlinked.
4. **Registrations**: set the permanent registration number for the 317 rows that carry one — updating the existing registration or creating one linked to the invoice when none exists (app currently has 244 filled).
5. **Review the stale invoice `TN14000226V02099`** — the same pattern as the earlier superseded invoice. Default action: remove it and return its unit to Available, so Balu August retails read exactly 477. Say the word if you'd rather keep it.
6. Leads, bookings, allocations and insurance records entered in the app are left untouched. The file has no stock sheet, so live stock is not re-synced (currently 562 Available, 40 In Transit).

## Verification afterwards

Report back: August invoice count (expected 477), invoices with no executive (expected 0), units marked Sold, customers created, registrations with a permanent number (expected 317), and any frame that could not be matched.

## Technical notes

- Data-only change; no application code is modified.
- Keys: `sales_invoices.number`, `vehicle_units.frame_number` (upper/trim), `customers.mobile`, `sales_registrations.invoice_id`.
- Dealer resolved from `Main Dealer Name` = BALU AUTOS → Balu Honda (`e20b4c07…`).
- Missing catalog rows (model / variant / colour / product) created on demand so no unit is imported unlinked.
