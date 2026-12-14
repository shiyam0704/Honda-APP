# Free the Ramadoss unit back into stock as damaged

## Current state

- The retail invoice TN14000226V02099 (19-Aug, RAMADOSS SUBRAMANIAN) is **no longer in the system** — it was removed since I first checked. Nothing left to cancel on the invoice side.
- Its vehicle is still marked sold: frame **ME4JK442GTW057898**, DIO 125 STD 3D EMBLEM-OBD2B, Pearl Deep Ground Gr — status Sold / Sold, sold date 19-Aug, customer name "RAMADOSS SUBRAMANIAN", executive Stella Mary V. So it is missing from available stock.
- Meanwhile a new confirmed booking for RAMADOSS (21-Aug) is attached to a **different** unit, frame ME4JK442GTW058002 (allocated). That one stays as is.

## What I'll do

1. Return frame **ME4JK442GTW057898** to stock at its current branch: status and physical status back to Available, clear sold date, sold branch, retail customer name and booking fields.
2. Mark it **Damaged** with a damage note so the branch sees why it is back in stock.
3. Leave the new booking and its allocated unit (ME4JK442GTW058002) untouched.
4. Re-check the branch stock count afterwards so the unit shows in Stock Search with the red "Damaged" badge.

I'll use "Invoice cancelled — vehicle returned damaged" as the damage note unless you give me the exact wording you want.

## Technical notes

Data-only update on `public.vehicle_units` for that single id: `vehicle_status`/`physical_status` = 'Available', `sold_date`, `sold_location_id`, `customer_name`, `booking_status`, `booking_date` cleared, `condition_status` = 'Damaged', `damage_note` set. No schema or app-code change.
