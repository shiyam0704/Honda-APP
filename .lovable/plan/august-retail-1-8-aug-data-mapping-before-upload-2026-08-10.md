# August retail (1–8 Aug) — data mapping before upload

The uploaded `AUGUST_MONTH_RETAIL_REPORT.csv` is a UTF-16, tab-separated HMSI retail export: **154 retail rows**, 69 columns, all for dealer **BALU AUTOS** (= Balu Honda), invoice dates 1/8 to 8/8/2026. Every row is a completed retail: it has a booking ref, an invoice number, a frame + engine, and a DSE.

## What the file checks tell us

- **43 of 154 frames** exist in our stock today (40 under Balu Honda). The other **111 were sold before the 06-08 opening-stock file was taken**, so they are not in the system at all — they must be created as sold units from this file, otherwise August sales will show only a quarter of reality.
- **18 salespeople (DSE)** appear in the file; the workspace currently has **1 employee** ("Test Emp"), so none of them can be linked yet.
- No branch/location column exists in this file — retails are dealer-level only.
- Only 32 rows carry a permanent registration number, so most rows stop at invoice stage.

## Mapping: file column → Sales sub-menu

### Bookings (from Booking Ref # / Booking Date)
Booking Ref #, Booking Date, customer first/last name, mobile, model name, model variant, colour, frame, engine, Assigned To (DSE) → booked-by employee, Purchase Type (Cash/Finance) → mode of payment, Enquiry/Customer Category, Requesting Dealer → Balu Honda.

### Allocations (unit-level link)
Frame #, Engine No, Model Code, MTOC, Key No, Battery Number, colour, customer name/phone, DSE — one allocation per row linking booking to the physical unit.

### Invoices
Invoice #, Invoice Date, Reference No, customer, frame/engine, HSN Code, Emission Norms, Quick Invoice Flag, Booklet Number, PDSA Given, Riding Trainer Experienced, Payment Date, DSE.

### Registrations
Permanent Reg No (32 rows), temporary reg (empty in this file), Hypothecation, Financier — only for rows that have a reg number.

### Stock (vehicle units)
Sold date = invoice date, booking status/sub-status, customer name, executive name, key no, battery no, MTOC, HSN, emission norms, model code. 111 missing frames get created as already-sold units so stock and sales reconcile.

## Data in the file we currently have nowhere (the gaps you asked about)

| From file | Today | Proposal |
|---|---|---|
| Customer Date of Birth (49 rows) | not stored | store on customer record — birthday campaigns |
| Date Of Marriage (49 rows) | not stored | store on customer record — anniversary campaigns |
| Gender | not stored | store on customer record |
| Address Line 1/2, City, State, Zip, Country | not stored | full address on customer record |
| Temporary address block | not stored | second address on customer record |
| Relative Name + Relation (S/O, W/O) | not stored | store on customer record |
| Customer Category / Enquiry Category | not stored | store on customer record |
| Purchase Type (Cash / Finance) | booking has mode of payment | map straight in |
| Financier + Hypothecation (88 rows) | not stored | store on invoice |
| Battery Number, Key No | key no on unit only | battery number added to unit |
| Booklet Number, PDSA Given, Riding Trainer Experienced | not stored | invoice-level delivery checklist flags |
| Insurance name / start / end | not stored | fields added, empty in this file |
| Area Incharge, Division Area, Network Name | not stored | store on invoice for reporting |
| Settled Amount / Invoice Balance Amount | intentionally removed (no finance data) | **skipped** |
| Data Mask, User Profile Created | internal HMSI flags | skipped |

### Recommendation: a Customers master
Birthday, marriage date, gender, address, relation and category all belong to the *customer*, not to one invoice. Right now every sales record repeats the customer name and phone as free text. The clean fix is a **Customers** record keyed on mobile number, with bookings/invoices/registrations pointing at it — this then powers birthday/anniversary lists in Marketing.

## Plan of work — this round is mapping + Customers master only

**Now (this build)**
1. **Customers master**: new `customers` table (name, mobile, email, gender, date of birth, marriage date, relative name + relation, category, permanent and temporary address, city/state/zip, dealer, workspace), keyed on mobile per workspace, with workspace-scoped access.
2. **Link fields**: `customer_id` added to bookings, allocations, invoices and registrations (nullable, so nothing existing breaks).
3. **Extra fields to hold the rest of the mapping**: invoices get financier, hypothecation, purchase type, reference no, booklet number, PDSA given, riding trainer, area incharge, division area, insurance name/start/end; vehicle units get battery number. Salesperson stays as free text (`exe_name`) for now — no employee linking yet.
4. **UI**: a Customers page under Sales to view/edit customer records, and the new fields shown on the booking/invoice/registration forms and detail pages.

**Later (separate steps, on your go-ahead)**
- Create the 18 salespeople as employees and back-link every booking/invoice to them.
- Build the retail-report importer and load the 154 August rows (creating the 111 missing sold units).


## Technical notes

- File is UTF-16LE, tab-delimited despite the `.csv` extension; the parser must decode as utf-16 and split on tabs, not commas.
- Dates are `D/M/YYYY H:mm` — parse as day-first.
- Idempotency key: Invoice # (unique per row); re-uploading the same file updates instead of duplicating.
- Customer key: mobile number within a workspace.
- No monetary columns are imported, keeping the finance-free rule intact.
