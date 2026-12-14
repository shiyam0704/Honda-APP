# One booking number: pending bookings only

## What you asked

The Bookings menu in Sales shows 15, and that is the true figure: bookings that are still sitting at the booking step. Every dashboard should show that same pending figure and never count a booking once it has moved on to allocation or invoice.

## The single rule

A booking counts only while it is still the current step of its deal — no allocation, no invoice, no insurance/registration behind it, and not cancelled. This is exactly the rule the Bookings list already uses for its 15.

Today the dashboards use a looser rule based on the status word on the booking row, which is why they disagree. Checked in the live data: 77 bookings carry a still-open status word, but many of those already have an allocation or invoice behind them, so they should not be counted.

## What changes on each screen

- **Main dashboard**: the "Bookings" card becomes a single "Pending bookings" figure. The extra "Open bookings" line under it goes away, and bookings dated in the period are no longer counted as an activity number.
- **Sales dashboard**: the bookings figure and the funnel/conversion use the same pending count. Nothing that already moved to allocation or invoice is counted.
- **Stock dashboard**: the "Bookings (demand)" card uses the pending count.
- **Stock search / Current stock**: the demand figures on model, variant and colour tiles count only pending bookings.
- **Bookings page**: the footer line becomes just the pending count, matching the menu chip.

Cancelled bookings stay excluded everywhere, as now. Bookings still remain demand only — none of this touches physical stock counts.

## Technical notes

- `src/lib/booking-counts.ts`: replace the status-word `OPEN` set with a pending test derived from the pipeline links — a booking is pending when it is not cancelled and no live allocation (`booking_id`), invoice (`booking_id` / via allocation) or later record exists for the same deal. Reuse `computePipelineStages` from `src/lib/pipeline-stage.ts` rather than duplicating the matching logic; expose `fetchPendingBookings(wsId, {dealerId, branchId})` and `pendingBookingCount()`.
- `src/lib/dashboard.queries.ts`: `bookingsKpiQuery` returns a single `pending` number; drop `isNewBookingInRange` usage and the `open`/period split.
- `src/routes/c.$slug/dashboard.tsx`: booking card shows `pending`, footer removed, previous-period comparison uses pending vs pending.
- `src/routes/c.$slug/stocks.dashboard.tsx` and `src/components/stocks/CurrentStockView.tsx`: swap `isOpenBooking` for the pending test.
- `src/routes/c.$slug/sales.dashboard.tsx`: the funnel booking node and backlog already use `openAtStage`/journeys — align its bookings figure and conversion base with the pending count so the two agree.
- Verify after: Bookings menu chip, Bookings page footer, main dashboard, sales dashboard and stock screens all show the same number for the same dealer/branch filter.
