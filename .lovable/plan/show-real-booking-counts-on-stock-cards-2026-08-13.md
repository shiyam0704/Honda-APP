# Show real booking counts on stock cards

## Why Activa STD shows no booking

The confirmed booking for ACTIVA STD-OBD2B was made at model/variant level — it has no unit attached yet (no frame number, and no colour chosen). Stock Search builds its amber "bookings" pill only from the booking status stored on individual vehicle units, so a booking that isn't tied to a unit is invisible there. Only bookings that were allocated to a unit get counted today.

## What changes

- The booking pill on Stock Search / Current Stock counts **actual bookings** (Draft + Confirmed) from the bookings list, not just units flagged as booked.
  - Model tile: all active bookings for that model (via their variant), plus units of that model flagged booked.
  - Variant tile: active bookings for that variant.
  - Colour tile: active bookings for that colour; bookings with no colour chosen yet stay on the model/variant tile only.
- A booking already allocated to a unit is counted once, not twice.
- Dealer / branch filters apply to bookings the same way they apply to units.
- Pill order on every card stays: **available → in transit  → bookings**, so the confirmed booking sits right next to the available/transit counts.
- Converted and Cancelled bookings remain excluded.

Result: ACTIVA OBD2B (STD variant) will show "1 booking" on the model and variant cards.

## Technical notes

- `src/components/stocks/CurrentStockView.tsx`: add a `sales_bookings` query (id, status, dealer_id, location_id, vehicle_unit_id, vehicle_variant_id, colour_id) filtered to workspace + `status in ('draft','confirmed')`, reusing the existing scope filters.
- Join variant → model through the existing vehicle catalog to attribute a booking to its model.
- Build `bookedByModel` / `bookedByVariant` / `bookedByColour` maps: start from active bookings; for a booking with `vehicle_unit_id`, skip the unit-derived count for that unit to avoid double counting; keep `isActiveBookedUnit` for units whose booking row is absent.
- Use these maps in `modelTiles` / `variantTiles` / `colourTiles` instead of the per-unit `booked` counter; `CountsPill` markup unchanged.