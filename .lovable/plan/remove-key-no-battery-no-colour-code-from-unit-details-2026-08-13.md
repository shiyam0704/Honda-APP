# Remove Key No, Battery No, Colour Code from unit details

These three fields are shown on the vehicle unit detail page and are always empty / not useful.

## Change
- On the unit details page, remove the "Key No", "Battery No", and "Colour Code" rows from the vehicle information section.

## Technical
- `src/routes/c.$slug/stocks.units.$unitId.tsx` (lines ~523-525): delete the three entries from the detail rows array.
- Leave the underlying database columns and the supplier import mapping untouched, so historical imported data is preserved and imports keep working.
