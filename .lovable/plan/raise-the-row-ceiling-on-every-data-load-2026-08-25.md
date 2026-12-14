# Raise the row ceiling on every data load

Today every list pages through the backend in blocks of 1,000 rows, but stops at an overall ceiling of 5,000 rows (a few heavy screens — main dashboard, stock assistant — already go to 20,000). Once a workspace grows past that ceiling, screens quietly show partial data with no warning.

## What changes

1. **One shared ceiling of 20,000 rows** for all paged reads, set in `src/lib/paged-query.ts` (`DEFAULT_MAX_ROWS` 5,000 → 20,000). Every screen that uses the shared loader inherits it: Leads, Lead Dashboard, Executive Performance, Invoices, Insurance, Registrations, Retail Units, Bookings, Allocations, Current Stock, Aged Stock, Stock Dashboard, Purchases, My Dashboard, Sales Dashboard, CRUD lists and exports.

2. **Remove the now-redundant per-call overrides** (`{ max: 20000 }`) so the ceiling lives in exactly one place and can be changed once in future.

3. **Add a truncation guard**: when a read actually hits the ceiling, the loader logs a clear warning naming the query instead of silently returning a short list. This turns a future "numbers look wrong" bug into an obvious signal.

4. **Keep the request size at 1,000 per page** — that is the backend's own hard cap per response and cannot be raised from the app; the loader simply fetches more pages.

## Cost of the change

Nothing gets slower for normal workspaces: paging stops as soon as a short page comes back, so a 400-row table still makes exactly one request. Only workspaces that genuinely have more than 5,000 rows in a table will make extra requests — and those are the ones currently showing wrong totals.

## Verification

- Compare Leads, Invoices and Stock totals on screen against direct database counts for the largest workspace.
- Confirm a small workspace still issues a single request per list (no added latency).

## Technical notes

- Change is centred on `src/lib/paged-query.ts`; call-site edits are limited to deleting the `{ max: 20000 }` option in `src/lib/dashboard.queries.ts` and `src/routes/api/assistant.ts`.
- The absolute page-count guard stays in place so a runaway loop can never fire unbounded requests.
- No database or schema changes.
