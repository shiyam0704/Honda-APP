# Balu Honda — September retail sync (report dated 02-09-2026)

The uploaded report lists 24 Balu retails for 01–02 Sep. The app currently shows 22 for those dates. Comparison of every row against the database found five concrete gaps.

## What will be corrected

1. **Three retails sitting on the wrong date** (they were moved to 31-Aug in an earlier cleanup, but the official report dates them 01-Sep):
   - TN14BB0226V00361 — SENTHILKUMAR RUTHIRAPATHY (frame ME4JC94EHTG779429)
   - TN14BB0226V00362 — MOHAMED SATHIK JAMALUDEEN (frame ME4JK361ETG403338)
   - TN14BA0226V00235 — VENNILA RAJA (frame ME4JK421GTW013489)
   Invoice date and the unit sold date both move to 2026-09-01.

2. **Two wrong invoice numbers** (app has a temporary "S" series):
   - TN14000226S02036 (SUBBAIYA A, frame ME4KC407HTG377130) becomes TN14000226V02289
   - TN14000226S02046 (MOHAMED YASITH M, frame ME4KC407HTG377115) becomes TN14000226V02299

3. **Two invoices with no executive assigned** — set from the report:
   - TN14000226V02287 (SHAHUL HAMEED) to ABIRAMI P
   - TN14000226V02288 (VINOTHINI) to RAGUNATH R

4. **Two units still not marked sold** although their invoice is live:
   - ME4KC407HTA250195 (invoice V02287) is still Available
   - ME4JK364GTG035797 (invoice V02288) is still Allocated
   Both become Sold with sold date 2026-09-02, and their open allocation/booking is closed.

5. **Payment type and financier** on the 24 report rows are aligned to the report values where they differ (cash/finance and financier name).

## Extra invoice to remove

TN14BA0226V00234 (ravichandran, frame ME4JC85MGTD170097, dated 02-Sep) does not appear in the report and will be deleted. Its unit is released back to stock (status Available, sold date and sold location cleared, executive stamp removed) and any linked allocation/booking is rolled back.

## After the update

Balu September retails: 6 on 01-Sep and 18 on 02-Sep = 24, matching the report, with the executive-wise split matching the EXECUTIVE sheet (ABIRAMI 2, ARUNKUMAR C 1, ARUNKUMAR N K 1, LATHA N 4, LINGARAJ 1, PRATHIMANNAN 2, RAAJINI 5, RAGUNATH 2, RAJESH KANNAN 2, STALIN 2, SURESH KUMAR 1, THIRUNAVUKKARASU 1).

## Technical notes

Data-only changes through SQL updates on `sales_invoices`, `vehicle_units` (vehicle_status, sold_date, sold_location_id), and the related `sales_allocations` / `sales_bookings` rows. Existing audit triggers record every change. No schema or application-code changes; verification queries re-run the report comparison afterwards.
