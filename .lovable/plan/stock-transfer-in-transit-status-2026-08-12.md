# Stock Transfer: In Transit status

Stock transfers become a two-step movement instead of a single "post" action, so a transfer that has left the source but not yet arrived is visible as In Transit.

## Flow

```text
Draft  ->  Dispatch  ->  In Transit  ->  Receive  ->  Received
  |                                        
  +--> Cancel (only from Draft or In Transit)
```

- **Draft** — editable; vehicles still sit at the source branch.
- **Dispatch** — vehicles are marked In Transit and leave the source branch's stock; the transfer is locked for editing.
- **Receive** — vehicles land at the destination dealer/branch, status returns to Available, stock ledger is posted.
- **Cancel** — from Draft, nothing happens. From In Transit, vehicles are returned to the source branch and set back to Available.

## Form and list changes

- The New/Edit transfer dialog shows the current status as a badge, plus expected/dispatch date.
- Action buttons follow the state: Draft shows Save / Dispatch / Cancel; In Transit shows Receive / Cancel; Received is read-only.
- The list gets an In Transit status colour and a status filter (All / Draft / In Transit / Received / Cancelled).

## Stock visibility

While in transit, the vehicles keep showing in Current Stock and Stock Search with status **In Transit** (same treatment as purchase in-transit units), so nothing disappears mid-move. They are excluded from bookings/allocation the same way today's in-transit purchase units are.

## Technical notes

- Migration: allow `stock_transfers.status` values `draft | in_transit | received | cancelled` (existing `posted` rows are migrated to `received`), add `dispatched_at`, `dispatched_by`, `received_at`, `received_by`.
- New DB function `dispatch_stock_transfer(_id)`: validates draft + items, sets `vehicle_units.vehicle_status = 'In Transit'`, records source dealer/branch on the transfer for reversal, sets status `in_transit`.
- `post_stock_transfer(_id)` is reworked into the receive step: accepts `in_transit` (and `draft` for direct receive), moves `vehicle_units.dealer_id`/`location_id` to the destination, resets `vehicle_status` to `Available`, writes the stock ledger rows.
- New `cancel_stock_transfer(_id)`: from `in_transit`, restores vehicle status to `Available` at the source; from `draft`, just marks cancelled.
- `src/routes/c.$slug/stocks.transfers.tsx`: status badge + gated action buttons, status filter, query invalidation for `vehicle_units`, `stocks`, `stock_ledger`.
- `src/lib/stock-fields.ts`: ensure transfer-driven In Transit units are treated like existing in-transit units in availability helpers.
