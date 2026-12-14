import { pagedSelect, selectByIds, selectMany, selectOne } from "../queryService";
import { deleteById, insertMany, insertOne, updateById, updateWhere } from "../mutations";
import {
  columnsForTable,
  TABLE_COLUMNS,
  type DbClient,
  type OrderSpec,
  type QueryFilter,
} from "../types/database.types";

export type SalesTableName =
  | "customers"
  | "financiers"
  | "hypothecations"
  | "insurance_agencies"
  | "leads"
  | "lead_enquiries"
  | "lead_enquiry_imports"
  | "sales_bookings"
  | "sales_allocations"
  | "sales_invoices"
  | "sales_insurances"
  | "sales_registrations";

export const ARCHIVABLE_SALES_TABLES = new Set<string>([
  "sales_bookings",
  "sales_allocations",
  "sales_invoices",
  "sales_insurances",
  "sales_registrations",
]);

export async function listSalesRowsPaged<T = Record<string, unknown>>(
  table: SalesTableName,
  workspaceId: string,
  opts?: {
    columns?: string;
    filters?: QueryFilter[];
    includeArchived?: boolean;
    orderBy?: OrderSpec | OrderSpec[];
    label?: string;
    client?: DbClient;
  },
) {
  const filters: QueryFilter[] = [{ op: "eq", column: "workspace_id", value: workspaceId }];
  if (!opts?.includeArchived && ARCHIVABLE_SALES_TABLES.has(table)) {
    filters.push({ op: "is", column: "archived_at", value: null });
  }
  if (opts?.filters?.length) filters.push(...opts.filters);
  return pagedSelect<T>({
    table,
    columns: opts?.columns ?? columnsForTable(table),
    filters,
    orderBy: opts?.orderBy ?? { column: "id", ascending: true },
    label: opts?.label ?? table,
    client: opts?.client,
  });
}

export async function listSalesRows<T = Record<string, unknown>>(
  table: SalesTableName,
  workspaceId: string,
  opts?: {
    columns?: string;
    filters?: QueryFilter[];
    includeArchived?: boolean;
    orderBy?: OrderSpec | OrderSpec[];
    limit?: number;
    client?: DbClient;
  },
) {
  const filters: QueryFilter[] = [{ op: "eq", column: "workspace_id", value: workspaceId }];
  if (!opts?.includeArchived && ARCHIVABLE_SALES_TABLES.has(table)) {
    filters.push({ op: "is", column: "archived_at", value: null });
  }
  if (opts?.filters?.length) filters.push(...opts.filters);
  return selectMany<T>({
    table,
    columns: opts?.columns ?? columnsForTable(table),
    filters,
    orderBy: opts?.orderBy,
    limit: opts?.limit,
    client: opts?.client,
  });
}

export async function getSalesRowOne<T = Record<string, unknown>>(
  table: SalesTableName,
  filters: QueryFilter[],
  columns?: string,
) {
  return selectOne<T>({
    table,
    columns: columns ?? columnsForTable(table),
    filters,
  });
}

export async function listSalesRowsByIds<T = Record<string, unknown>>(
  table: SalesTableName,
  workspaceId: string,
  column: string,
  ids: readonly string[],
  columns?: string,
  extraFilters?: QueryFilter[],
) {
  return selectByIds<T>({
    table,
    columns: columns ?? columnsForTable(table),
    column,
    ids,
    filters: [{ op: "eq", column: "workspace_id", value: workspaceId }, ...(extraFilters ?? [])],
  });
}

export async function createSalesRow<T = Record<string, unknown>>(
  table: SalesTableName,
  values: Record<string, unknown>,
  returning?: string,
) {
  return insertOne<T>({ table, values, returning });
}

export async function createSalesRowsBatch(
  table: SalesTableName,
  rows: Record<string, unknown>[],
  chunkSize = 250,
) {
  return insertMany({ table, rows, chunkSize });
}

export async function updateSalesRow(
  table: SalesTableName,
  id: string,
  patch: Record<string, unknown>,
  workspaceId?: string,
) {
  return updateById({ table, id, patch, workspaceId });
}

export async function updateSalesRowsWhere(
  table: SalesTableName,
  filters: QueryFilter[],
  patch: Record<string, unknown>,
) {
  return updateWhere({ table, filters, patch });
}

export async function deleteSalesRow(
  table: SalesTableName,
  id: string,
  workspaceId?: string,
) {
  return deleteById({ table, id, workspaceId });
}

export async function listFinanceMasters(workspaceId: string) {
  const [financiers, hypothecations] = await Promise.all([
    selectMany<{ id: string; name: string }>({
      table: "financiers",
      columns: "id, name",
      filters: [
        { op: "eq", column: "workspace_id", value: workspaceId },
        { op: "eq", column: "active", value: true },
      ],
      orderBy: { column: "name", ascending: true },
    }),
    selectMany<{ id: string; name: string }>({
      table: "hypothecations",
      columns: "id, name",
      filters: [
        { op: "eq", column: "workspace_id", value: workspaceId },
        { op: "eq", column: "active", value: true },
      ],
      orderBy: { column: "name", ascending: true },
    }),
  ]);
  return {
    financiers: financiers.data ?? [],
    hypothecations: hypothecations.data ?? [],
  };
}

export async function listInsuranceAgencies(workspaceId: string) {
  return selectMany<{ id: string; name: string }>({
    table: "insurance_agencies",
    columns: "id, name",
    filters: [
      { op: "eq", column: "workspace_id", value: workspaceId },
      { op: "eq", column: "active", value: true },
    ],
    orderBy: { column: "name", ascending: true },
  });
}

export async function listCustomers<T = Record<string, unknown>>(
  workspaceId: string,
  columns: string = TABLE_COLUMNS.customers,
) {
  return pagedSelect<T>({
    table: "customers",
    columns,
    filters: [{ op: "eq", column: "workspace_id", value: workspaceId }],
    orderBy: { column: "name", ascending: true },
    label: "customers",
  });
}
