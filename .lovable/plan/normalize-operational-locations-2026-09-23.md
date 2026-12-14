# Normalize operational locations

## Goal
Keep the current operational-location list clean and consistent across all companies, while preserving the existing Settings page for future intentional additions.

The available list will be:
- Showroom Display
- Showroom Outside
- Showroom Test Drive
- PDI Damage
- Bigwing
- Demo Van
- Default (same location)

## Changes
1. **Clean the managed list**
   - Rename `BigWing` to `Bigwing`.
   - Keep `Demo Van` as requested.
   - Keep only the six named managed spots; `Default` remains the built-in blank choice.

2. **Normalize every vehicle record**
   - Merge uppercase/lowercase and spacing variants into the canonical names above, including `BIGWING`, `SHOWROOM DISPLAY`, `SHOWROOM OUTSIDE`, and `SHOWROOM TESTDRIVE`.
   - Normalize `DEMO VAN` to `Demo Van`.
   - Convert every other obsolete free-text spot (branch names, old default labels, workshop, in-transit labels, PDI yard, and other legacy values) to `Default`.
   - Apply this cleanup to current, sold, archived, and in-transit vehicle records so searches and history do not show duplicate spot names.

3. **Prevent duplicates returning**
   - Normalize recognized spot names when stock files are imported or reconciled.
   - Treat branch names, blank/default labels, and unsupported legacy values as `Default`, rather than saving them as new spots.
   - Keep the Settings add/edit controls available, as previously requested, so an administrator can intentionally change the list later.

4. **Verify**
   - Confirm the managed list contains exactly the six named spots per company.
   - Confirm all non-default vehicle spots use one of those exact spellings.
   - Check Stock Search filters/cards and allocation search show one entry per spot, with no uppercase duplicates or old values.

## Technical details
- Add a database migration that updates `vehicle_units.inventory_location`, normalizes managed rows, and safely handles case-insensitive uniqueness.
- Update shared import/spot normalization paths rather than fixing only one screen.
- Add focused tests for casing, `TESTDRIVE`, `BigWing` → `Bigwing`, and unsupported values → `Default`.
