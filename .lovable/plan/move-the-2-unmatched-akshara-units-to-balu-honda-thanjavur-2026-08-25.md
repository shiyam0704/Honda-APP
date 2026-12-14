# Move the 2 unmatched Akshara units to Balu Honda Thanjavur

The two Akshara Honda units that are Available in the app but absent from the August stock file are:

| Frame | Engine | Model | Variant | Colour |
| --- | --- | --- | --- | --- |
| ME4MC56ELSA010139 | MC56EA3017076 | HORNET 2.0 OBD2B | HORNET 2.0-OBD2B | ATHLETIC BLUE METALLIC |
| ME4HC155ATG119007 | HC15EG3119315 | SHINE 100 DX OBD2B | SHINE 100 DX-OBD2B | GREY |

Both are currently sitting at Akshara Honda Mannargudi and were not refreshed by the August stock sync, which is what marks them as unaccounted.

## What changes

- Both units move to dealer **Balu Honda**, branch **Balu Honda Thanjavur** (MAINLOCATION).
- They stay **Available** — no status change, no sale, no deletion.
- After this, Akshara Honda shows 178 available units matching the file, and Balu Honda Thanjavur gains 2 units.

## Technical notes

- Data-only change: update `vehicle_units.dealer_id` to `e20b4c07…` (Balu Honda) and `location_id` to `f9974624…` (Balu Honda Thanjavur) for the two frame numbers above.
- No stock transfer document is created — this is a correction, not a dispatch/receive flow. Say so if you'd rather it go through a proper Stock Transfer record instead.
- No schema or code changes.
