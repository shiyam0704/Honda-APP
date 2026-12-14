import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export interface ScoreItem {
  label: string;
  value: string;
  hint?: string;
  icon?: LucideIcon;
  /** Highlights the number when something needs attention. */
  tone?: "default" | "good" | "warn";
}

/**
 * Dense top-of-page scoreboard: one row of numbers, no chart chrome.
 * Built for "how am I doing" at a glance on both phone and desktop.
 */
export function ScoreboardStrip({ items }: { items: ScoreItem[] }) {
  return (
    <div className="glass rounded-2xl shadow-card overflow-hidden">
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7 divide-x divide-y divide-glass-border/60 xl:divide-y-0">
        {items.map((it) => {
          const Icon = it.icon;
          return (
            <div key={it.label} className="p-3">
              <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                {Icon && <Icon className="h-3.5 w-3.5 shrink-0" />}
                <span className="truncate">{it.label}</span>
              </div>
              <div
                className={cn(
                  "mt-1 font-display text-xl font-bold tracking-tight sm:text-2xl",
                  it.tone === "good" && "text-emerald-600 dark:text-emerald-400",
                  it.tone === "warn" && "text-amber-600 dark:text-amber-400",
                )}
              >
                {it.value}
              </div>
              {it.hint && <div className="text-[11px] text-muted-foreground truncate">{it.hint}</div>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
