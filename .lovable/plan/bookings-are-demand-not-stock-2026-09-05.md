# Bookings are demand, not stock

## Why Stock Search shows 52

Checked in the live data. The 52 is not 52 bikes:

- 49 are bookings with **no bike attached** (model/variant/colour chosen only)
- 3 are bookings that still point at a bike sitting on the floor
- 22 more unit-linked bookings are already allocated or invoiced, so they are left out
- 1 booking is dropped entirely today because no variant was chosen

So the "Booked" figure on the stock screens is really a mix of paperwork and bikes.

## The rule going forward

- A **booking** is taken on model, variant and colour only — exactly like a lead. It never holds a bike.
- A **bike is attached only at allocation**. Allocation is the first step that touches stock.
- Therefore stock has no "Booked" state at all: a bike is Available, In Transit, Allocated, or gone (sold / not in stock).

## What changes

**Booking screens**
- The booking form no longer offers or stores a bike; model / variant / colour stay mandatory.
- Booking a bike from a unit page is removed — that page keeps "Allocate", which is where a bike gets reserved.
- Existing bookings that carry a bike: the link is cleared. Where that booking already has an allocation or invoice, nothing else is touched; the bike stays with the allocation/invoice.

**Stock Search / Current Stock**
- The amber "Booked" pill and the "Booked" figure in the summary bar are removed from bikes.
- Instead the cards and the summary bar show **Bookings (demand)** — the count of live bookings for that model / variant / colour, clearly separate from the stock figures, the same way a lead count would be.
- The one booking with no variant chosen still counts in the page-level demand figure so nothing disappears.
- Available, In Transit and Allocated are unchanged.

**Dashboards**
- Stock dashboard drops the booked-stock bucket; bookings appear only as demand.
- Main and Sales dashboards keep New bookings / Open bookings exactly as they are — those are sales activity figures and are unaffected.

## Technical notes

- Data migration on `sales_bookings`: set `vehicle_unit_id = NULL` for all rows, and clear the leftover `booking_status` / `booking_date` markers on `vehicle_units`. Allocations, invoices and unit statuses are untouched. (Column kept, no longer written.)
- `src/lib/stock-fields.ts`: drop `"booked"` from `StockBucket`; `unitBucket()` no longer takes `hasLiveBooking` and never returns booked; `isBookedUnit` / `isActiveBookedUnit` removed. `isFloorStock()` = available + allocated.
- `src/lib/booking-counts.ts`: remove `liveBookedUnitIds`; keep `isLiveBooking` / `isOpenBooking` / `isNewBookingInRange`; `bookingsAwaitingUnit` becomes plain open-booking demand.
- `src/components/stocks/CurrentStockView.tsx`: tile/summary counters keep `available / transit / allocated`, plus a separate `demand` from the booking maps by model / variant / colour.
- `src/components/sales/BookingForm.tsx` + `src/components/sales/unit dialogs`: remove the unit-locked booking path and the `vehicle_unit_id` payload; `src/components/stocks/unit-dialogs.tsx` keeps allocation only.
- Allocation flow (`AllocateUnitDialog`, `sales.allocations.tsx`) unchanged — it already selects the bike.
- Verify after: Stock Search bike totals equal Available + In Transit + Allocated with no booked bucket, and the demand figure matches the Bookings page open count for the same filters.
