# Dispatched transfers count at the destination, not the source

Today, dispatching a transfer only flips the vehicle's status to In Transit — its dealer and branch stay at the source. That is why frame ME4JH010HSD001422 (Akshara to Balu) still counts in Akshara stock.

## New behaviour

```text
Draft            unit at Akshara branch, Available
Dispatch    ->   unit belongs to Balu, no branch yet, In Transit
Receive     ->   unit at the Balu destination branch, Available
Cancel      ->   unit returns to the Akshara source branch, Available
```

- On **Dispatch**, the vehicle immediately moves to the destination dealer with no branch, so it leaves Akshara's stock and appears in Balu's In Transit (same treatment as purchase in-transit units).
- On **Receive**, the branch and received date are set and status goes back to Available.
- On **Cancel** from In Transit, the vehicle goes back to the source dealer and branch as Available (unchanged behaviour).
- Applies to every future transfer, and the one already-dispatched unit is corrected as part of this change.

## Technical notes

- Update `dispatch_stock_transfer(_id)`: for each item with a `vehicle_unit_id`, also set `dealer_id = t.to_dealer_id` and `location_id = NULL` alongside the existing `vehicle_status`/`physical_status = 'In Transit'`.
- `post_stock_transfer(_id)` (receive) already sets destination dealer/branch and Available; keep the ledger/`stocks` movement there so quantity postings still happen once, at receive.
- `cancel_stock_transfer(_id)` already restores `from_dealer_id`/`from_location_id` — no change needed.
- Data fix: set unit ME4JH010HSD001422 to the Balu dealer with `location_id = NULL`, status In Transit, matching the new rule.
- No UI change required: the branch filter's "In Transit" entry keys off `location_id IS NULL`, and the dealer filter uses `dealer_id`, so the unit lands in Balu's In Transit view automatically.
