# Retail Units — stage filter and stage KPIs

Retail Units lists every unit that has left stock. It currently shows five loosely related tiles and no way to see where each unit sits in the after-sale workflow. This change turns the page into a stage tracker for the Invoice → Insurance → Registration flow.

## Stage of each unit

Each retail unit is placed in exactly one stage, based on the furthest step reached:

- **Invoiced** — has an invoice, no insurance yet
- **Insured** — has an insurance record, not registered yet
- **Registered** — has a registration marked Registered

Units with no invoice at all are shown as **Not invoiced** so nothing is silently hidden.

A stage filter row sits above the table: All · Invoiced · Insured · Registered (each chip showing its count). Selecting one filters the table. A **Stage** column is added to the table showing the coloured stage badge, and it is sortable.

## Top dashboard

The five tiles are replaced by three, all respecting the dealer/branch/model/colour/search filters already on the page:

1. **Total invoiced** — count of invoiced retail units (the denominator for the two below)
2. **Insurance pending** — invoiced units with no insurance record, shown as a count plus "x% done" completion against total invoiced
3. **Registration pending** — invoiced units not yet registered, shown as a count plus "x% done" against total invoiced

Each pending tile shows a small progress bar so completion is readable at a glance, and is treated as a "lower is better" metric.

## Technical notes

- `src/routes/c.$slug/sales.retail.tsx` only; no schema or backend changes.
- Add a paged read of `sales_insurances` (`id, invoice_id, vehicle_unit_id, chassis_no, status, policy_number, insurance_date`) scoped by `workspace_id`, mirroring the existing invoice/registration queries.
- Build `insuranceByUnit`: key on `vehicle_unit_id`, falling back to `invoice_id` via the existing `invoiceByUnit` map, and finally on normalised `chassis_no`/frame — the same tolerant matching already used for registrations. Cancelled insurance rows do not count.
- Registration stage reuses the existing `regByFrame` map (only `normalizeRegistrationStatus(...) === "registered"` counts).
- Derive `stageOf(unit)` returning `"none" | "invoiced" | "insured" | "registered"`; use it for the chips, the new column, the sorter key, and the stage filter (kept in local state alongside the other non-URL filters).
- KPI maths: `totalInvoiced = rows with an invoice`; `insurancePending = totalInvoiced - insuredOrBeyond`; `registrationPending = totalInvoiced - registered`; percentages guard against divide-by-zero.
