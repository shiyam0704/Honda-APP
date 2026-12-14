import { selectByIds, selectMany } from "../queryService";
import { callRpc, deleteById, deleteWhere, insertMany, insertOne, updateById } from "../mutations";
import { TABLE_COLUMNS, type DbClient, type QueryFilter } from "../types/database.types";

export async function listStockTransfers<T = Record<string, unknown>>(
  workspaceId: string,
  opts?: { columns?: string; filters?: QueryFilter[]; client?: DbClient },
) {
  return selectMany<T>({
    table: "stock_transfers",
    columns: opts?.columns ?? TABLE_COLUMNS.stock_transfers,
    filters: [{ op: "eq", column: "workspace_id", value: workspaceId }, ...(opts?.filters ?? [])],
    orderBy: { column: "created_at", ascending: false },
    client: opts?.client,
  });
}

export async function listStockTransferItems<T = Record<string, unknown>>(
  workspaceId: string,
  opts?: { transferIds?: readonly string[]; columns?: string; client?: DbClient },
) {
  if (opts?.transferIds) {
    return selectByIds<T>({
      table: "stock_transfer_items",
      columns: opts.columns ?? TABLE_COLUMNS.stock_transfer_items,
      column: "transfer_id",
      ids: opts.transferIds,
      filters: [{ op: "eq", column: "workspace_id", value: workspaceId }],
      client: opts.client,
    });
  }
  return selectMany<T>({
    table: "stock_transfer_items",
    columns: opts?.columns ?? TABLE_COLUMNS.stock_transfer_items,
    filters: [{ op: "eq", column: "workspace_id", value: workspaceId }],
    client: opts?.client,
  });
}

export async function createStockTransfer(values: Record<string, unknown>) {
  return insertOne<{ id: string }>({ table: "stock_transfers", values, returning: "id" });
}

export async function updateStockTransfer(id: string, patch: Record<string, unknown>) {
  return updateById({ table: "stock_transfers", id, patch });
}

export async function deleteStockTransfer(id: string) {
  return deleteById({ table: "stock_transfers", id });
}

export async function replaceStockTransferItems(transferId: string, rows: Record<string, unknown>[]) {
  const del = await deleteWhere({
    table: "stock_transfer_items",
    filters: [{ op: "eq", column: "transfer_id", value: transferId }],
  });
  if (!del.ok) return del;
  if (!rows.length) return { ok: true, data: [], error: null };
  return insertMany({ table: "stock_transfer_items", rows });
}

// -------- Database RPCs for Dispatch & Stock Transfers --------

export async function importSupplierVehicleUnitsRpc(params: {
  _workspace_id: string;
  _dealer_id: string | null;
  _location_id: string | null;
  _number: string;
  _supplier: string;
  _file_name: string | null;
  _items: unknown[];
  _units: unknown[];
}) {
  return callRpc({ fn: "import_supplier_vehicle_units", params });
}

export async function canManageTransferDealerRpc(workspaceId: string, dealerId: string | null) {
  return callRpc<boolean>({
    fn: "can_manage_transfer_dealer",
    params: { _ws: workspaceId, _dealer: dealerId },
  });
}

export async function nextStockTransferNumberRpc(workspaceId: string) {
  return callRpc<string>({
    fn: "next_stock_transfer_number",
    params: { _ws: workspaceId },
  });
}

export async function dispatchStockTransferRpc(transferId: string) {
  return callRpc({ fn: "dispatch_stock_transfer", params: { _id: transferId } });
}

export async function postStockTransferRpc(transferId: string) {
  return callRpc({ fn: "post_stock_transfer", params: { _id: transferId } });
}

export async function cancelStockTransferRpc(transferId: string) {
  return callRpc({ fn: "cancel_stock_transfer", params: { _id: transferId } });
}
