# Restore the one missing Balu stock unit

## Confirmed cause

The missing bike is:

- Frame: `ME4JK430FTG265855`
- Engine: `JK43EG0280577`
- Status: Available
- Physical branch: `MAINLOCATION (BH)`

Its dealer and branch point to Balu, but its company/workspace and product links point to the separate `sms` workspace. The dashboard correctly scopes by workspace, so it cannot see this row. This is the only vehicle-unit row with a dealer/workspace mismatch, which accounts exactly for the displayed 618 instead of 619.

## Fix

1. Correct this unit's workspace to Balu Honda.
2. Remap its model, variant, colour, and product links to the matching Balu catalog records while preserving frame, engine, physical status, dates, load/MRN/dispatch details, and raw import data.
3. Clear legacy cross-workspace references that cannot legally move with the unit (the old SMS purchase and sold-location links); do not create a sale, write-off, or other stock adjustment.
4. Add a database safeguard that rejects future vehicle-unit inserts/updates when workspace, dealer, branch, and catalog links belong to different companies.
5. Update the Available-stock card's explanatory line: booked and allocated floor bikes are included; only retail and transit are excluded.
6. Fix the zero-size chart warnings by giving chart containers stable dimensions before charts render.

## Verification

- Balu / All branches displays Available stock 619 and In transit 2.
- `MAINLOCATION (BH)` increases from 393 to 394 and all Balu branch rows sum to 619.
- Akshara remains 237 available and SIS remains 39.
- The corrected frame opens under Balu and remains Available.
- No dealer/workspace mismatches remain, and the dashboard no longer emits zero-size chart warnings.

## Technical notes

- Apply one audited data correction through a migration; no write-offs.
- Add a `BEFORE INSERT OR UPDATE` validation trigger on `vehicle_units` that checks referenced tenant-owned rows against `NEW.workspace_id`.
- Keep the dashboard's non-retail floor-stock calculation and forced refresh added in the previous change.
