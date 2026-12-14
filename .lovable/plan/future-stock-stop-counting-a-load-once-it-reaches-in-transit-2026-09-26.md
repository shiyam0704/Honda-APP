# Future stock: stop counting a load once it reaches In Transit

## Rule
- A load plan counts as future stock only while none of its vehicles have arrived in In Transit (or stock).
- As soon as any vehicle with that load reference appears from the In Transit upload, the whole load drops out of future stock. Its vehicles are then counted under In Transit / On Hand only, so nothing is counted twice.
- Loads not yet in transit keep counting their full planned units.

## Effect on current numbers
- Of the 11 remaining loads (21 Sep onward), load **2609-4T3-03419** already has 40 vehicles in transit, so it will drop out of future stock (40 units less).
- All other 10 loads have nothing in transit yet and stay fully counted.

## Where it shows
- Future Stock page, Load Plans progress, Purchase Action Board "Future purchase" and demand forecast all use the same figure, so all update together.
- Load Plans list shows a status tag per load: "Planned" or "In transit".

## Technical details
- `fetchLoadPlanProgress` in `src/lib/load-plan-progress.ts`: after loading plans, query `vehicle_units` (workspace, `hmsi_load_ref in plan numbers`, distinct refs). Exclude plans whose `number` is found; for kept lines `pending = planned`, `dispatched = 0`.
- Match on exact load reference (trimmed, upper-case). No database changes.
- Add a unit test for the exclusion.
