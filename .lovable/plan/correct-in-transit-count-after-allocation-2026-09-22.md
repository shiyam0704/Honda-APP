# Correct In Transit count after allocation

## Goal
When an exact In Transit vehicle is allocated, remove it from every In Transit count immediately. For example, 40 In Transit vehicles minus 1 allocated vehicle displays 39, without requiring “Mark as Stock.”

## Confirmed cause
Allocation already changes the selected vehicle’s operational status from `In Transit` to `allocated`, so the stored status should exclude it. However, allocation refreshes only general sales/vehicle lists, while the Current Stock, Stock Dashboard, and main dashboard use separate cached totals. Those totals can therefore remain at 40 until a later stock action refreshes them.

The database also currently has four allocated vehicles whose older physical-status field still says In Transit. Operational counts use the current vehicle status, but this stale secondary value should be synchronized to prevent inconsistent displays and future logic.

## Changes
1. After allocation or allocation transfer, refresh all stock views and dashboard totals that depend on vehicle status.
2. Treat `vehicle_status = allocated` as allocated stock everywhere, never In Transit, even when the vehicle has not yet been physically received.
3. Synchronize the allocated vehicle’s secondary physical status so it cannot continue appearing as In Transit in any secondary display or reconciliation path.
4. When an allocation is cancelled or moved away from a vehicle:
   - restore `In Transit` when that vehicle still has no received branch;
   - restore `Available` when it has already been received at a branch.
5. Apply the same restoration rule to the previous vehicle when changing an allocation from one frame to another.
6. Correct the four currently allocated vehicles carrying the stale In Transit secondary status.

## Validation
- Allocate one of 40 In Transit vehicles and confirm all visible In Transit totals immediately show 39.
- Confirm the selected frame appears as Allocated and no longer appears in the In Transit list.
- Cancel that allocation before receipt and confirm the frame returns to In Transit and the total returns to 40.
- Allocate a received vehicle and confirm cancellation returns it to Available, not In Transit.
- Change an allocation between frames and confirm both old and new frame counts/statuses are correct.
- Verify Current Stock, Stock Dashboard, main dashboard, and Purchases → In Transit agree without a manual refresh.

## Technical details
This requires allocation status/update logic, query refresh coverage, a small data correction for the four affected records, and focused automated tests. No new table or column is needed.
