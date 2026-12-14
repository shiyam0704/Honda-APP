import { supabaseClient } from "./client";
import { applyFilters, errResult, okResult } from "./queryService";
import type { DbClient, MutationResult, QueryFilter } from "./types/database.types";

export interface InsertOneOptions {
  table: string;
  values: Record<string, unknown>;
  returning?: string;
  client?: DbClient;
}

export async function insertOne<T = Record<string, unknown>>(
  opts: InsertOneOptions,
): Promise<MutationResult<T | null>> {
  try {
    const db = opts.client ?? supabaseClient;
    if (opts.returning) {
      const { data, error } = await db.from(opts.table).insert(opts.values).select(opts.returning).single();
      if (error) return errResult<T | null>(error);
      return okResult<T | null>((data as T | null) ?? null);
    }
    const { error } = await db.from(opts.table).insert(opts.values);
    if (error) return errResult<T | null>(error);
    return okResult<T | null>(null);
  } catch (err) {
    return errResult<T | null>(err);
  }
}

export interface InsertManyOptions {
  table: string;
  rows: Record<string, unknown>[];
  returning?: string;
  chunkSize?: number;
  client?: DbClient;
}

/** Auto-chunked batch INSERT preventing payload limits and N+1 loops. */
export async function insertMany<T = Record<string, unknown>>(
  opts: InsertManyOptions,
): Promise<MutationResult<T[]>> {
  if (!opts.rows.length) return okResult<T[]>([]);
  try {
    const db = opts.client ?? supabaseClient;
    const chunkSize = opts.chunkSize ?? 250;
    const out: T[] = [];
    for (let i = 0; i < opts.rows.length; i += chunkSize) {
      const slice = opts.rows.slice(i, i + chunkSize);
      if (opts.returning) {
        const { data, error } = await db.from(opts.table).insert(slice).select(opts.returning);
        if (error) return errResult<T[]>(error);
        if (data) out.push(...(data as T[]));
      } else {
        const { error } = await db.from(opts.table).insert(slice);
        if (error) return errResult<T[]>(error);
      }
    }
    return okResult<T[]>(out);
  } catch (err) {
    return errResult<T[]>(err);
  }
}

export interface UpdateByIdOptions {
  table: string;
  id: string;
  patch: Record<string, unknown>;
  workspaceId?: string;
  returning?: string;
  client?: DbClient;
}

export async function updateById<T = Record<string, unknown>>(
  opts: UpdateByIdOptions,
): Promise<MutationResult<T | null>> {
  const filters: QueryFilter[] = [{ op: "eq", column: "id", value: opts.id }];
  if (opts.workspaceId) filters.push({ op: "eq", column: "workspace_id", value: opts.workspaceId });
  return updateWhere<T>({
    table: opts.table,
    patch: opts.patch,
    filters,
    returning: opts.returning,
    single: Boolean(opts.returning),
    client: opts.client,
  });
}

export interface UpdateWhereOptions {
  table: string;
  patch: Record<string, unknown>;
  filters: QueryFilter[];
  returning?: string;
  single?: boolean;
  client?: DbClient;
}

export async function updateWhere<T = Record<string, unknown>>(
  opts: UpdateWhereOptions,
): Promise<MutationResult<T | null>> {
  try {
    const db = opts.client ?? supabaseClient;
    let q = db.from(opts.table).update(opts.patch);
    q = applyFilters(q, opts.filters);
    if (opts.returning) {
      const { data, error } = opts.single
        ? await q.select(opts.returning).single()
        : await q.select(opts.returning);
      if (error) return errResult<T | null>(error);
      return okResult<T | null>((data as T | null) ?? null);
    }
    const { error } = await q;
    if (error) return errResult<T | null>(error);
    return okResult<T | null>(null);
  } catch (err) {
    return errResult<T | null>(err);
  }
}

export interface UpsertManyOptions {
  table: string;
  rows: Record<string, unknown> | Record<string, unknown>[];
  onConflict?: string;
  ignoreDuplicates?: boolean;
  returning?: string;
  chunkSize?: number;
  client?: DbClient;
}

export async function upsertMany<T = Record<string, unknown>>(
  opts: UpsertManyOptions,
): Promise<MutationResult<T[]>> {
  const list = Array.isArray(opts.rows) ? opts.rows : [opts.rows];
  if (!list.length) return okResult<T[]>([]);
  try {
    const db = opts.client ?? supabaseClient;
    const chunkSize = opts.chunkSize ?? 250;
    const upsertOpts =
      opts.onConflict || opts.ignoreDuplicates !== undefined
        ? { onConflict: opts.onConflict, ignoreDuplicates: opts.ignoreDuplicates }
        : undefined;
    const out: T[] = [];
    for (let i = 0; i < list.length; i += chunkSize) {
      const slice = list.slice(i, i + chunkSize);
      if (opts.returning) {
        const { data, error } = await db.from(opts.table).upsert(slice, upsertOpts).select(opts.returning);
        if (error) return errResult<T[]>(error);
        if (data) out.push(...(data as T[]));
      } else {
        const { error } = await db.from(opts.table).upsert(slice, upsertOpts);
        if (error) return errResult<T[]>(error);
      }
    }
    return okResult<T[]>(out);
  } catch (err) {
    return errResult<T[]>(err);
  }
}

export interface DeleteByIdOptions {
  table: string;
  id: string;
  workspaceId?: string;
  client?: DbClient;
}

export async function deleteById(opts: DeleteByIdOptions): Promise<MutationResult<null>> {
  const filters: QueryFilter[] = [{ op: "eq", column: "id", value: opts.id }];
  if (opts.workspaceId) filters.push({ op: "eq", column: "workspace_id", value: opts.workspaceId });
  return deleteWhere({ table: opts.table, filters, client: opts.client });
}

export interface DeleteWhereOptions {
  table: string;
  filters: QueryFilter[];
  client?: DbClient;
}

export async function deleteWhere(opts: DeleteWhereOptions): Promise<MutationResult<null>> {
  try {
    const db = opts.client ?? supabaseClient;
    let q = db.from(opts.table).delete();
    q = applyFilters(q, opts.filters);
    const { error } = await q;
    if (error) return errResult<null>(error);
    return okResult<null>(null);
  } catch (err) {
    return errResult<null>(err);
  }
}

/** Auto-chunked DELETE by ID list (safe for large arrays). */
export async function deleteByIds(opts: {
  table: string;
  column?: string;
  ids: readonly string[];
  workspaceId?: string;
  chunkSize?: number;
  client?: DbClient;
}): Promise<MutationResult<null>> {
  const uniqueIds = Array.from(new Set(opts.ids.filter(Boolean)));
  if (!uniqueIds.length) return okResult<null>(null);
  const chunkSize = opts.chunkSize ?? 200;
  const col = opts.column ?? "id";
  for (let i = 0; i < uniqueIds.length; i += chunkSize) {
    const filters: QueryFilter[] = [{ op: "in", column: col, value: uniqueIds.slice(i, i + chunkSize) }];
    if (opts.workspaceId) filters.push({ op: "eq", column: "workspace_id", value: opts.workspaceId });
    const res = await deleteWhere({ table: opts.table, filters, client: opts.client });
    if (!res.ok) return res;
  }
  return okResult<null>(null);
}

export interface CallRpcOptions {
  fn: string;
  params?: Record<string, unknown>;
  client?: DbClient;
}

export async function callRpc<T = unknown>(opts: CallRpcOptions): Promise<MutationResult<T>> {
  try {
    const db = opts.client ?? supabaseClient;
    const { data, error } = await db.rpc(opts.fn, opts.params);
    if (error) return errResult<T>(error);
    return okResult<T>(data as T);
  } catch (err) {
    return errResult<T>(err);
  }
}

/**
 * Executes heterogeneous row mutations with bounded concurrency,
 * replacing slow sequential `for (...) { await ... }` N+1 loops.
 */
export async function batchRun<TItem, TOut>(
  items: readonly TItem[],
  worker: (item: TItem, index: number) => Promise<TOut>,
  concurrency = 8,
): Promise<TOut[]> {
  if (!items.length) return [];
  const results = new Array<TOut>(items.length);
  let cursor = 0;
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await worker(items[idx], idx);
    }
  });
  await Promise.all(runners);
  return results;
}
