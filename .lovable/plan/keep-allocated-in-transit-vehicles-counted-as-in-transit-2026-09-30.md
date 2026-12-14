# Keep allocated In Transit vehicles counted as In Transit

## Goal
Allocating a vehicle that hasn't been received yet should not move it into stock. It stays counted under **In Transit** (and appears in the In Transit list) until it is received at a branch. It is still marked as allocated, so nobody else can pick it.

## Changes
1. **Counting rule (everywhere):** a vehicle with no received branch that is allocated counts as In Transit, not as stock or Allocated floor stock. Once it's received at a branch, it counts as Allocated stock.
   - This applies to Current Stock, Stock Dashboard, the main dashboard, and Purchases → In Transit.
2. **Purchases → In Transit list:** also show allocated vehicles that haven't been received yet, with an "Allocated" tag and the customer. Receiving them into a branch works as usual.
3. **Receiving an allocated in-transit vehicle:** keep it allocated (don't reset it to Available). From then on it counts as Allocated stock at that branch.
4. **Cancelling an allocation:** no change. The vehicle goes back to In Transit if it hasn't been received, or to Available if it has.
5. **Existing data:** vehicles that are allocated but not yet received will immediately show under In Transit. No data changes are needed.

## Validation
- 40 in transit, allocate 1: In Transit still shows 40 and stock doesn't go up.
- Receive that vehicle: In Transit shows 39, and the vehicle shows as Allocated stock at the branch.
- Cancel the allocation before receipt: In Transit still shows 40 and the vehicle is free again.

## Technical details
- `unitBucket` in `src/lib/stock-fields.ts` receives `location_id`. The rule `isAllocated && !location_id` → `"transit"`. Pages that call it pass `location_id`. Stock dashboard branch filters use the bucket instead of `isInTransit(vehicle_status)`.
- The In Transit page query becomes `location_id is null` and (status contains transit or status = allocated).
- The receive mutation keeps `vehicle_status = allocated` for allocated rows and sets `Available` for everything else.
- Tests for the new bucket rule go in the existing stock-fields/allocation tests.
