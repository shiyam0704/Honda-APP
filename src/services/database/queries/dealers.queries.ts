import { selectByIds, selectMany } from "../queryService";
import { deleteById, insertOne, updateById } from "../mutations";
import { TABLE_COLUMNS, type DbClient, type QueryFilter } from "../types/database.types";

export async function listLocations<T = Record<string, unknown>>(
  workspaceId: string,
  opts?: {
    columns?: string;
    kind?: "dealer" | "branch";
    activeOnly?: boolean;
    client?: DbClient;
  },
) {
  const filters: QueryFilter[] = [{ op: "eq", column: "workspace_id", value: workspaceId }];
  if (opts?.kind) filters.push({ op: "eq", column: "kind", value: opts.kind });
  if (opts?.activeOnly) filters.push({ op: "eq", column: "active", value: true });
  return selectMany<T>({
    table: "locations",
    columns: opts?.columns ?? TABLE_COLUMNS.locations,
    filters,
    orderBy: { column: "name", ascending: true },
    client: opts?.client,
  });
}

export async function listLocationsByIds<T = { id: string; name: string }>(
  workspaceId: string,
  ids: readonly string[],
  columns = "id, name",
  client?: DbClient,
) {
  return selectByIds<T>({
    table: "locations",
    columns,
    column: "id",
    ids,
    filters: [{ op: "eq", column: "workspace_id", value: workspaceId }],
    client,
  });
}

export async function createLocation(values: Record<string, unknown>, client?: DbClient) {
  return insertOne({ table: "locations", values, returning: "id", client });
}

export async function updateLocation(id: string, patch: Record<string, unknown>, client?: DbClient) {
  return updateById({ table: "locations", id, patch, client });
}

export async function deleteLocation(id: string, client?: DbClient) {
  return deleteById({ table: "locations", id, client });
}

export async function listOperationalLocations<T = Record<string, unknown>>(
  workspaceId: string,
  opts?: { activeOnly?: boolean; columns?: string; client?: DbClient },
) {
  const filters: QueryFilter[] = [{ op: "eq", column: "workspace_id", value: workspaceId }];
  if (opts?.activeOnly) filters.push({ op: "eq", column: "active", value: true });
  return selectMany<T>({
    table: "operational_locations",
    columns: opts?.columns ?? TABLE_COLUMNS.operational_locations,
    filters,
    orderBy: [
      { column: "sort_order", ascending: true },
      { column: "name", ascending: true },
    ],
    client: opts?.client,
  });
}

export async function createOperationalLocation(values: Record<string, unknown>, client?: DbClient) {
  return insertOne({ table: "operational_locations", values, returning: "id", client });
}

export async function updateOperationalLocation(
  id: string,
  patch: Record<string, unknown>,
  client?: DbClient,
) {
  return updateById({ table: "operational_locations", id, patch, client });
}

export async function deleteOperationalLocation(id: string, client?: DbClient) {
  return deleteById({ table: "operational_locations", id, client });
}

export async function listExternalDealers<T = Record<string, unknown>>(
  workspaceId: string,
  opts?: { activeOnly?: boolean; columns?: string; client?: DbClient },
) {
  const filters: QueryFilter[] = [{ op: "eq", column: "workspace_id", value: workspaceId }];
  if (opts?.activeOnly) filters.push({ op: "eq", column: "is_active", value: true });
  return selectMany<T>({
    table: "external_dealers",
    columns: opts?.columns ?? TABLE_COLUMNS.external_dealers,
    filters,
    orderBy: { column: "name", ascending: true },
    client: opts?.client,
  });
}

export async function createExternalDealer(
  workspaceId: string,
  name: string,
  client?: DbClient,
) {
  return insertOne<{ id: string; name: string }>({
    table: "external_dealers",
    values: { workspace_id: workspaceId, name },
    returning: "id, name",
    client,
  });
}
