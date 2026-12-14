# Akshara final reconciliation — stock file + sales file (12 Aug)

## What the two files say

**Akshara_Stocks_12_august.csv** — 211 vehicles, all Received-OK / available.
**Akshara_Sales_12_august.csv** — 46 retail rows, invoice dates 01–11 Aug.

Checked frame by frame against the app:

- 36 of the 46 sales rows are **already imported** (customer, booking, allocation, invoice created earlier; 10 also registered). Nothing to redo for them.
- **10 sales rows are new** — and 9 of them are exactly the units I flagged as "extra stock" yesterday. That confirms your point: they are sold, not missing.
- The 10th flagged unit, **ME4JH010HSD001422** (CB125 HORNET, P BLACK, received 01-09-2025), does **not** appear in either file. It is genuinely old stock that dropped off the stock report — I will leave it as available stock and flag it for you to confirm.
- One of the new sales rows, **ME4JK423GTW012061** (DIO OBD2B), is still In Transit in the app, so it must be received before it can be invoiced.

## The 10 new retail rows to import

| Frame # | Model / Variant | Current status in app |
| --- | --- | --- |
| ME4HC155ATG129768 | SHINE 100 DX-OBD2B | Received-OK |
| ME4HC155CTG182856 | SHINE 100 DX-OBD2B | Received-OK |
| ME4JC85MFTG170144 | SHINE 125 DISC-OBD2B | Received-OK |
| ME4JK430GTG276207 | ACTIVA 125 DISC OBD2B | Received-OK |
| ME4JK440ETW075323 | DIO 125 STD-OBD2B | Received-OK |
| ME4KC407GTG373778 | UNICORN-OBD2B | Received-OK |
| ME4JC94FHTG134808 | SP125 DLX DC OBD2B | In Transit → receive first |
| ME4JC94FHTG134941 | SP125 DLX DC OBD2B | In Transit → receive first |
| ME4JC94FHTG135085 | SP125 DLX DC OBD2B | In Transit → receive first |
| ME4JK423GTW012061 | DIO STD-OBD2B | In Transit → receive first |

## Correction steps

1. **Receive arrived units from the stock file** — the 37 in-transit units the stock report shows as Received-OK: set status and physical status to Received-OK, branch from the file's Inventory Location (DEFAULT LOCATION → Akshara Honda Mannargudi, KOOTHANALLUR → Akshara Honda Koothanallur), plus MRN date, received date and HMSI load reference.
2. **Receive the 4 in-transit units that were sold** (3 SP125 + 1 DIO) using their invoice date as received date, so the sale chain is valid.
3. **Sync branch/location** for all 211 units in the stock file to the branch named in the report.
4. **Import the 10 new retail rows** — create or reuse the customer record (name, mobile, address, DOB, marriage date, gender, category), then create the full chain: Booking → Allocation → Invoice → Registration where a permanent/temporary registration number exists. Executive is taken from "Assigned To (DSE)", and finance/insurance/battery/booklet/key/area-incharge fields are carried across as they were for the earlier imports.
5. **Mark those 10 units Sold** with sold date, customer name and booking details, so they leave stock automatically.
6. **Leave ME4JH010HSD001422 as available stock** and report it to you separately.

## Expected result after the correction

- Akshara available stock: **211** units, 0 in transit — matching your stock report total.
  (Composition differs by two frames: the app will include ME4JH010HSD001422, which is not in your stock file, and exclude ME4JK423GTW012061, which is in the stock file but was invoiced on 11 Aug.)
- Akshara August retail: **46** invoices, all with customer, allocation and unit linkage.
- No duplicate bookings or invoices: existing 36 rows are matched by frame number and skipped.

## Technical notes

- Matching is by frame number only; no row is created if a unit or invoice already exists for that frame.
- Both CSVs are UTF-16 tab-separated; dates are DD/MM/YYYY.
- All writes are scoped to the Akshara dealer inside the workspace; Balu Honda data is untouched.
