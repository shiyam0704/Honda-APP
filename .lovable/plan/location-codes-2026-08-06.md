# Location Codes

Give every dealer and branch a short identification code (e.g. `BLH`, `BLH-KOV`) that staff can use to recognise a location quickly.

## What changes

- **Locations settings page**: a "Code" field in the add/edit dialog for both dealers and branches. Code is required, stored uppercase, and shown next to the location name in the list (e.g. `Balu Honda · BLH`).
- **Uniqueness**: no two locations in the same company can share a code. Attempting to save a duplicate shows a clear message instead of a raw database error.
- **Where codes appear**: dealer/branch selectors across the app (Sales, Stocks, Purchases, Employees) show `Name (CODE)` so the right location is easy to pick.
- **Existing locations**: current dealers/branches get an auto-generated starter code derived from their name (first letters, made unique). Admins can edit these afterwards.

## Technical details

1. Migration on `public.locations`:
   - add `code text` column
   - backfill from name (uppercase initials/prefix, de-duplicated per workspace)
   - set `NOT NULL` after backfill
   - unique index on `(workspace_id, upper(code))`
2. `src/routes/c.$slug/settings.locations.tsx`: add `code` to `LocRow`, `FormState`, the select list, the form (uppercase on input), and the save payload; map Postgres error `23505` to "This location code is already used".
3. `src/components/app/DealerBranchFields.tsx`: include `code` in the query and label options as `Name (CODE)`; extend `formatDealerBranch` to append codes.
4. No behavioural change to stock, sales, or purchase logic — codes are identification/display only.
