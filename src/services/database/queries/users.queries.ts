import { selectMany, selectOne } from "../queryService";
import { batchRun, deleteById, insertMany, insertOne, updateById } from "../mutations";
import { TABLE_COLUMNS, type DbClient, type QueryFilter } from "../types/database.types";

export async function listEmployees<T = Record<string, unknown>>(
  workspaceId: string,
  opts?: {
    columns?: string;
    activeOnly?: boolean;
    dealerId?: string;
    locationId?: string;
    client?: DbClient;
  },
) {
  const filters: QueryFilter[] = [{ op: "eq", column: "workspace_id", value: workspaceId }];
  if (opts?.activeOnly) filters.push({ op: "eq", column: "active", value: true });
  if (opts?.dealerId) filters.push({ op: "eq", column: "dealer_id", value: opts.dealerId });
  if (opts?.locationId) filters.push({ op: "eq", column: "location_id", value: opts.locationId });
  return selectMany<T>({
    table: "employees",
    columns: opts?.columns ?? TABLE_COLUMNS.employees,
    filters,
    orderBy: { column: "name", ascending: true },
    client: opts?.client,
  });
}

export async function findEmployeeByEmail<T = Record<string, unknown>>(
  workspaceId: string,
  email: string,
  columns = "id, name, designation, dealer_id, location_id",
  client?: DbClient,
) {
  return selectOne<T>({
    table: "employees",
    columns,
    filters: [
      { op: "eq", column: "workspace_id", value: workspaceId },
      { op: "ilike", column: "email", value: email },
    ],
    client,
  });
}

export async function createEmployee(values: Record<string, unknown>, client?: DbClient) {
  return insertOne<{ id: string }>({ table: "employees", values, returning: "id", client });
}

export async function createEmployeesBatch(rows: Record<string, unknown>[], client?: DbClient) {
  return insertMany<{ id: string }>({ table: "employees", rows, returning: "id", chunkSize: 100, client });
}

export async function updateEmployee(
  id: string,
  patch: Record<string, unknown>,
  client?: DbClient,
  workspaceId?: string,
) {
  return updateById<{ id: string }>({ table: "employees", id, patch, workspaceId, returning: "id", client });
}

export async function batchUpdateEmployees(
  updates: { id: string; patch: Record<string, unknown> }[],
  client?: DbClient,
  workspaceId?: string,
) {
  return batchRun(
    updates,
    async (u) => {
      const res = await updateById<{ id: string }>({
        table: "employees",
        id: u.id,
        patch: u.patch,
        workspaceId,
        returning: "id",
        client,
      });
      if (!res.ok || !res.data?.id) throw new Error(res.error?.message ?? "Failed to update employee");
      return res;
    },
    8,
  );
}

export async function deleteEmployee(id: string, client?: DbClient) {
  return deleteById({ table: "employees", id, client });
}

export async function listDepartments<T = Record<string, unknown>>(
  workspaceId: string,
  columns: string = TABLE_COLUMNS.departments,
  client?: DbClient,
) {
  return selectMany<T>({
    table: "departments",
    columns,
    filters: [{ op: "eq", column: "workspace_id", value: workspaceId }],
    orderBy: { column: "name", ascending: true },
    client,
  });
}

export async function createDepartment(values: Record<string, unknown>, client?: DbClient) {
  return insertOne<{ id: string }>({ table: "departments", values, returning: "id", client });
}
