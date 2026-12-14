# Load full data sets instead of stopping at 1,000 rows

The backend returns at most 1,000 rows per request no matter what limit the app asks for, so `limit(5000)` silently returns only the first 1,000 and totals come out short. The fix is to fetch in pages of 1,000 behind the scenes and stitch them together, so screens can safely work with 5,000+ rows.

## What changes

1. Shared paged-read helper (`src/lib/paged-query.ts`)
   - `fetchAllRows(builderFn, { max })` runs sequential `.range()` pages of 1,000 with a stable `.order("id")` until a short page returns or the cap (default 5,000, configurable) is reached.
   - Works with any table and any filter chain, so every caller keeps its own filters.

2. Replace every capped read with the helper
   - Stock Dashboard (`stocks.dashboard.tsx`)
   - Aged Stock (`stocks.aged.tsx`)
   - Current Stock, used by both Stocks and Sales stock search (`components/stocks/CurrentStockView.tsx`)
   - Sales Dashboard (`sales.dashboard.tsx`) — bookings, allocations, invoices, registrations, leads, units, employees
   - Dashboard queries (`lib/dashboard.queries.ts`) — reuse the shared helper in place of the local `fetchUnits`, and page the registrations/invoices reads too
   - Purchases data (`purchases.data.tsx`), Sales Invoices, Sales Allocations
   - Stock Sync and Supplier Import dialogs
   - Smart Assistant server route (`routes/api/assistant.ts`) so its stock and sales answers cover all rows

3. Keep it fast
   - Pages fetch sequentially with an early exit, so a workspace under 1,000 rows still makes exactly one request.
   - Selects stay column-scoped (no `select *`), so the extra pages stay light.

## Verification after the change

- Balu Honda and Akshara totals on Stock Dashboard, Current Stock and Aged Stock match direct database counts.
- Sales Dashboard funnel and daily trend counts match the database for a full-month range.
- Assistant stock answers report the same totals as the Stock Dashboard.

## Technical notes

- Root cause is the PostgREST `max-rows` server setting, which caps a single response at 1,000 rows and returns no error when truncating — that is why the current `limit(5000)` calls look successful.
- Ordering by `id` is required for stable paging; without a deterministic sort, pages can repeat or skip rows.
- The helper carries an absolute page-count guard so a runaway loop can never fire unbounded requests.
