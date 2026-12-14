import { pagedSelect, selectByIds, selectMany, selectOne } from "../queryService";
import {
  batchRun,
  callRpc,
  deleteById,
  deleteByIds,
  deleteWhere,
  insertMany,
  insertOne,
  updateById,
  upsertMany,
} from "../mutations";
import {
  columnsForTable,
  TABLE_COLUMNS,
  type DbClient,
  type OrderSpec,
  type QueryFilter,
} from "../types/database.types";

/**
 * Business rule: keep load plans dispatched on or after 21 September 2026.
 * Older plans are excluded so dealer-specific future stock remains consistent.
 */
export const RETAINED_LOAD_PLAN_START = "2026-09-21";

export async function listRetainedLoadPlansWithItems<T = Record<string, unknown>>(
  workspaceId: string,
  client?: DbClient,
) {
  return pagedSelect<T>({
    table: "load_plans",
    columns:
      "id, number, dealer_id, status, planned_date, load_plan_items(quantity, vehicle_model_id, vehicle_variant_id, colour_id, model_name, variant_name, colour_name, option_code)",
    filters: [
      { op: "eq", column: "workspace_id", value: workspaceId },
      { op: "gte", column: "planned_date", value: RETAINED_LOAD_PLAN_START },
      { op: "neq", column: "status", value: "cancelled" },
    ],
    orderBy: { column: "id", ascending: true },
    label: "load_plans",
    client,
  });
}

/**
 * Checks which load refs have already arrived as vehicle units.
 * Uses chunked `.in()` rather than `.limit(5000)` so PostgREST's 1000-row cap never drops refs.
 */
export async function listArrivedLoadRefs(workspaceId: string, refs: readonly string[]) {
  return selectByIds<{ hmsi_load_ref: string | null }>({
    table: "vehicle_units",
    columns: "hmsi_load_ref",
    column: "hmsi_load_ref",
    ids: refs,
    filters: [{ op: "eq", column: "workspace_id", value: workspaceId }],
  });
}

export async function listLoadPlans<T = Record<string, unknown>>(
  workspaceId: string,
  opts?: { columns?: string; filters?: QueryFilter[]; orderBy?: OrderSpec; client?: DbClient },
) {
  return selectMany<T>({
    table: "load_plans",
    columns: opts?.columns ?? TABLE_COLUMNS.load_plans,
    filters: [{ op: "eq", column: "workspace_id", value: workspaceId }, ...(opts?.filters ?? [])],
    orderBy: opts?.orderBy ?? { column: "created_at", ascending: false },
    client: opts?.client,
  });
}

export async function deleteLoadPlansByIds(workspaceId: string, ids: readonly string[]) {
  if (!ids.length) return { ok: true, data: null, error: null };
  const delItems = await deleteByIds({
    table: "load_plan_items",
    column: "load_plan_id",
    ids,
  });
  if (!delItems.ok) return delItems;
  return deleteByIds({ table: "load_plans", ids, workspaceId });
}

/**
 * Concurrently upserts imported load plans (bounded concurrency) instead of sequential awaits.
 */
export async function syncLoadPlanHeaders(
  plans: { existingId?: string; values: Record<string, unknown>; patch: Record<string, unknown> }[],
  concurrency = 8,
): Promise<string[]> {
  return batchRun(
    plans,
    async (p) => {
      if (p.existingId) {
        const res = await updateById({ table: "load_plans", id: p.existingId, patch: p.patch });
        if (!res.ok) throw new Error(res.error?.message ?? "Failed to update load plan");
        return p.existingId;
      }
      const res = await insertOne<{ id: string }>({
        table: "load_plans",
        values: p.values,
        returning: "id",
      });
      if (!res.ok || !res.data?.id) throw new Error(res.error?.message ?? "Failed to create load plan");
      return res.data.id;
    },
    concurrency,
  );
}

export async function replaceLoadPlanItemsForPlans(
  planIds: readonly string[],
  items: Record<string, unknown>[],
) {
  const del = await deleteByIds({ table: "load_plan_items", column: "load_plan_id", ids: planIds });
  if (!del.ok) return del;
  if (!items.length) return { ok: true, data: [], error: null };
  return insertMany({ table: "load_plan_items", rows: items, chunkSize: 200 });
}

// -------- Generic Purchase Document Operations (Explicit Columns, Zero SELECT *) --------

export async function listPurchaseDocs<T = Record<string, unknown>>(
  table: string,
  workspaceId: string,
  opts?: { columns?: string; filters?: QueryFilter[]; orderBy?: OrderSpec },
) {
  return selectMany<T>({
    table,
    columns: opts?.columns ?? columnsForTable(table),
    filters: [{ op: "eq", column: "workspace_id", value: workspaceId }, ...(opts?.filters ?? [])],
    orderBy: opts?.orderBy ?? { column: "created_at", ascending: false },
  });
}

export async function getPurchaseDocById<T = Record<string, unknown>>(
  table: string,
  id: string,
  columns?: string,
) {
  return selectOne<T>({
    table,
    columns: columns ?? columnsForTable(table),
    filters: [{ op: "eq", column: "id", value: id }],
    maybeSingle: false,
  });
}

export async function listPurchaseDocItems<T = Record<string, unknown>>(
  itemsTable: string,
  itemsFk: string,
  docId: string,
  columns?: string,
) {
  return selectMany<T>({
    table: itemsTable,
    columns: columns ?? columnsForTable(itemsTable),
    filters: [{ op: "eq", column: itemsFk, value: docId }],
  });
}

export async function createPurchaseDoc(table: string, values: Record<string, unknown>) {
  return insertOne<{ id: string }>({ table, values, returning: "id" });
}

export async function updatePurchaseDoc(table: string, id: string, patch: Record<string, unknown>) {
  return updateById({ table, id, patch });
}

export async function deletePurchaseDoc(table: string, id: string) {
  return deleteById({ table, id });
}

export async function replacePurchaseDocItems(
  itemsTable: string,
  itemsFk: string,
  docId: string,
  rows: Record<string, unknown>[],
) {
  const del = await deleteWhere({
    table: itemsTable,
    filters: [{ op: "eq", column: itemsFk, value: docId }],
  });
  if (!del.ok) return del;
  if (!rows.length) return { ok: true, data: [], error: null };
  return insertMany({ table: itemsTable, rows });
}

export async function listPurchaseNumberConfig<T = Record<string, unknown>>(workspaceId: string) {
  return selectMany<T>({
    table: "purchase_number_config",
    columns: TABLE_COLUMNS.purchase_number_config,
    filters: [{ op: "eq", column: "workspace_id", value: workspaceId }],
  });
}

export async function listPurchaseApprovalConfig<T = Record<string, unknown>>(workspaceId: string) {
  return selectMany<T>({
    table: "purchase_approval_config",
    columns: TABLE_COLUMNS.purchase_approval_config,
    filters: [{ op: "eq", column: "workspace_id", value: workspaceId }],
  });
}

export async function upsertPurchaseNumberConfig(rows: Record<string, unknown> | Record<string, unknown>[]) {
  return upsertMany({ table: "purchase_number_config", rows });
}

export async function upsertPurchaseApprovalConfig(rows: Record<string, unknown> | Record<string, unknown>[]) {
  return upsertMany({ table: "purchase_approval_config", rows });
}

export async function nextPurchaseNumberRpc(
  workspaceId: string,
  dealerId: string | null,
  docType: string,
) {
  return callRpc<string>({
    fn: "next_purchase_number",
    params: { _ws: workspaceId, _dealer: dealerId, _doc_type: docType },
  });
}
