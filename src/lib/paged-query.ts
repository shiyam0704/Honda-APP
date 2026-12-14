/**
 * PostgREST caps a single response at 1000 rows and truncates silently, so a
 * `.limit(5000)` call still returns only the first 1000 rows with no error.
 * `fetchAllRows` pages through `.range()` until a short page comes back.
 *
 * Usage (internal to `src/services/database/queryService.ts`):
 *   Use `pagedSelect()` from `@/services/database`.
 */

/** Backend hard cap per response — cannot be raised from the app. */
export const PAGE_SIZE = 1000;
/** Shared ceiling for every paged read. Change here, not at call sites. */
export const DEFAULT_MAX_ROWS = 20000;

/** Keeps query builders from parsing the select string at the type level (slow typechecks). */
export const sel = (s: string): string => s;

type PageResult = { data: unknown; error: { message: string } | null };

export async function fetchAllRows<T>(
  build: (from: number, to: number) => PromiseLike<PageResult>,
  opts?: { pageSize?: number; max?: number; label?: string },
): Promise<T[]> {
  const pageSize = opts?.pageSize ?? PAGE_SIZE;
  const max = opts?.max ?? DEFAULT_MAX_ROWS;
  const maxPages = Math.max(1, Math.ceil(max / pageSize));
  const out: T[] = [];
  // Guards against a page that repeats rows already collected (unstable order
  // or an ignored range), which would silently inflate every total.
  const seen = new Set<string>();
  let truncated = false;

  for (let i = 0; i < maxPages; i++) {
    const from = i * pageSize;
    const { data, error } = await build(from, from + pageSize - 1);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as T[];
    let added = 0;
    for (const row of rows) {
      const id = (row as { id?: unknown } | null)?.id;
      if (typeof id === "string" || typeof id === "number") {
        if (seen.has(String(id))) continue;
        seen.add(String(id));
      }
      out.push(row);
      added++;
    }
    if (rows.length < pageSize) break;
    // A full page that contributed nothing new means paging is not advancing.
    if (added === 0) break;
    // A full last page means there is very likely more data beyond the ceiling.
    if (i === maxPages - 1) truncated = true;
  }

  if (truncated) {
    console.warn(
      `[fetchAllRows] hit the ${max}-row ceiling${opts?.label ? ` for ${opts.label}` : ""} — results are truncated and totals may be understated.`,
    );
  }

  return out;
}

