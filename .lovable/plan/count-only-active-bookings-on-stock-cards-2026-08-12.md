# Count only active bookings on stock cards

## What changes

In Stock Search (and Current Stock, which uses the same component) the amber **bookings** pill currently counts every unit whose `booking_status` contains the word "book" — this includes Converted bookings.

Converted bookings already have a sold unit attached and live in Sales › Retail Units, so they should not inflate the booking count.

- Count only **Draft** and **Confirmed** bookings in the amber pill on model, variant, and colour tiles.
- Converted and Cancelled bookings continue to be excluded from the active booking count.
- The page totals and unit list remain unchanged (sold units are already excluded elsewhere).

## Technical notes

- `src/lib/stock-fields.ts`: add `isActiveBooking(status)` helper that returns true only for "draft" or "confirmed" (case-insensitive). Add `isActiveBookedUnit(unit)` that checks `booking_status` first.
- `src/components/stocks/CurrentStockView.tsx`: replace the `isBookedUnit(u)` calls used for the `booked` counters in `modelTiles`, `variantTiles`, and `colourTiles` with `isActiveBookedUnit(u)` so the amber pill counts the correct set.
- Keep the existing `isBookedUnit` and `isBooked` helpers unchanged for any other views that still want the broad "booked" definition.
