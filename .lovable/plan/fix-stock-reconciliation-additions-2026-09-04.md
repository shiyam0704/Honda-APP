# Fix stock reconciliation additions

## Confirmed issue

The reconciliation page labels a missing unit as **can be added** after checking its frame, product links, and branch. The actual stock-import action also requires an engine number and performs additional duplicate/catalog checks. If either selected row fails those stricter checks, the whole two-unit batch is rejected.

The page then replaces the backend's useful rejection message with the generic **Could not apply the changes**, so the exact failing row is hidden.

## Changes

1. Align the reconciliation preview with the real stock-import requirements, including engine number, duplicate engine/frame checks, active product links, and branch mapping.
2. Mark any failing row as unavailable for selection and show its precise reason directly beside that row.
3. Preserve valid floor-stock versus in-transit status and branch assignment when creating missing units.
4. Surface the actual backend error instead of the generic failure notice, including the affected frame when available.
5. Keep creation atomic: no partial purchase or stock rows if any selected unit fails.
6. Add focused tests for missing engines, duplicate identifiers, valid missing-unit creation, branch assignment, and transit creation.

## Verification

- Re-upload the same AH stock report and inspect the two missing frames.
- Confirm invalid rows explain what data is missing rather than appearing selectable.
- Apply valid rows while signed in and confirm each unit is created once under AH with the correct branch/status and purchase link.
- Re-run reconciliation and confirm the added frames move to **already correct**.
- No write-offs or unrelated stock changes.
