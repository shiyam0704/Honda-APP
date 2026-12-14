# Fix the "No date" unit and check its stock visibility

## 1. Set the manufacturing date

Frame ME4JK442GTW057898 (DIO 125 OBD2B, BH / MAINLOCATION, Available, condition Damaged) gets manufacturing date 30-07-2026. That removes the "No date" slice from the dashboard Age distribution — the unit then ages from 30-Jul-2026.

## 2. Why it may not show in Stock Search

Checked the stock search data path: it loads all workspace units and only hides sold/invoiced ones. This unit is Available, not invoiced, and has proper model / variant / colour links, so nothing in the code hides it. What stands out is its branch: it sits at the placeholder branch code MAINLOCATION under BH, not at a real working branch (Thanjavur Main, Ayyampettai, etc.). If you were filtering by a real branch, the unit would be filtered out of view.

Plan:
1. Confirm with a quick check whether MAINLOCATION appears in the BH branch dropdown at all.
2. If MAINLOCATION is a leftover placeholder, move this unit to its correct physical branch so it shows under normal branch filters. Tell me which branch it is actually parked in (my default assumption: Thanjavur Main).
3. Re-check the unit in Stock Search after the move.

No code or schema changes — this is a data correction on one vehicle unit.
