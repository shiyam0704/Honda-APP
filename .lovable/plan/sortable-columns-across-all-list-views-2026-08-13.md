# Sortable columns across all list views

Add click-to-sort headers to every table in the app, on the columns where sorting makes sense (text, numbers, dates, status), and leave action/photo columns unsorted.

## Behaviour

- Sortable headers show a subtle arrow icon. Click cycles: ascending -> descending -> back to the page's default order.
- Only one column sorts at a time; the active header shows a filled arrow.
- Sorting works on the rows currently shown, so it combines with existing search/filters and does not reset them.
- Text sorts A-Z case-insensitively, numbers numerically, dates chronologically, and blank values always sink to the bottom.
- Employees keep their rule: inactive staff stay at the bottom regardless of sort.
- Sort choice is per page and resets on navigation (not stored in the URL).

## Pages covered

Staff directory, Products, Current Stock / Stock Search list view, Aged Stock, Stock Transfers, Sales Leads, Allocations, Retail, Purchase documents, Leads details, Leads upload history, platform workspaces, and every page built on the shared CRUD list (so all simple master pages get it for free).

## Technical notes

- `src/components/app/DataTable.tsx` gains an optional richer column type: `{ label, sortKey?, align? }` alongside the existing `string[]` form, plus `sort` / `onSortChange` props. Passing plain strings keeps current behaviour, so nothing breaks.
- New hook `src/hooks/use-table-sort.ts` exposes `{ sort, setSort, sortRows }`; `sortRows` applies a comparator map supplied per page (`Record<sortKey, (row) => string | number | null>`), handling null-sinking and direction.
- `src/components/app/CrudPage.tsx` accepts `sortAccessors` on each `CrudColumn` (optional `sortKey` + `sortValue`), wires the hook internally, and applies sorting after `transformRows` so page-level grouping rules (e.g. inactive-last) can wrap it.
- Each list page defines its accessor map next to its column definitions; no query or schema changes, sorting is client-side over already-fetched rows.
