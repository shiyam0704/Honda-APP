# Sales dashboard: conversion base + pending ageing colours

## 1. Retails (invoices) conversion %

Today the percentage on the Retails card is `retails / bookings in the selected period`, which ignores deals still sitting in the pipeline.

Change it to a true conversion rate over the full booked demand:

```text
Conversion % = Retails / (Retails + Allocation pending + Booking pending)
```

- Retails = invoice count already shown on the card (539 style count).
- Allocation pending and Booking pending are the same numbers shown on the two cards beside it, so the three cards read consistently.
- Card hint becomes "Retails / (retails + booking + allocation pending)" so the base is obvious.

## 2. Pending ageing colours

Right now the Insurance-pending bars are coloured per age bucket (0-7 one colour, 8-15 another, and so on) while the Registration-pending bars are all a single colour. The legend says one thing and the bars say another, so 130 and 117 look related while 43 and 4 look like a different series.

Fix: colour by series, not by bucket.

- Insurance pending: one consistent colour across all buckets.
- Registration pending: one different, clearly distinct colour across all buckets.
- Legend swatches then match the bars exactly.
- Ageing severity stays readable from the x-axis buckets (0-7, 8-15, 16-30, 30+), which already run left to right oldest-last.

## Technical notes

In `src/routes/c.$slug/sales.dashboard.tsx`:

- `kpis.conv` (line ~399) recomputed from `cur.invoices.length` and the `pend.booking` / `pend.allocation` backlog values instead of `cur.bookings.length`; move it after `pend` or compute the base inline so there is no ordering issue.
- In the Pending ageing chart, drop the per-bucket `<Cell fill={AGE_BUCKET_COLORS[...]}>` mapping on the insurance `<Bar>` and give each `<Bar>` a fixed `fill` (two distinct chart tokens). Remove the now-unused `AGE_BUCKET_COLORS` import if nothing else uses it.

No data or schema changes.
