# Correct stock colours to match the 15-09 file

## Re-checked result

I compared all 546 frames in the file against Balu Honda's stock, in three
passes covering every row. **35 bikes carry a different colour in the app than
in the file.** One of them is only a short-form name, so **34 need correcting**.

- ACTIVA STD-OBD2B — 30 frames
- ACTIVA 125 DISC OBD2B — 3 frames (ME4JK430HTW571767, HTW562373, HTW562332)
- ME4JK363CSG000960 — file says "P S BLUE", app says "PEARL SIREN BLUE-A":
  same colour, left untouched.

Three of the 34 are allocated to a customer (ME4JK364FTG017556,
ME4JK364FTG023916, ME4JK364FTG023923). Only their colour changes — allocation,
booking and customer stay exactly as they are.

## What will change

Each of the 34 bikes gets the colour printed in the file: the colour name shown
on the unit, plus its link to the colour list so every colour-wise count,
Current Stock group and stock search filter agrees with the file.

The colour list holds each of these names twice (once per model family), so the
link is picked from the same colour group the bike's model already uses — never
from another model's group.

## Expected result

Balu Honda's colour totals then match the file exactly:

```text
Decent Blue Metallic   35
Mat Axis Gray Metall   91
Pearl Deep Ground Gr   11
Pearl Precious White   51
Pearl Siren Blue-A    118  (+ 1 stored as the short form)
Rebel Red Metallic 2   28
```

Total stock stays 546 units.

## Technical notes

- One data update on `vehicle_units` keyed by `frame_number`, setting
  `colour_name` and `colour_id`; `colour_id` resolved by joining `colours` on
  name within the `colour_group_id` of the unit's current colour row.
- No schema change and no code change — the import rules already prefer the
  file's colour for future uploads.
- Afterwards I re-run the per-colour totals for Balu and confirm they equal the
  file's counts, and confirm the three allocated units still show their
  allocation.
