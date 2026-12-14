# Create invoices from the allocation, not from a blank form

## What I found

- The allocation for **AKASH** (unit `02c4f1d8…`, status `allocated`) exists, but it has **no customer record linked** (`customer_id` is empty) — the name is only stored as text on the allocation.
- The **New invoice** button on the Invoices page opens a completely blank form. It has no vehicle-unit or allocation field at all, so nothing can prefill: no customer name, no frame/engine, no executive. Anything saved there also ends up with **no vehicle unit linked**, which breaks the "one unit, one invoice" rule the app enforces everywhere else.
- The customer search box only searches the **customer master list**. "AKASH" alone is not a customer there (only `AKASH MURUGANANTHAM` and `AKASH GOVINDARAJ` are), so typing the allocation name finds nothing.

So the name did not appear because a fresh invoice is not connected to the allocation in any way.

## Changes

### 1. New invoice starts from an allocation

The **New invoice** button on the Invoices page will first show a searchable list of **open allocations** (search by customer, frame, engine, or allocation number). Picking one opens the existing "Convert allocation to invoice" dialog, which already carries over customer, phone, dealer/branch, executive, frame and engine, and links the unit.

Allocations already invoiced, cancelled, or without a unit are not offered.

### 2. No more unlinked invoices

The blank invoice form is kept only for **editing** an existing invoice. Creating an invoice without an allocated unit is no longer possible, so every invoice keeps its frame/engine and one-unit-one-invoice guarantee.

### 3. Link the customer record while invoicing

In the convert dialog, when the allocation has no customer record (the AKASH case), the billing box will offer to **search and link an existing customer** or **create a new customer record** from the billing name and phone, and write that link back onto the allocation too. Repeat/invoiced customers stay behind the existing tick.

## Technical notes

- New `SelectAllocationForInvoiceDialog` in `src/components/sales/`: reads `sales_allocations` for the workspace, excludes `status in (invoiced, cancelled)` and rows with `vehicle_unit_id is null`, applies the current dealer/branch/executive scope, and returns an `AllocationForInvoice`.
- `src/routes/c.$slug/sales.invoices.tsx`: replace the CrudPage create action with this picker → `ConvertAllocationToInvoiceDialog`; keep the CrudPage form for row editing only.
- `src/components/sales/BillingCustomerFields.tsx`: add a "Create customer record" action next to the existing search, using the billing name/phone; on save, also set `customer_id` on the source allocation (and its booking when present).
- No schema change.
