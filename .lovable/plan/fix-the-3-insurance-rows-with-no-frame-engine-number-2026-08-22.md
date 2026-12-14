# Fix the 3 insurance rows with no frame / engine number

## What I found

All three policies are linked to the right invoice and the right vehicle unit — only the frame and engine text stored on the insurance record itself was left blank when they were imported.

| Policy | Customer | Frame (from unit) | Engine (from unit) |
|---|---|---|---|
| 120122623750192484 (Reliance) | ANBALAGAN RAJENDRAN | ME4JK430HTG312355 | JK43EG0326915 |
| 451300/31/2027/PRTL/63739149 (Oriental) | RANJITH NEELAKANDAN | ME4KC407HTG377127 | KC40EG4376791 |
| 451300/31/2027/PRTL/63772900 (Oriental) | MANIKANDAN KUMAR | ME4KC407HTG377147 | KC40EG4376760 |

These are the only 3 blanks out of 331 insurance records.

## Fix

1. Backfill the frame and engine number on those 3 records from their linked vehicle unit (a one-off data update).
2. Make the Insurance list resilient going forward: when a record's frame/engine is blank but a vehicle unit is linked, show the unit's frame/engine instead of "—", so this cannot look empty again.

## Technical notes

- Migration: `UPDATE public.sales_insurances SET chassis_no = u.frame_number, engine_no = u.engine_number FROM public.vehicle_units u WHERE u.id = sales_insurances.vehicle_unit_id AND (nullif(trim(chassis_no),'') IS NULL OR nullif(trim(engine_no),'') IS NULL)`.
- `src/routes/c.$slug/sales.insurance.tsx` already loads a `vehicle_units` map (`unitById`); use it as a fallback in the "Vehicle Frame / Engine no." column and its sort value.
- No schema, permission or form changes.
