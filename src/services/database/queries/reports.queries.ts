import { pagedSelect, selectMany } from "../queryService";
import { deleteById, insertOne, updateById } from "../mutations";
import { ARCHIVABLE_SALES_TABLES } from "./sales.queries";
import { columnsForTable, type DbClient, type OrderSpec, type QueryFilter } from "../types/database.types";

/**
 * Unified auto-paginated reader for `CrudPage` using explicit column projections
 * (never `SELECT *`), excluding archived rows on archivable sales tables.
 */
export async function fetchWorkspaceCrudRows<T = Record<string, unknown>>(
  table: string,
  workspaceId: string,
  opts?: { columns?: string; extraFilters?: QueryFilter[]; client?: DbClient },
) {
  const filters: QueryFilter[] = [{ op: "eq", column: "workspace_id", value: workspaceId }];
  if (ARCHIVABLE_SALES_TABLES.has(table)) {
    filters.push({ op: "is", column: "archived_at", value: null });
  }
  if (opts?.extraFilters?.length) filters.push(...opts.extraFilters);

  return pagedSelect<T>({
    table,
    columns: opts?.columns ?? columnsForTable(table),
    filters,
    orderBy: { column: "created_at", ascending: false },
    label: table,
    client: opts?.client,
  });
}

export async function saveWorkspaceCrudRow(
  table: string,
  payload: Record<string, unknown>,
  editingId?: string | null,
) {
  if (editingId) {
    return updateById({ table, id: editingId, patch: payload });
  }
  return insertOne<{ id: string }>({ table, values: payload, returning: "id" });
}

export async function deleteWorkspaceCrudRow(table: string, id: string) {
  return deleteById({ table, id });
}

/** Unified auto-paginated report/analytics table query. */
export async function fetchReportRowsPaged<T = Record<string, unknown>>(opts: {
  table: string;
  workspaceId: string;
  columns: string;
  filters?: QueryFilter[];
  orderBy?: OrderSpec | OrderSpec[];
  label?: string;
  client?: DbClient;
}) {
  return pagedSelect<T>({
    table: opts.table,
    columns: opts.columns,
    filters: [{ op: "eq", column: "workspace_id", value: opts.workspaceId }, ...(opts.filters ?? [])],
    orderBy: opts.orderBy ?? { column: "id", ascending: true },
    label: opts.label ?? opts.table,
    client: opts.client,
  });
}

/** Unified bounded report/lookup query. */
export async function fetchReportRows<T = Record<string, unknown>>(opts: {
  table: string;
  workspaceId: string;
  columns: string;
  filters?: QueryFilter[];
  orderBy?: OrderSpec | OrderSpec[];
  limit?: number;
  client?: DbClient;
}) {
  return selectMany<T>({
    table: opts.table,
    columns: opts.columns,
    filters: [{ op: "eq", column: "workspace_id", value: opts.workspaceId }, ...(opts.filters ?? [])],
    orderBy: opts.orderBy,
    limit: opts.limit,
    client: opts.client,
  });
}
