# Invoices reorder + filters, and one Registration stage

## 1. Invoices page columns (left to right)

1. **Date** — invoice date
2. **Number** — invoice number
3. **Customer** — name only (no call button; the customer is already booked)
4. **Vehicle** — model / variant / colour of the invoiced unit
5. **Frame / Engine no.** — both in a single column, frame on top, engine below
6. **Payment** — unchanged (purchase type, financier, credit status)
7. **Executive** — shown only to manager and above (same rule as Bookings and Allocations)
8. **Status**
9. **Convert** — Insurance button; once an active insurance exists it becomes the Register button (existing behaviour kept)
10. **Actions** — edit / delete as today

The separate "Dealer / Branch" column is dropped since dealer and branch become filters. Sorting stays available on the relevant columns.

## 2. Invoices toolbar

Above the table, matching the Allocations page:

- **Search** across customer name, phone, invoice number, frame and engine number
- **Dealer** filter, then **Branch** filter (branches narrow to the chosen dealer)
- **Executive** filter, listing only executives of the chosen dealer / branch
- Existing **Status** and "Show moved on" controls stay

All filters respect each user's data scope: executives see their own records, managers / general managers their dealer and branch, senior managers everything.

## 3. Insurance and Registration become one sub menu

- The Sales menu keeps a single **Registration** entry; the separate **Insurance** tile and sidebar link are removed.
- That page lists the insurance records (policy, agency, cover dates, customer, vehicle, frame / engine) — the stage a customer sits in after invoicing.
- Each row gets a **Convert to registration** action, opening the existing registration dialog pre-filled from the insurance record.
- Once a registration is completed, the record leaves this list and the unit shows under **Retail Units**, so nothing is duplicated across stages.
- Registration records themselves stay viewable from the same page through a "Registered" toggle, so history is not lost.

## Technical notes

- `src/routes/c.$slug/sales.invoices.tsx`: extend the `vehicle_units` query with model / variant / colour ids (plus the text fallbacks) for the Vehicle cell; reuse `useSalesEmployees` and `isOwnScope` for the Executive column; put search + dealer / branch / executive filters into the `toolbar` prop and apply them in `transformRows` with `scopedFilter`.
- `src/routes/c.$slug/sales.insurance.tsx` becomes the merged stage page (renamed in the menu to "Registration"), gaining the convert-to-registration action from `ConvertInvoiceToRegistrationDialog`'s pattern; `sales.registrations.tsx` stays as the record source behind the "Registered" toggle.
- `src/routes/c.$slug/sales.index.tsx` and `src/lib/nav.ts`: drop the standalone Insurance tile / link; the Registration entry keeps requiring `sales.registrations.view`, and insurance permissions still gate the insurance actions.
- Existing routes stay in place so bookmarked URLs keep working; no database or permission changes.
