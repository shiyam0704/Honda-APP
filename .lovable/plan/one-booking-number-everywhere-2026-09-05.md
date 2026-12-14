# One booking number everywhere

Right now four screens each count bookings their own way, so the same day shows 16, 15, 49, 0 and 73. Nothing is corrupt in the data — the rules simply disagree.

## What each screen counts today

| Screen | Shows | Rule it uses |
| --- | --- | --- |
| Bookings page | 16 | Bookings still sitting at the booking step, all dates, after the page filters |
| Sales dashboard | 15 | Bookings of this month whose journey has not moved past booking |
| Stock search | 49 | Every live booking record (draft/confirmed), all dates, for the selected dealer |
| Stock dashboard | 0 | Only the booking marker stored on the vehicle row — almost all of those markers are stale |
| Main dashboard | 73 | Every booking dated this month, including the 59 already turned into invoices |

Checked in the live data for this month: 14 draft + 59 converted + 7 cancelled bookings, and out of 1,729 vehicles only 1 still carries an active booking marker while 20 are allocated.

## The two numbers we will standardise on

1. **New bookings** — booking records created in the selected period, cancelled ones excluded, whether or not they later became invoices. This is the activity figure.
2. **Open bookings** — bookings that have not yet been allocated, invoiced or cancelled. This is the pending workload figure.

Every screen will state which of the two it is showing, and both will come from one shared calculation.

## What changes per screen

- **Main dashboard**: card renamed to "New bookings" (period), with "Open bookings" shown underneath as a second line. Same numbers as the sales dashboard.
- **Sales dashboard**: switches its booking figure to the shared "New bookings" for the period, and adds "Open" alongside, so it stops silently reporting only not-yet-moved bookings.
- **Bookings page**: header chip shows both — total in view and open — instead of a single ambiguous count. Existing filters keep working.
- **Stock search and stock dashboard**: a vehicle counts as Booked when a live booking record points at it — the stale marker on the vehicle row is no longer trusted. Both screens then agree, and bookings without a vehicle attached are shown separately as "Bookings awaiting a unit" instead of being mixed into unit counts.
- Available stock stays as agreed: all physical floor stock, booked and allocated included, transit excluded.

## Data cleanup

The 130 vehicles carrying booking markers with no live booking behind them get those stale markers cleared, in one reviewed migration. No stock is written off, and no status other than the leftover booking marker is touched.

## Technical notes

- New `src/lib/booking-counts.ts` exporting `newBookings(range)` and `openBookings()` predicates plus a `liveBookedUnitIds` set builder, used by `dashboard.queries.ts`, `sales.dashboard.tsx`, `sales.bookings.tsx`, `CurrentStockView.tsx` and `stocks.dashboard.tsx`.
- `unitBucket()` gains its booked test from the live-booking set (its existing `hasLiveBooking` argument) rather than `booking_status`; allocated and sold still win over booked.
- All booking reads go through `fetchAllRows` so nothing truncates at 1,000 rows.
- Cancelled/void handling uses the shared `isCancelledStatus` helper.
- Verify after the change that the same dealer/branch/date filter yields identical booking figures on the main dashboard, sales dashboard and bookings page, and identical booked-unit counts on both stock screens.
