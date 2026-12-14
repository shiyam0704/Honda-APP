import type { ReactNode } from "react";
import { ArrowDown, ArrowUp, ChevronsUpDown } from "lucide-react";

export interface SortState {
  key: string;
  dir: "asc" | "desc";
}

export interface TableColumn {
  label: string;
  sortKey?: string;
}

export type DataTableColumn = string | TableColumn;

function normalize(c: DataTableColumn): TableColumn {
  return typeof c === "string" ? { label: c } : c;
}

export function DataTable({
  columns,
  children,
  sort,
  onSortChange,
}: {
  columns: DataTableColumn[];
  children: ReactNode;
  sort?: SortState | null;
  onSortChange?: (key: string) => void;
}) {
  return (
    <div className="glass rounded-2xl overflow-hidden shadow-card">
      <div className="overflow-x-auto scrollbar-thin">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-glass-border text-left">
              {columns.map(normalize).map((c, i) => {
                const sortable = !!c.sortKey && !!onSortChange;
                const active = sortable && sort?.key === c.sortKey;
                return (
                  <th key={`${c.label}-${i}`} className="px-4 py-3 font-medium text-muted-foreground whitespace-nowrap">
                    {sortable ? (
                      <button
                        type="button"
                        onClick={() => onSortChange!(c.sortKey!)}
                        className={`inline-flex items-center gap-1 transition-colors hover:text-foreground ${active ? "text-foreground" : ""}`}
                        aria-label={`Sort by ${c.label}`}
                      >
                        {c.label}
                        {active ? (
                          sort!.dir === "asc" ? <ArrowUp className="h-3.5 w-3.5" /> : <ArrowDown className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronsUpDown className="h-3.5 w-3.5 opacity-40" />
                        )}
                      </button>
                    ) : (
                      c.label
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>{children}</tbody>
        </table>
      </div>
    </div>
  );
}
