# Registration Reconciliation & update

A fourth option on the Upload page, next to Stock, Retail and Insurance: upload the RTO report, see where the app's registration records differ, tick the rows you want, and apply.

## The sample file

`RTO_REPORT.xlsx` — one sheet, 333 bikes: invoice date & number, executive, customer, mobile, frame, model, colour, financier, branch, REG DATE, VEHICLE NO, RTO location, RC status columns, and an UPDATE column (REG / UNREG).

## How rows are matched

1. Frame number against the vehicle on the invoice (main match).
2. Invoice number as a backup when the frame is blank.

## What the report shows

- **Registered, not in app** — file has reg no + date, app has no registration. Applying creates it (reg date, vehicle no, RTO office from LOCATION, status Registered, linked to invoice, chassis/engine from the vehicle).
- **Pending, not in app** — file says UNREG / no number. Applying creates a registration with status Applied.
- **Reg number differs** / **Reg date differs** / **RTO office differs** — applying updates the app to the file value.
- **Now registered** — app shows Applied, file has a number. Applying marks it Registered with the number and date.
- **No matching sale** — frame not invoiced in the app for that dealer. Review only.
- **In app, not in file** — live registrations for the file's period not in the report. Review only; nothing is cancelled.

Tick boxes with select-all per group, confirmation before applying, Excel download of the comparison. Nothing is written until Apply. Registration figures refresh straight after applying.

## Where it lives

New "Registration Reconciliation" card on the Upload page (registration-manage permission), opening a page with the same three steps: pick dealer, upload file, tick and apply.

## Technical notes

- New `src/lib/registration-recon.ts` (header aliases, day-first dates via `parseRetailDate`, reg-no normalisation ignoring spaces, pure `reconcileRegistrations()`), with unit tests — mirrors `insurance-recon.ts`.
- New route `src/routes/c.$slug/uploads_.registration.tsx` modelled on `uploads_.insurance.tsx`, writing to `sales_registrations`; invalidates registration caches.
- Card in `uploads.tsx`; permission in `nav.ts` under `sales.registrations.manage`. No schema changes.
