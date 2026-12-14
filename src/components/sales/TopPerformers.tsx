import { useMemo } from "react";
import { Trophy } from "lucide-react";
import { execStats, topPerformers } from "@/lib/lead-report";
import type { EnquiryRow } from "@/lib/lead-enquiries.types";

/** "Best in range" executive per metric. */
export function TopPerformers({ rows }: { rows: EnquiryRow[] }) {
  const cards = useMemo(() => topPerformers(execStats(rows)), [rows]);

  return (
    <div className="glass rounded-2xl p-4">
      <div className="mb-3 flex items-center gap-2 text-sm font-medium">
        <Trophy className="h-4 w-4 text-amber-500" />
        Top performers
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {cards.map((c) => (
          <div key={c.key} className="rounded-xl border border-glass-border/60 p-3">
            <div className="text-xs text-muted-foreground">{c.label}</div>
            <div className="mt-1 truncate text-sm font-semibold" title={c.name ?? undefined}>
              {c.name ?? "—"}
            </div>
            <div className="text-xl font-bold">{c.value}</div>
            <div className="mt-0.5 text-xs text-muted-foreground">{c.basis}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
