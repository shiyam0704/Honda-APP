# Akshara (AH) stock vs the 23-09 file: colours, branches, spots

## What the check found

File: 181 bikes, all Received-OK. App: 181 AH bikes Available and 40 In Transit (272 Sold not counted).

- **Every file bike is in the app.** Nothing is missing.
- **Branch: all 181 match.** 166 at Mannargudi (DEFAULT LOCATION) and 15 at Koothanallur, same as the file.
- **Colour: all match except one, and that one is a naming difference only.** ME4JK363JSG006410: the file says "P S BLUE", the app says "PEARL SIREN BLUE-A". It is the same colour, so nothing changes. The colour link and the product on every bike also agree with the colour name.
- **Operational location: old typed text is left on 180 bikes.** The file's Inventory Location column only lists branch names, so every bike should be at the Default spot. The app still holds leftover text:
  - "DEFAULT LOCATION": 84
  - "Akshara Honda Mannargudi": 71 (3 of these bikes are actually at Koothanallur)
  - "KOOTHANALLUR": 11
  - "DEFAULT LOCATION TN600001 AKSHO LOC": 10
  - "MAINLOCATION" (a Balu Honda branch name): 2
  - "SHOWROOM DISPLAY": 1
  - Already blank: 2
- **40 In Transit bikes are not in the file.** This file only lists received bikes, so bikes still on the way are expected to be missing from it. They stay In Transit, with no change.

## What will change

1. Clear the spot on all 181 file bikes so they show **Default (same location)**. This removes the old branch-name text, including the wrong "Mannargudi" text on the 3 Koothanallur bikes and the "MAINLOCATION" text.
   - One exception: the bike marked "SHOWROOM DISPLAY" keeps that spot, because it is a real spot from your list and the file does not say otherwise. Tell me if it should go back to Default instead.
2. No change to branch, colour, status, or the 40 In Transit bikes.

## Expected result

Stock Search's Spot filter for Akshara shows every bike as Default, plus 1 Showroom Display. Branch and colour already match the file.

## Technical notes

- One data update on `vehicle_units` for AH dealer: set `inventory_location = NULL` where the frame is in the file's 181 frames and `inventory_location` is not a managed spot name (keeps "SHOWROOM DISPLAY", normalised to "Showroom Display").
- No schema or code change. Afterwards, re-run the comparison and confirm there are 0 spot differences.
