# Fix Purchase → In Transit uploads and manager permissions

## Confirmed current state

- Purchase → In Transit uses `purchases.data.manage` for upload access.
- Senior Manager and General Manager already have this permission enabled for Honda.
- Manager currently has `purchases.data.manage` disabled, which blocks the upload action.
- The importer creates the purchase record, line items, and vehicle units in separate writes, but reports only a generic failure when one of those writes fails.

## Plan

1. **Grant the intended roles transit-update access**
   - Enable `purchases.data.manage` for Senior Manager, General Manager, and Manager in the default role catalog.
   - Migrate existing companies so all three roles receive the permission without changing unrelated role grants.
   - Keep Officer, Executive, and Staff read-only.

2. **Reproduce the all-new-unit failure**
   - Run the exact transit file through the parser and catalog matching used by Purchase → In Transit.
   - Identify whether failure occurs while creating the purchase, purchase lines, or vehicle units, and preserve the real database error for review.

3. **Make the import reliable**
   - Validate every ready row before writing: engine/frame identity, product/model/variant/colour links, dealer, and optional branch.
   - Import transit units with `location_id = null` and `status = In Transit`; do not require a branch for units still on the road.
   - Prevent partial imports: if any required write fails, remove records created by that attempt so retrying does not produce duplicates.
   - Preserve one unit per engine/frame and skip records already imported.

4. **Improve the result message**
   - Show created, updated, skipped, duplicate, missing-link, and failed counts.
   - For failures, show the affected engine/frame and a readable reason instead of only “Import failed.”
   - Refresh the In Transit list immediately after success.

## Verification

- Test with Senior Manager, General Manager, and Manager accounts.
- Upload an all-new transit file with no branch and confirm every valid unit appears as In Transit.
- Upload the same file again and confirm it is safely skipped rather than duplicated or failed.
- Test a file with one invalid catalog link and confirm the preview identifies that row before import.
