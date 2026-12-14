import { useState } from "react";
import { Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { ActionBucket } from "@/lib/my-dashboard.actions";

/** Tabbed, dense "what needs action today" list — oldest first. */
export function ActionQueue({ buckets }: { buckets: ActionBucket[] }) {
  const [active, setActive] = useState(buckets[0]?.key ?? "");
  const current = buckets.find((b) => b.key === active) ?? buckets[0];

  return (
    <div className="glass rounded-2xl shadow-card">
      <div className="flex gap-1 overflow-x-auto scrollbar-thin border-b border-glass-border/60 p-2">
        {buckets.map((b) => (
          <button
            key={b.key}
            type="button"
            onClick={() => setActive(b.key)}
            className={cn(
              "shrink-0 rounded-lg px-3 py-1.5 text-xs whitespace-nowrap transition-colors",
              b.key === current?.key
                ? "bg-primary/10 text-primary font-medium"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {b.label}
            <span className="ml-1.5 rounded-full bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
              {b.items.length}
            </span>
          </button>
        ))}
      </div>

      {current && (
        <div className="px-3 pt-2 text-[11px] text-muted-foreground">{current.hint}</div>
      )}

      <div className="max-h-[26rem] divide-y divide-glass-border/60 overflow-y-auto p-1">
        {(current?.items.length ?? 0) === 0 && (
          <div className="py-8 text-center text-sm text-muted-foreground">Nothing pending here.</div>
        )}
        {current?.items.map((it) => (
          <div key={it.id} className="flex items-center gap-2 px-2 py-1.5">
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm">{it.customer}</div>
              <div className="truncate text-[11px] text-muted-foreground">{it.detail || "—"}</div>
            </div>
            <div
              className={cn(
                "shrink-0 text-xs tabular-nums",
                (it.ageDays ?? 0) > 14 ? "text-destructive" : (it.ageDays ?? 0) > 7 ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground",
              )}
            >
              {it.ageDays != null ? `${it.ageDays}d` : "—"}
            </div>
            {it.phone && (
              <Button asChild size="sm" variant="ghost" className="h-7 w-7 shrink-0 p-0">
                <a href={`tel:${it.phone}`} aria-label={`Call ${it.customer}`}>
                  <Phone className="h-3.5 w-3.5" />
                </a>
              </Button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
