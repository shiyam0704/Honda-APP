# Diagnose the vehicle details page error

## What is confirmed
- The screenshot shows the Honda vehicle-details page for unit `27a16ada-ea5b-4bfb-8b97-160516dcb30c` and the app's generic “This page didn't load” screen.
- That page is a registered app route, and the matching vehicle record exists. The exact runtime exception is not present in the available preview logs, so the cause is unconfirmed.

## Plan
1. Reproduce the page while signed in and capture the specific browser/runtime or data-query error; verify the current workspace and the record's access scope.
2. Fix only the confirmed cause in the vehicle details page or its data path. If the record is missing or inaccessible rather than failing unexpectedly, show the correct “not found” or “no access” state instead of the generic failure screen.
3. Verify the same vehicle details URL opens successfully (or presents the appropriate access state) without changing the vehicle's data.

## Technical details
- Start with `src/routes/c.$slug/stocks.units.$unitId.tsx` and its unit, product, booking, allocation, invoice, and registration queries.
- Keep the fix limited to this error; do not alter stock or allocation business rules.
