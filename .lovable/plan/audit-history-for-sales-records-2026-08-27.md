# Audit History for Sales Records

Today the app keeps no history: when an invoice, insurance or registration record is added, edited or deleted, nothing records who did it or what changed. That is why the duplicate invoice TN14000226V02099 and the branch fix on TN14000226V02154 left no trace. This adds an always-on audit trail plus a page to read it.

## What gets recorded

Every add, change and removal on:
- Invoices (`sales_invoices`) — including branch/dealer moves, status changes, linked vehicle unit changes
- Insurance entries (`sales_insurances`)
- Registration entries (`sales_registrations`)

Each entry stores: date/time, action (Added / Changed / Removed), record type, invoice or record number, customer, the exact fields that changed (before → after), and the signed-in user who caused it. Records changed by automated flows (conversion from allocation, stage rollback, data corrections) are tagged with the reason so the source is clear.

## Audit History page

New page under Sales: **Audit history**, visible to Admin, Senior Manager and General Manager only.

- Reverse-chronological list: When | Who | Action | Type | Record | What changed
- Filters: date range, record type, action, dealer/branch, and free-text search on invoice number / customer / user
- Row expands to show a clean field-by-field before → after list
- Sortable columns and CSV export, matching existing list pages

## Backfilling the known corrections

The recent manual fixes are inserted as historical audit entries so the page tells the full story:
- TN14000226V02099 (RAMADOSS SUBRAMANIAN) — removed as a duplicate, unit ME4JK442GTW057898 returned to Available
- TN14000226V02154 (RAVICHANDRAN) — branch set to Balu Honda Thanjavur
- Recently added invoices for Akshara and Balu that were inserted during data sync

Older activity before this change cannot be reconstructed and will not appear.

## Technical notes

- New table `public.audit_events` (workspace_id, table_name, record_id, record_number, customer_name, dealer_id, location_id, action, changed_fields jsonb, actor_user_id, actor_label, reason, created_at). Grants: SELECT to authenticated, ALL to service_role. RLS: read only for workspace members whose role permits it; writes only from triggers.
- Generic `SECURITY DEFINER` trigger function `public.log_audit_event()` attached AFTER INSERT/UPDATE/DELETE on the three tables. On UPDATE it diffs old vs new row and stores only the differing keys, skipping `updated_at`.
- Actor resolved from `auth.uid()` plus the employee/profile name; NULL actor is labelled "System / data sync".
- New permission key `audit.view` (currently in `RETIRED_PERMISSIONS` — it is reinstated in `src/lib/roles.ts`), granted by default to admin, senior_manager, general_manager.
- New route `src/routes/c.$slug/sales.audit.tsx` behind `AccessGuard`, nav entry in `src/lib/nav.ts`, data fetched with `fetchAllRows` paging like other list pages.
- Backfill rows inserted as a one-off data statement with `reason = 'Manual data correction'`.
