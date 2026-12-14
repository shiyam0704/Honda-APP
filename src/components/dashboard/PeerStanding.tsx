import { cn } from "@/lib/utils";

export interface PeerRow {
  employeeId: string;
  name: string;
  retails: number;
  isMe: boolean;
}

/** Compact branch leaderboard: where I stand against the executives beside me. */
export function PeerStanding({ rows, scopeLabel }: { rows: PeerRow[]; scopeLabel: string }) {
  const top = rows[0]?.retails ?? 0;
  return (
    <div className="glass rounded-2xl p-4 shadow-card">
      <div className="mb-3">
        <div className="text-sm font-medium">My standing</div>
        <div className="text-xs text-muted-foreground">Retails in period · {scopeLabel}</div>
      </div>
      {rows.length === 0 ? (
        <div className="py-6 text-center text-sm text-muted-foreground">No retails in this period.</div>
      ) : (
        <div className="space-y-1">
          {rows.map((r, i) => (
            <div
              key={r.employeeId}
              className={cn(
                "flex items-center gap-2 rounded-lg px-2 py-1.5",
                r.isMe && "bg-primary/10",
              )}
            >
              <span className="w-5 shrink-0 text-xs tabular-nums text-muted-foreground">{i + 1}</span>
              <span className={cn("min-w-0 flex-1 truncate text-sm", r.isMe && "font-medium text-primary")}>
                {r.name}
              </span>
              <div className="hidden h-1.5 w-24 shrink-0 overflow-hidden rounded-full bg-muted sm:block">
                <div
                  className="h-full rounded-full bg-[var(--chart-1)]"
                  style={{ width: `${top ? (r.retails / top) * 100 : 0}%` }}
                />
              </div>
              <span className="w-8 shrink-0 text-right text-sm font-medium tabular-nums">{r.retails}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
