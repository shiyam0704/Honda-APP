import type { ReactNode } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";

export interface ReconRowLike {
  key: string;
  applyable: boolean;
  note?: string;
}

export interface ReconColumn<T> {
  key: string;
  header: string;
  cell: (row: T) => ReactNode;
  className?: string;
}

/** One collapsible-free block of reconciliation differences with row selection. */
export function ReconGroup<T extends ReconRowLike>({
  title, rows, columns, selected, onToggle, onToggleAll, tone = "default",
}: {
  title: string;
  rows: T[];
  columns: ReconColumn<T>[];
  selected: Set<string>;
  onToggle: (key: string) => void;
  onToggleAll: (keys: string[], next: boolean) => void;
  tone?: "default" | "warning";
}) {
  if (rows.length === 0) return null;
  const applyable = rows.filter((r) => r.applyable);
  const allKeys = applyable.map((r) => r.key);
  const allOn = allKeys.length > 0 && allKeys.every((k) => selected.has(k));

  return (
    <div className="glass rounded-2xl shadow-card overflow-hidden">
      <div className="flex items-center gap-3 px-4 py-3 border-b border-border/60">
        <div className="text-sm font-medium flex-1 min-w-0 truncate">{title}</div>
        <Badge variant={tone === "warning" ? "destructive" : "secondary"}>{rows.length}</Badge>
        {allKeys.length > 0 && (
          <button
            type="button"
            className="text-xs text-primary hover:underline"
            onClick={() => onToggleAll(allKeys, !allOn)}
          >
            {allOn ? "Clear all" : "Select all"}
          </button>
        )}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-xs text-muted-foreground">
              <th className="w-10 px-3 py-2" />
              {columns.map((c) => (
                <th key={c.key} className={`px-3 py-2 text-left font-medium ${c.className ?? ""}`}>{c.header}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} className="border-t border-border/40 align-top">
                <td className="px-3 py-2">
                  {r.applyable ? (
                    <Checkbox
                      checked={selected.has(r.key)}
                      onCheckedChange={() => onToggle(r.key)}
                      aria-label="Apply this change"
                    />
                  ) : null}
                </td>
                {columns.map((c, i) => (
                  <td key={c.key} className={`px-3 py-2 ${c.className ?? ""}`}>
                    {c.cell(r)}
                    {i === columns.length - 1 && r.note ? (
                      <div className="text-xs text-muted-foreground mt-0.5">{r.note}</div>
                    ) : null}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
