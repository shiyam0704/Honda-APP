# Show the booked colour name in the allocate window

Right now, when the booked colour has no free bike, the colour box just says "Booked colour — no stock", so the person can't see which colour was booked. Model and variant already show their real names in the same situation.

## What changes

- The colour box will show the actual booked colour, e.g. "REBEL RED METALLIC 2 — no stock".
- If the colour name can't be found at all, it falls back to the current generic wording.
- The warning underneath stays, but it will name the full booked choice, e.g. "ACTIVA OBD2B · ACTIVA DLX-OBD2B · REBEL RED METALLIC 2 has no free stock here — change the model / variant / colour above, or tick 'show all'."
- Nothing about which bikes are allocatable changes; only the wording.

## Technical details

- File: `src/components/sales/AllocateUnitDialog.tsx`.
- Add a `colourNameById` map built from the `colours` list already returned by `useVehicleCatalog` (same pattern as the existing `modelNameById` / `variantNameById`), with a fallback to any unit row carrying that `colour_id`.
- Use it in the `colourOptions` fallback entry at the "no stock" branch and add it to the memo deps.
- Update the no-stock warning text to interpolate the resolved model / variant / colour labels.
