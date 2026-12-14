# Balu Honda stock: file vs app (03-09-2026)

Compared `OPENING_STOCK-03-09-2026-2.xlsx` (650 frames: 610 received + 40 in transit) with Balu Honda stock in the app (651 units: 613 on floor + 38 in transit).

The headline gap is only 1 unit because the differences cancel out: 6 units exist only in the app, 5 file frames were already retailed today, 6 − 5 = +1.

Branches match perfectly — zero location mismatches on the 645 common frames.


## The differences (13 frames)

**1. Two frames in transit in the file, but already on the floor in the app (2)**
- `ME4JK420HTG065578` — app: allocated, no branch
- `ME4JK420HTG065589` — app: available, no branch

**2. Five frames in the file that the app shows as Sold today, 03-Sep-2026 (5)**
- `ME4JK362CTG149190`, `ME4JH010DTD069949`, `ME4JK422HTG059810`, `ME4JK420HTW015556`, `ME4JC85MGTG172472`

These are today's retails; the file is an opening-stock snapshot taken before them, so this is expected and needs no change.

**3. Six frames in app stock that are not in the file (6) — to be written off**
- `ME4JK371JSG012491` (Sengipatti)
- `ME4JK430FTG265752` (Thanjavur)
- `ME4JK441GSW007049` (Thanjavur)
- `ME4MC56EDTA012284` (Thanjavur)
- `ME4MC56ELSA010128` (Thanjavur)
- `ME4MC56ELSA010139` (Thanjavur) — currently allocated with a live draft booking

## Note on data quality

21 Balu units store status in lowercase (`available` / `allocated`) instead of the standard `Available` / `Allocated`. App screens read status case-insensitively so counts are correct, but the values are inconsistent.

## Correction to apply

Data-only, no code changes:
1. **Write off the 6 app-only frames**: set them out of stock (status `Written Off`), clear branch/customer/executive stamps, and cancel the allocation and draft booking on `ME4MC56ELSA010139` so it no longer blocks the customer. They stop appearing in stock search, current stock and all stock KPIs. Audit triggers record each change.
2. Set `ME4JK420HTG065578` and `ME4JK420HTG065589` back to In Transit (clear branch/received date) to match the file.
3. Leave the 5 sold-today frames as Sold.
4. Normalise the 21 lowercase status values to the standard casing.

After this Balu shows **645 units in stock: 605 on the floor + 40 in transit**, exactly matching the file's 650 frames minus the 5 retailed today.

## Technical notes

- Updates on `vehicle_units` (`vehicle_status`, `physical_status`, `location_id`, `received_date`, `customer_name`, `exe_*`), plus `sales_allocations.status` and `sales_bookings.status` for the allocated frame.
- Verification re-runs the frame-level comparison against the file and confirms zero mismatches.
