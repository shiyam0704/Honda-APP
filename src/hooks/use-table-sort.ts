import { useCallback, useState } from "react";
import type { SortState } from "@/components/app/DataTable";

export type SortValue = string | number | Date | null | undefined | boolean;
export type SortAccessors<T> = Record<string, (row: T) => SortValue>;

function normalize(v: SortValue): string | number | null {
  if (v === null || v === undefined || v === "") return null;
  if (v instanceof Date) return isNaN(v.getTime()) ? null : v.getTime();
  if (typeof v === "boolean") return v ? 1 : 0;
  if (typeof v === "number") return isNaN(v) ? null : v;
  return v.toLowerCase();
}

/**
 * Client-side single-column sorting for list views.
 * Header clicks cycle asc -> desc -> unsorted (default order).
 */
export function useTableSort<T>(accessors: SortAccessors<T>) {
  const [sort, setSort] = useState<SortState | null>(null);

  const toggleSort = useCallback((key: string) => {
    setSort((prev) => {
      if (!prev || prev.key !== key) return { key, dir: "asc" };
      if (prev.dir === "asc") return { key, dir: "desc" };
      return null;
    });
  }, []);

  const sortRows = (rows: T[]): T[] => {
      if (!sort) return rows;
      const get = accessors[sort.key];
      if (!get) return rows;
      const mul = sort.dir === "asc" ? 1 : -1;
      return rows
        .map((row, i) => ({ row, i, v: normalize(get(row)) }))
        .sort((a, b) => {
          // blanks always sink to the bottom
          if (a.v === null && b.v === null) return a.i - b.i;
          if (a.v === null) return 1;
          if (b.v === null) return -1;
          if (typeof a.v === "number" && typeof b.v === "number") {
            return a.v === b.v ? a.i - b.i : (a.v - b.v) * mul;
          }
          const cmp = String(a.v).localeCompare(String(b.v), undefined, { numeric: true, sensitivity: "base" });
          return cmp === 0 ? a.i - b.i : cmp * mul;
        })
        .map((x) => x.row);
  };

  return { sort, setSort, toggleSort, sortRows };
}
