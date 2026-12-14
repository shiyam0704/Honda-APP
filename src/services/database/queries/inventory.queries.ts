import { pagedSelect, selectByIds, selectMany, selectOne } from "../queryService";
import { batchRun, deleteById, insertMany, insertOne, updateById, updateWhere } from "../mutations";
import { TABLE_COLUMNS, type DbClient, type OrderSpec, type QueryFilter } from "../types/database.types";

export async function listVehicleUnitsPaged<T = Record<string, unknown>>(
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
  if (!opts?.includeArchived) filters.push({ op: "is", column: "archived_at", value: null });
  if (opts?.filters?.length) filters.push(...opts.filters);
  return pagedSelect<T>({
    table: "vehicle_units",
    columns: opts?.columns ?? TABLE_COLUMNS.vehicle_units,
    filters,
    orderBy: opts?.orderBy ?? { column: "id", ascending: true },
    label: opts?.label ?? "vehicle_units",
    client: opts?.client,
  });
}

export async function getVehicleUnitById<T = Record<string, unknown>>(
  workspaceId: string,
  unitId: string,
  columns: string = TABLE_COLUMNS.vehicle_units,
  client?: DbClient,
) {
  return selectOne<T>({
    table: "vehicle_units",
    columns,
    filters: [
      { op: "eq", column: "workspace_id", value: workspaceId },
      { op: "eq", column: "id", value: unitId },
    ],
    client,
  });
}

export async function listVehicleUnitsByIds<T = Record<string, unknown>>(
  workspaceId: string,
  ids: readonly string[],
  columns = "id, frame_number, engine_number, vehicle_status, physical_status, dealer_id, location_id, vehicle_model_id, vehicle_variant_id, colour_id",
  client?: DbClient,
) {
  return selectByIds<T>({
    table: "vehicle_units",
    columns,
    column: "id",
    ids,
    filters: [{ op: "eq", column: "workspace_id", value: workspaceId }],
    client,
  });
}

export async function listVehicleUnitsByFrames<T = Record<string, unknown>>(
  workspaceId: string,
  frames: readonly string[],
  columns = "id, frame_number, engine_number, vehicle_status, physical_status, dealer_id, location_id",
  client?: DbClient,
) {
  return selectByIds<T>({
    table: "vehicle_units",
    columns,
    column: "frame_number",
    ids: frames,
    filters: [{ op: "eq", column: "workspace_id", value: workspaceId }],
    client,
  });
}

export async function createVehicleUnit(values: Record<string, unknown>, returning = "id") {
  return insertOne({ table: "vehicle_units", values, returning });
}

export async function createVehicleUnitsBatch(rows: Record<string, unknown>[], chunkSize = 200) {
  return insertMany({ table: "vehicle_units", rows, chunkSize });
}

export async function updateVehicleUnit(
  id: string,
  patch: Record<string, unknown>,
  workspaceId?: string,
) {
  return updateById({ table: "vehicle_units", id, patch, workspaceId });
}

export async function updateVehicleUnitsWhere(
  filters: QueryFilter[],
  patch: Record<string, unknown>,
) {
  return updateWhere({ table: "vehicle_units", filters, patch });
}

/**
 * Updates multiple vehicle units concurrently (bounded concurrency)
 * instead of sequential row-by-row awaits in stock sync workflows.
 */
export async function batchUpdateVehicleUnits(
  updates: { id: string; patch: Record<string, unknown> }[],
  workspaceId?: string,
  concurrency = 10,
) {
  return batchRun(
    updates,
    async (u) => {
      const res = await updateById({
        table: "vehicle_units",
        id: u.id,
        patch: u.patch,
        workspaceId,
      });
      if (!res.ok) throw new Error(res.error?.message ?? "Failed to update vehicle unit");
      return res;
    },
    concurrency,
  );
}

export async function deleteVehicleUnit(id: string, workspaceId?: string) {
  return deleteById({ table: "vehicle_units", id, workspaceId });
}

export async function listAuditEvents<T = Record<string, unknown>>(
  workspaceId: string,
  opts?: {
    columns?: string;
    entityTypes?: string[];
    limit?: number;
    client?: DbClient;
  },
) {
  const filters: QueryFilter[] = [{ op: "eq", column: "workspace_id", value: workspaceId }];
  if (opts?.entityTypes?.length) {
    filters.push({ op: "in", column: "entity_type", value: opts.entityTypes });
  }
  return selectMany<T>({
    table: "audit_events",
    columns: opts?.columns ?? TABLE_COLUMNS.audit_events,
    filters,
    orderBy: { column: "created_at", ascending: false },
    limit: opts?.limit ?? 500,
    client: opts?.client,
  });
}
