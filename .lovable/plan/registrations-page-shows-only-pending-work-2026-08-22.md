# Registrations page shows only pending work

## What changes

1. **Registrations list hides completed records.** Rows with status **Registered** drop off the list, so the page becomes a working queue of Applied / Plate Issued / Cancelled only. A small "Show completed" toggle in the toolbar lets you bring them back when you need to look one up, and the count chip reflects what's visible.

2. **Completed registrations live in Retail Units.** The Retail Units table gets a **Reg No** column showing the permanent registration number for units whose registration is Registered (blank when not yet registered), plus a KPI tile "Registered" with the count for the current filter selection. The number is sortable and searchable along with frame/engine/customer.

Nothing is deleted — a record marked Registered simply moves from the pending queue to the retail view.

## Technical notes

- `src/components/sales/RegistrationsList.tsx`: add local `showCompleted` state; pass `transformRows` to `CrudPage` filtering out `normalizeRegistrationStatus(r.status) === "registered"` unless the toggle is on; render the toggle in the existing `toolbar` slot (keeping any toolbar passed by the parent route).
- `src/routes/c.$slug/sales.retail.tsx`: add a query for `sales_registrations` (`id, chassis_no, permanent_reg_no, status, customer_name`) via `fetchAllRows`, build a `Map` keyed by normalized frame number, and use it for a new "Reg No" column (only when status normalizes to `registered`), a new sort key, inclusion in the `q` search string, and a "Registered" KPI tile.
