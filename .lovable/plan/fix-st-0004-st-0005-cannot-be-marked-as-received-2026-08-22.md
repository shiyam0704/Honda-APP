# Fix: ST-0004 / ST-0005 cannot be marked as received

## What's happening

Both transfers are `in_transit`, each carrying exactly one vehicle (with a frame/engine unit attached). When you click Receive, the database routine tries to do two things:

1. Move the vehicle unit to the destination branch (correct behaviour).
2. Also decrement a *quantity-based* stock row for the same product at the source branch.

Step 2 fails: there is no quantity row for those products at the source branches (verified — the source stock rows don't exist for either transfer). The routine subtracts 1, lands at -1, and aborts with an "Insufficient stock at source" error, so nothing gets saved and the transfer stays In Transit.

This affects every unit-based transfer, not just these two — vehicle inventory in this app is tracked per unit in the vehicle register, not in the quantity stock table.

## The fix

Update the `post_stock_transfer` routine so that:

- Transfer lines that carry a vehicle unit are handled unit-only: move the unit to the destination dealer/branch, set it Available, stamp the received date, and write the in/out ledger entries for traceability — no quantity-stock arithmetic.
- Only lines without a vehicle unit (loose parts/accessories) touch the quantity stock table, keeping the existing insufficient-stock guard for those.
- Keep the existing status checks (draft/in-transit only, source must differ from destination).

Also make `post_stock_transfer`, `dispatch_stock_transfer` and `cancel_stock_transfer` run as security-definer with a fixed search path, so managers with transfer permission don't hit row-level errors when writing ledger rows — matching how the in-transit import already works.

After the change, verify by receiving ST-0004 and ST-0005 and confirming both units show at the destination branch as Available in Stock Search.

## Technical notes

- Migration rewriting `public.post_stock_transfer(uuid)`: branch on `it.vehicle_unit_id IS NOT NULL` before the `stocks` upsert block; retain ledger inserts in both branches.
- Add `SECURITY DEFINER SET search_path = public` to the three transfer routines; grants for `authenticated` stay unchanged.
- No frontend changes required — `src/routes/c.$slug/stocks.transfers.tsx` already surfaces the RPC error and invalidates stock queries on success.
