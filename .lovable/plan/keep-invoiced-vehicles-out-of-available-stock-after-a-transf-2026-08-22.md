# Keep invoiced vehicles out of available stock after a transfer

## What is happening

ST-0001 and ST-0002 were marked received today. Both transfers carry a vehicle that was
already invoiced:

- ST-0001 — frame ME4JH010HSD001422, invoice TN14000226V02020 (14 Aug)
- ST-0002 — frame ME4JK430BTG197510, invoice TN14000226V02017 (14 Aug)

Receiving a transfer overwrites the vehicle status with "Available" without checking whether
the unit is already sold, so both bikes reappeared in available stock. A third unit,
ME4JK430FTG265855, is in the same state (invoiced but showing Available).

## The fix

1. **Block the overwrite.** When a transfer is dispatched, received or cancelled, a unit that
   has a live invoice keeps its Sold status — only its dealer/branch and received date move.
   A unit that is allocated but not yet invoiced keeps its allocated status the same way.
   Only genuinely free units are set back to Available.

2. **Guard at dispatch time.** Trying to dispatch an already invoiced unit will be rejected
   with a clear message ("This vehicle is already invoiced and cannot be transferred"), so the
   situation cannot be created again. Existing in-transit transfers are unaffected.

3. **Repair the three units.** Set ME4JH010HSD001422, ME4JK430BTG197510 and
   ME4JK430FTG265855 back to Sold at their current branch so they drop out of available stock
   and stay in retail units. The transfers themselves stay Received — the location change is
   kept.

## Technical notes

- Migration updating `post_stock_transfer`, `dispatch_stock_transfer` and
  `cancel_stock_transfer`: each vehicle-unit update becomes conditional on there being no
  non-cancelled row in `sales_invoices` / `sales_allocations` for that unit; status is left
  untouched in that case while `dealer_id`, `location_id` and `received_date` still update.
- `dispatch_stock_transfer` raises when an item's unit has an active invoice.
- Data fix applied with the insert tool: `UPDATE public.vehicle_units SET vehicle_status='Sold',
  physical_status='Sold'` for the three frame numbers.
- No UI changes needed — stock search already filters on unit status.
