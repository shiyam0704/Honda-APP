# Apply the uploaded Balu Honda files (stock + retails)

Frame-by-frame comparison of `AUGUST_MONTH_REPORT-7.xlsx` (580 retails, 1-30 Aug)
against the app is complete. Findings below are confirmed against the data.

## Retail corrections (21 rows)

### 1. Three retails missing in the app — will be created

| Invoice # | Date | Customer | Executive | Frame |
|---|---|---|---|---|
| TN14000226V02263 | 29 Aug | RAJASEKAR VIJAYAPANDIYAN | AJMAL IMRAN | ME4KC407HTA250186 (Unicorn) |
| TN14BA0226V00230 | 30 Aug | MOHAMED JAFRIN MOHAMED KANI | STALIN | ME4JK430HTG305317 (Activa 125 Disc) |
| TN14BB0226V00357 | 30 Aug | THANGARAJA M | RAAJINI | ME4JK442GTW055379 (Dio 125 Std 3D) |

All three vehicles exist in stock at the executive's own branch, so each invoice is
created with the portal number, date, customer, mobile, cash purchase type and
executive, and the unit moves to Sold. The Unicorn currently has an open allocation
(customer "RAJESH"); that allocation is closed as converted.

### 2. Six wrong invoice numbers — will be corrected

| Frame | Now in app | Portal |
|---|---|---|
| ME4JK420GTG060671 | RANJITHKUMAR BALASUBRAMANIYAN (customer name saved as the number) | TN14000226V02214 |
| ME4KC407GTG376142 | TN14000226S02002 | TN14000226V02251 |
| ME4JK362FTG190835 | (no number) | TN14000226V02247 |
| ME4JK440GTW088896 | TN14000226S01992 | TN14000226V02240 |
| ME4JK364HTG073039 | TN14000226S02006 | TN14000226V02257 |
| ME4JK364GTG035898 | TN14000226V02264 | TN14000226V02265 |

### 3. Twelve wrong invoice dates — will be corrected

Ten invoices raised on 27 Aug were entered as 28 Aug, and two raised on 28 Aug were
entered as 31 Aug. Dates are set to the portal dates; month totals do not change,
only the day-wise reports.

### Left alone (correct as-is)

- TN14000226V02223 (GEETHA, 27 Aug) is cancelled here and rightly excluded from retail.
- TN14000226V02269 (SANGEETHA.S, 31 Aug) is after the report's cut-off.

### Result after applying

August retails 1-30 Aug = **580**, matching the report exactly, with day-wise,
executive-wise and variant-wise counts in line.

## Stock

`OPENING_STOCK_31-08-2026.xlsx` is a pivot summary only — it has model/variant counts
but no frame numbers, so individual stock units cannot be matched from it.

Current position: app live stock 663 vs file 657. Selling the 3 units above brings the
app to **660**, leaving a 3-unit gap: Activa 125 Disc +2, Hornet 2.0 +3, Shine 125 Disc +1,
SP125 DC +1, SP125 Disk +1 in the app, against NX200 -2, Activa DLX -1, Dio 125 Smart 3D -1.

There is also a status-split difference: the file shows 118 In Transit / 539 received,
the app shows 40 In Transit / 623 received — the same vehicles, classified differently.

To fix those, upload the **detail** opening-stock export (one row per frame with
Physical Status and Location). Then the existing Stock Sync will flip statuses,
land transit units at the right branch and create anything missing, frame by frame.

## Technical notes

- Data-only change: `sales_invoices` (3 inserts, 18 updates), `vehicle_units`
  (3 units to Sold with sold dates), `sales_allocations` (1 closed).
- Matching key is the frame number throughout; nothing is deleted.
- No code changes.
