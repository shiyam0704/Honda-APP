# Fix Retail Reconciliation showing zero app invoices

## Confirmed cause

The selected dealer's invoice request returns a backend error because the page requests `vehicle_units(frame_number)` as an embedded relationship, but that relationship is not available. The page then treats the failed request as an empty list, producing **0 live invoices** and 17 false missing-sale differences.

## Changes

1. Load dealer invoices without the unsupported embedded vehicle-unit relationship.
2. Use the existing dealer unit query to map each invoice's `vehicle_unit_id` to its frame number in the page.
3. Keep reconciliation matching in the required order: frame number first, invoice number second; dates never decide whether a sale exists.
4. Once a record matches, continue treating the file invoice date as authoritative and offer a correction only when the app date differs.
5. Do not calculate or display reconciliation results until invoice, unit, insurance, and registration requests have loaded successfully.
6. Show a clear error message if any required app data cannot be loaded instead of displaying zero invoices.
7. Add regression coverage for frame-first matching, invoice-number fallback, correct-date matches, and date corrections.

## Verification

- Re-upload the Akshara September report and confirm it shows 17 live app invoices, 17 matched, 17 already correct, and 0 differences.
- Confirm no duplicate invoice creation options appear for units already sold.
- Run the focused reconciliation tests and project type checks.

No records will be changed during the fix, and no write-offs will be used.