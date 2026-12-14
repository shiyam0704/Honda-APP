# Move 6 Balu Honda executives to their branches

Reassign six Balu Honda sales executives from the main Thanjavur branch to their actual branches, and move the sales they made to the same branch.

## Branch mapping (from the image)

| Executive | Phone in image | New branch |
| --- | --- | --- |
| RAAJINI Miss | 70944 33664 | Balu Honda Peravurani |
| STALIN . | 73730 49999 | Balu Honda Ayyampettai |
| THIRUNAVUKKARASU P | 73730 17205 | Balu Honda Orathanadu |
| V.RAJASEKAR . | 91769 12190 | Balu Honda Thiruvaiyar |
| VENKATASEELAN . | 70944 33195 | Balu Honda Thirukattupalli |
| VENKATRAMAN G | 73730 17180 | Balu Honda Sengipatti |

All six branches already exist under the Balu Honda dealer, so no new locations are needed. All six employees are currently on Balu Honda Thanjavur.

## One thing to confirm

V.RAJASEKAR has no phone stored today, and the number in the image (91769 12190) is already saved on another employee, AJMAL IMRAN. Unless you say otherwise, I will set the branch for V.RAJASEKAR but leave phone numbers untouched for everyone, so nothing gets duplicated. The other five phone numbers already match what is stored.

## What gets updated

1. Employee records: branch changed to the mapped branch (dealer stays Balu Honda).
2. Their sales moved to that branch: 65 bookings, 65 allocations and 65 invoices linked to these six executives get their branch set to the executive's new branch. There are no registrations linked to them yet.
3. The 65 vehicle units they sold get their branch set to the same branch, so stock and sales dashboards report the sale under the right branch.

Counts per executive: RAAJINI 20, STALIN 12, V.RAJASEKAR 11, THIRUNAVUKKARASU 10, VENKATASEELAN 8, VENKATRAMAN 4.

## Technical notes

- Data-only change, no schema or code changes.
- `public.employees.location_id` updated per employee.
- `sales_bookings`, `sales_allocations`, `sales_invoices`: `location_id` set from `booked_by_employee_id`'s new branch (dealer_id unchanged).
- `vehicle_units.location_id` set for units where `exe_employee_id` is one of the six.
- Scope limited to workspace `honda`, dealer Balu Honda.
