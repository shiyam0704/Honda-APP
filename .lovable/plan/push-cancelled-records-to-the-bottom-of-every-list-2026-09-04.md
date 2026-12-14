# Push cancelled records to the bottom of every list

Cancelled bookings, allocations, invoices, insurance and registrations currently sit mixed in with live records. They should always appear at the bottom of the list, after all live records, while still being visible and searchable.

## Behaviour

- Live records first (in the current sort order), cancelled/void records last (also in the current sort order).
- Applies whichever column the user sorts by — cancelled rows stay grouped at the bottom.
- Cancelled invoices also include voided ones; drafts are NOT treated as cancelled and stay in the live group.
- No records are hidden, no filters change, no counts change.

## Where it applies

- Bookings, Invoices, Insurance, Registrations (shared list component)
- Allocations and Retail (their own tables)

## Technical notes

- `src/components/app/CrudPage.tsx` already supports a `stableGroup` prop that reorders rows after sorting. Add a default: when no `stableGroup` is given and the row has a `status` field, group by `isLiveRecord(status) ? 0 : 1` using the existing helper in `src/lib/record-status.ts`.
- `src/routes/c.$slug/sales.allocations.tsx` and `sales.retail.tsx` build their own `sorter.sortRows(...)` output; wrap that result with the same cancelled-last grouping (small shared helper, e.g. `cancelledLast(rows)` in `src/lib/record-status.ts`).
- Cancelled rows keep their existing muted row styling; optionally add a subtle muted class where none exists.
- No database or query changes.

## Default sort: newest first

- All sales lists (Bookings, Allocations, Invoices, Insurance, Registrations, Retail, Customers) default to newest-first on the document date (invoice_date / insurance_date / registration_date / booking_date / allocation date), with created_at as the tiebreaker.
- The user can still click any column header to re-sort; the default only applies until they do.
- Cancelled-last grouping still wraps around whatever sort is active.
- Technically: give `useTableSort` an optional initial sort (key + direction) and pass a descending date column as the default in each sales list; where rows are fetched, keep the query order descending on the document date too.
