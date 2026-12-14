# Sales → Allocation

Add a new Allocation sub-menu in Sales that ties a confirmed booking (model / variant / colour only) to a real physical vehicle unit with frame and engine numbers. Invoices and Registrations then always work from an allocated unit.

## Flow

```text
Lead  →  Booking            →  Allocation           →  Invoice        →  Registration
(model/variant/colour)         (frame + engine)        (unit-based)      (unit-based)
```

## What gets built

**New Allocation page** (`Sales → Allocation`)
- List of allocations: number, date, customer, booking number, model / variant / colour, frame no., engine no., dealer / branch, status.
- Filters: dealer, branch, status, search on customer / frame / engine.
- "New allocation" starts from a confirmed booking:
  1. Pick booking — customer, dealer, branch, model, variant, colour prefill and are read-only.
  2. Pick unit — only in-stock units at that dealer/branch matching the booking's model / variant / colour are listed, with frame and engine numbers shown. A "show all units" toggle relaxes the match when needed.
  3. Confirm — writes the allocation, stamps the unit onto the booking, and marks the unit allocated.
- Row actions: view unit page, de-allocate (releases the unit back to available), cancel.

**Unit locking**
- A unit already allocated (and not cancelled/released) cannot be picked again — it is filtered out and blocked server-side by a uniqueness rule.
- On allocation the unit's `vehicle_status` becomes `allocated`, so it drops out of Current Stock / Stock Search availability. De-allocating restores it to `available`.

**Invoice gate (strict)**
- The Booking → Invoice convert button is replaced by Booking → Allocate when the booking has no allocation.
- Invoices can only be created from an allocated booking; the Allocation row gets the "Invoice" convert action, prefilled with customer, unit, frame and engine.
- Manual invoice creation requires selecting an allocation; without one the form blocks with a clear message.
- Registration continues to come from the invoice and inherits frame / engine from the allocated unit.

**Frame / engine visibility**
- Allocation, Invoice and Registration lists and forms all show frame no. and engine no. (read-only, sourced from the allocated unit).
- Booking and Lead screens stay model / variant / colour only — unchanged.

**Permissions**
- New keys: `sales.allocations.view`, `sales.allocations.manage`, `sales.allocations.delete`, added to the Roles & Permissions catalog under Sales with sensible role defaults (manage for executive and above, view for staff).
- Sales index tile and mobile menu show Allocation only when permitted.

## Technical notes

- New table `public.sales_allocations`: workspace_id, number, allocation_date, booking_id, vehicle_unit_id, customer_name/phone, dealer_id, location_id, vehicle_model_id, vehicle_variant_id, colour_id, frame_number, engine_number (snapshot), status (`allocated` | `invoiced` | `cancelled`), notes, created_by, timestamps. GRANTs for authenticated + service_role, RLS scoped to workspace membership matching existing sales tables, plus `updated_at` trigger.
- Partial unique index on `vehicle_unit_id` where status <> 'cancelled' to prevent double allocation.
- `sales_invoices` gains `allocation_id` (nullable FK) so the invoice traces back to its allocation; existing invoices are unaffected.
- New route files `src/routes/c.$slug/sales.allocations.tsx` and a `ConvertAllocationToInvoiceDialog`, following the existing `CrudPage` + convert-dialog patterns.
- Sales index tiles, `src/lib/roles.ts` catalog, and the role-permission seed list updated for the new keys.
