# Fix "Failed to dispatch" on stock transfers

## What's wrong

Dispatch fails at the database level, not in the UI. The `stock_transfers` table still carries an old rule that only allows the statuses `draft`, `posted` and `cancelled`. The dispatch step tries to set the status to `in_transit`, and the receive step tries to set `received`, so both are rejected.

Confirmed by inspecting the table: the check constraint is `status = ANY ('draft','posted','cancelled')`, while the `dispatch_stock_transfer`, `post_stock_transfer` and `cancel_stock_transfer` functions already exist and expect the new statuses.

## Fix

One migration:

- Migrate any existing `posted` rows to `received`.
- Replace `stock_transfers_status_chk` with one allowing `draft | in_transit | received | cancelled`.

No UI or function changes needed — dispatch, receive and cancel already handle the new flow.

## Verification

After the migration, dispatch the existing draft transfer ST-0001 and confirm the status becomes In Transit and its vehicle shows as In Transit, then receive it and confirm the vehicle lands at the destination branch as Available.
