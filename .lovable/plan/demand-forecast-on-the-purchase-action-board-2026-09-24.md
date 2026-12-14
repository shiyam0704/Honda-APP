# Demand Forecast on the Purchase Action Board

Add a new "Bookings vs Future Stock" section to the Purchase Action Board, above the per-model charts.

## What you will see

1. **Three count cards**
   - Open bookings: bookings that are still waiting for a bike
   - Bookings before next load: bookings that will need a bike before the next planned load arrives
   - Oversold: bookings that can't be covered by current stock plus this month's planned loads

2. **Day-by-day forecast chart for this month**
   - Bars: new bookings per day and planned load arrivals per day (using each load's dispatch plan date)
   - Lines: running stock available (current free stock + loads arrived − bookings taken) and running total of bookings
   - Days where bookings go above the stock line are shaded red, marked "Demand outstrips stock from DD-MM"
   - Days after today use the average daily booking rate so far this month, drawn as a dashed line

3. **Per-model shortfall table** under the chart: model, free stock now, open bookings, planned arrivals, first short date and oversold count. Short models come first. Clicking a model narrows the chart to that model, and the same happens in the existing variant view.

The dealer and category filters apply as they do today. The Excel download gets an extra "Forecast" sheet. Nothing is saved to the database.

## Technical details

- `src/lib/load-plan-progress.ts`: add `dispatchDate` (the load's dispatch plan date) to `PendingPlanLine`.
- `purchases.action-board.tsx`: add a query for `sales_bookings` (booking_date this month, not archived, open statuses from OPEN_BOOKING_STATUSES), matched to models with the existing `keyOf`. Free stock now = available units that are not allocated.
- New `src/components/purchases/DemandForecastChart.tsx`: a recharts ComposedChart (Bar + Line + ReferenceArea for the short days), with Asia/Kolkata day boundaries from `APP_TIMEZONE`.
- Oversold = max(0, open bookings − (free stock + pending planned)). "Before next load" = projected bookings up to the earliest pending dispatch date, minus free stock.
- Add unit tests for the forecast calculation.
