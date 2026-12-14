# Match Bookings and Allocation columns to Capture Leads

Bring both lists in line with the Capture Leads table style (vehicle details, customer with quick call, executive only for manager level and above).

## Bookings list

New column order:

```text
Number | Customer | Date | Vehicle | Executive* | Status | Allocation | Actions
```

- **Number** — booking number (or short id), sortable.
- **Customer** — name, mobile below with tap-to-call, plus the existing "moved on" hint.
- **Date** — booking date, sortable.
- **Vehicle** — model · variant with colour underneath, resolved from the vehicle catalog, sortable.
- **Executive*** — sales executive name (from `booked_by_employee_id`, falling back to `booked_by`); shown only for manager level and above, hidden for executive-scope users. Sortable.
- **Status** — inline dropdown, unchanged.
- **Allocation** — frame number / Allocate / Invoice buttons, unchanged.
- **Actions** — edit / delete, unchanged.

Removed: the standalone "Dealer / Branch" and "Lead" columns.

## Allocation list

New column order:

```text
Date | Customer | Vehicle | Frame no. | Engine no. | Executive* | Actions
```

- **Date** — allocation date, sortable.
- **Customer** — name with mobile below and quick call.
- **Vehicle** — model · variant with colour underneath, sortable.
- **Frame no. / Engine no.** — unchanged, sortable.
- **Executive*** — allocation's sales executive, manager level and above only.
- **Actions** — Unit link, Invoice, Change unit, De-allocate, Cancel (unchanged).

Removed: the standalone "Number" and "Dealer / Branch" columns; the allocation number moves under the customer name as small mono text. Status stays visible as a small pill next to the customer/date so nothing is lost.

## Technical notes

- Files: `src/routes/c.$slug/sales.bookings.tsx`, `src/routes/c.$slug/sales.allocations.tsx`.
- Reuse `useVehicleCatalog` for model/variant/colour lookup maps and `useSalesEmployees` for the executive name map, same as `sales.leads.tsx`.
- Gate the Executive column with `isOwnScope(userScope)` from `@/lib/scope`, matching the Capture Leads pattern.
- Allocations rows already carry `vehicle_model_id`, `vehicle_variant_id`, `colour_id`; extend the local `Allocation` interface to include them (the query already selects `*`).
- Bookings only store `vehicle_variant_id` / `colour_id`; derive the model from the variant.
- Keep sorting via the existing `useTableSort` / `sortValue` keys and leave filters and mutations untouched.
