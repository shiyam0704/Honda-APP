# Update Balu Honda and Akshara from the August reports

Two retail reports were uploaded, one per dealer. Both are Honda DMS exports with the same column layout.

| | Balu Honda (AUGUST_MONTH_REPORT_2) | Akshara (AKSHARA_AUG-2026_SALES) |
| --- | --- | --- |
| Invoices in file | 435 | 104 |
| Already in the app | 413 | 99 |
| **Missing → to be added** | **22** | **5** |
| Rows with permanent reg number | 97 | 71 |
| Rows missing an executive | 0 | 0 |
| Date range | 01–22 Aug 2026 | 01–22 Aug 2026 |

The Akshara file also resolves the two invoices that had no executive: TN60000126V00821 and TN60000126V00822 both belong to AJITH KUMAR S. Together with the Balu file this closes every remaining executive gap.

## What the update will do (both dealers)

1. **Add the 27 missing invoices** (22 Balu + 5 Akshara) with invoice number and date, customer name/phone/address, frame and engine number, model / variant / colour, executive, purchase type (Cash/Finance), financier and hypothecation. Customers are matched by mobile number and created only when new.
2. **Refresh existing August invoices** where the report differs — executive, purchase type, financier, hypothecation, booking date and reference. Matching is on invoice number, so nothing is duplicated.
3. **Fill every invoice missing an executive**, including TN14000226V02143, TN60000126V00821 and TN60000126V00822.
4. **Link each invoice to its vehicle unit by frame number**, mark the unit sold with the invoice date and sold branch taken from the executive's branch, and create the unit if it is not yet in the system.
5. **Update registrations** for the 168 rows carrying a permanent reg number: set the reg number on the existing registration, or create one linked to the invoice when none exists.
6. Leads, bookings, allocations and insurance are left untouched. Neither file contains a stock sheet, so live stock is not re-synced.

## Verification afterwards

Report the final numbers per dealer: August invoice count (expected 435 Balu / 104 Akshara), invoices with no executive (expected 0), units marked sold, customers created, registrations updated, and any frame number that could not be matched.

## Technical notes

- Data-only change; no application code is modified.
- Keys: `sales_invoices.number` for invoices, `vehicle_units.frame_number` (case-insensitive) for units, `customers.mobile` for customers, `sales_registrations.invoice_id` for registrations.
- Dealer is resolved from `Main Dealer Name` (BALU AUTOS → Balu Honda, AKSHARA MOTO DREAMS PRIVATE LIMITED → AKSHARA Honda).
- Missing catalog rows (model / variant / colour / product) are created on demand so no unit is imported unlinked.
