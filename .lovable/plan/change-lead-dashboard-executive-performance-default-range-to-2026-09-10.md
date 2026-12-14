# Change Lead Dashboard / Executive Performance default range to This Month

## Goal
Both Lead Dashboard and Executive Performance currently open with the "All time" date preset selected. Switch the default to "This month" so the pages open filtered to the current calendar month.

## Changes

1. `src/lib/lead-report.ts`
   - Reorder `LEAD_PRESETS` so `"this_month"` is first (matching the new default). Update the comment.

2. `src/routes/c.$slug/leads.dashboard.tsx`
   - Change the fallback preset from `"all"` to `"this_month"`:
     `const preset = (search.preset ?? "this_month") as RangePreset;`

3. `src/routes/c.$slug/leads.executive.tsx`
   - Same fallback change:
     `const preset = (search.preset ?? "this_month") as RangePreset;`

## Verification
- Open `/c/honda/leads/dashboard` and `/c/honda/leads/executive`.
- Confirm the date toolbar starts with "This Month" selected and the counts reflect the current month.
- Confirm switching to "All Time" still works and shows the full imported total.
- Run typecheck (`bunx tsgo --noEmit`) and any Vitest tests.

## Notes
- No database or API changes.
- The existing All Time preset and the "Showing X of Y" helper text remain available.
