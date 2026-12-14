import { supabaseClient } from "./client";
import { fetchAllRows, DEFAULT_MAX_ROWS, PAGE_SIZE } from "@/lib/paged-query";
import {
  DbServiceError,
  type DbClient,
  type DbError,
  type DbQueryBuilder,
  type OrderSpec,
  type QueryFilter,
  type ServiceResult,
} from "./types/database.types";

export function normalizeDbError(err: unknown): DbError {
  if (!err) return { message: "Unknown database error" };
  if (typeof err === "string") return { message: err };
  if (typeof err === "object") {
    const e = err as Record<string, unknown>;
    return {
      message: typeof e.message === "string" ? e.message : "Database operation failed",
      code: typeof e.code === "string" ? e.code : undefined,
      details: typeof e.details === "string" ? e.details : undefined,
      hint: typeof e.hint === "string" ? e.hint : undefined,
    };
  }
  return { message: "Database operation failed" };
}

export function okResult<T>(data: T, count?: number | null): ServiceResult<T> {
  return { ok: true, data, error: null, count };
}

export function errResult<T = never>(error: unknown): ServiceResult<T> {
  return { ok: false, data: null, error: normalizeDbError(error) };
}

/** Unwraps a `ServiceResult<T>` or throws a normalized `DbServiceError`. */
export function unwrap<T>(res: ServiceResult<T>): T {
  if (!res.ok || res.error) {
    throw new DbServiceError(res.error ?? { message: "Database operation failed" });
  }
  return res.data as T;
}

/** Applies declarative filter descriptors onto a query builder. */
export function applyFilters<T>(q: DbQueryBuilder<T>, filters?: QueryFilter[]): DbQueryBuilder<T> {
  if (!filters?.length) return q;
  let cur = q;
  for (const f of filters) {
    switch (f.op) {
      case "eq":
        cur = cur.eq(f.column!, f.value);
        break;
      case "neq":
        cur = cur.neq(f.column!, f.value);
        break;
      case "gt":
        cur = cur.gt(f.column!, f.value);
        break;
      case "gte":
        cur = cur.gte(f.column!, f.value);
        break;
      case "lt":
        cur = cur.lt(f.column!, f.value);
        break;
      case "lte":
        cur = cur.lte(f.column!, f.value);
        break;
      case "like":
        cur = cur.like(f.column!, String(f.value ?? ""));
        break;
      case "ilike":
        cur = cur.ilike(f.column!, String(f.value ?? ""));
        break;
      case "is":
        cur = cur.is(f.column!, f.value);
        break;
      case "in":
        cur = cur.in(f.column!, Array.isArray(f.value) ? f.value : []);
        break;
      case "contains":
        cur = cur.contains(f.column!, f.value);
        break;
      case "containedBy":
        cur = cur.containedBy(f.column!, f.value);
        break;
      case "overlaps":
        cur = cur.overlaps(f.column!, f.value);
        break;
      case "not":
        cur = cur.not(f.column!, f.notOp ?? "eq", f.value);
        break;
      case "or":
        cur = cur.or(String(f.value ?? ""));
        break;
    }
  }
  return cur;
}

export function applyOrder<T>(q: DbQueryBuilder<T>, orderBy?: OrderSpec | OrderSpec[]): DbQueryBuilder<T> {
  if (!orderBy) return q;
  const list = Array.isArray(orderBy) ? orderBy : [orderBy];
  let cur = q;
  for (const o of list) {
    cur = cur.order(o.column, {
      ascending: o.ascending ?? true,
      nullsFirst: o.nullsFirst,
      referencedTable: o.referencedTable,
    });
  }
  return cur;
}

export interface SelectManyOptions {
  table: string;
  columns: string;
  filters?: QueryFilter[];
  orderBy?: OrderSpec | OrderSpec[];
  limit?: number;
  range?: [number, number];
  count?: "exact" | "planned" | "estimated";
  head?: boolean;
  client?: DbClient;
}

/**
 * Centralized SELECT (multiple rows) with explicit column projection, filters, sorting, and normalized error handling.
 */
export async function selectMany<T = Record<string, unknown>>(
  opts: SelectManyOptions,
): Promise<ServiceResult<T[]>> {
  try {
    const db = opts.client ?? supabaseClient;
    const selectOpts =
      opts.count || opts.head ? { count: opts.count, head: opts.head } : undefined;
    let q = db.from(opts.table).select(opts.columns, selectOpts);
    q = applyFilters(q, opts.filters);
    q = applyOrder(q, opts.orderBy);
    if (opts.range) {
      q = q.range(opts.range[0], opts.range[1]);
    } else if (typeof opts.limit === "number") {
      q = q.limit(opts.limit);
    }
    const { data, error, count } = await q;
    if (error) return errResult<T[]>(error);
    return okResult<T[]>((data ?? []) as T[], count);
  } catch (err) {
    return errResult<T[]>(err);
  }
}

export interface SelectOneOptions {
  table: string;
  columns: string;
  filters?: QueryFilter[];
  orderBy?: OrderSpec | OrderSpec[];
  /** Defaults to true (returns null instead of throwing when 0 rows match). */
  maybeSingle?: boolean;
  client?: DbClient;
}

/** Centralized SELECT for a single record. */
export async function selectOne<T = Record<string, unknown>>(
  opts: SelectOneOptions,
): Promise<ServiceResult<T | null>> {
  try {
    const db = opts.client ?? supabaseClient;
    let q = db.from(opts.table).select(opts.columns);
    q = applyFilters(q, opts.filters);
    q = applyOrder(q, opts.orderBy);
    if (opts.orderBy) q = q.limit(1);
    const { data, error } = opts.maybeSingle === false ? await q.single() : await q.maybeSingle();
    if (error) return errResult<T | null>(error);
    return okResult<T | null>((data as T | null) ?? null);
  } catch (err) {
    return errResult<T | null>(err);
  }
}

export interface PagedSelectOptions {
  table: string;
  columns: string;
  filters?: QueryFilter[];
  orderBy?: OrderSpec | OrderSpec[];
  pageSize?: number;
  max?: number;
  label?: string;
  client?: DbClient;
}

/**
 * Centralized auto-paginated SELECT for large datasets (>1000 rows).
 * Guarantees stable paging past PostgREST's 1000-row response cap.
 */
export async function pagedSelect<T = Record<string, unknown>>(
  opts: PagedSelectOptions,
): Promise<ServiceResult<T[]>> {
  try {
    const db = opts.client ?? supabaseClient;
    const rows = await fetchAllRows<T>(
      (from, to) => {
        let q = db.from(opts.table).select(opts.columns);
        q = applyFilters(q, opts.filters);
        q = applyOrder(q, opts.orderBy ?? { column: "id", ascending: true });
        return q.range(from, to);
      },
      {
        pageSize: opts.pageSize ?? PAGE_SIZE,
        max: opts.max ?? DEFAULT_MAX_ROWS,
        label: opts.label ?? opts.table,
      },
    );
    return okResult<T[]>(rows);
  } catch (err) {
    return errResult<T[]>(err);
  }
}

export interface SelectByIdsOptions {
  table: string;
  columns: string;
  column: string;
  ids: readonly (string | number)[];
  filters?: QueryFilter[];
  chunkSize?: number;
  client?: DbClient;
}

/**
 * Chunked `.in(...)` SELECT preventing PostgREST URL length limits and N+1 loops.
 */
export async function selectByIds<T = Record<string, unknown>>(
  opts: SelectByIdsOptions,
): Promise<ServiceResult<T[]>> {
  const uniqueIds = Array.from(new Set(opts.ids.filter((v) => v !== null && v !== undefined && v !== "")));
  if (!uniqueIds.length) return okResult<T[]>([]);

  const chunkSize = opts.chunkSize ?? 200;
  const out: T[] = [];
  for (let i = 0; i < uniqueIds.length; i += chunkSize) {
    const slice = uniqueIds.slice(i, i + chunkSize);
    const res = await selectMany<T>({
      table: opts.table,
      columns: opts.columns,
      filters: [...(opts.filters ?? []), { op: "in", column: opts.column, value: slice }],
      client: opts.client,
    });
    if (!res.ok) return res;
    if (res.data) out.push(...res.data);
  }
  return okResult<T[]>(out);
}

export interface CountRowsOptions {
  table: string;
  filters?: QueryFilter[];
  client?: DbClient;
}

/** Lightweight exact count query (`HEAD` without transferring row bodies). */
export async function countRows(opts: CountRowsOptions): Promise<ServiceResult<number>> {
  const res = await selectMany({
    table: opts.table,
    columns: "id",
    filters: opts.filters,
    count: "exact",
    head: true,
    client: opts.client,
  });
  if (!res.ok) return errResult<number>(res.error);
  return okResult<number>(res.count ?? 0, res.count ?? 0);
}

/** Runs an arbitrary database callback with centralized error normalization. */
export async function executeQuery<T>(fn: (db: DbClient) => Promise<T>, client?: DbClient): Promise<ServiceResult<T>> {
  try {
    const data = await fn(client ?? supabaseClient);
    return okResult(data);
  } catch (err) {
    return errResult<T>(err);
  }
}
