import { cn } from "@/lib/utils";

export interface PeriodRow {
  label: string;
  value: number | string;
  /** Optional denominator context, e.g. "of 34". */
  of?: string;
  pct?: number | null;
}

/** Dense label/number table used for the period funnel and speed metrics. */
export function PeriodTable({ title, subtitle, rows }: { title: string; subtitle?: string; rows: PeriodRow[] }) {
  return (
    <div className="glass rounded-2xl p-4 shadow-card">
      <div className="mb-2">
        <div className="text-sm font-medium">{title}</div>
        {subtitle && <div className="text-xs text-muted-foreground">{subtitle}</div>}
      </div>
      <table className="w-full text-sm">
        <tbody className="divide-y divide-glass-border/60">
          {rows.map((r) => (
            <tr key={r.label}>
              <td className="py-1.5 pr-2 text-muted-foreground">{r.label}</td>
              <td className="py-1.5 text-right font-medium tabular-nums">{r.value}</td>
              <td className="w-16 py-1.5 pl-2 text-right text-xs tabular-nums text-muted-foreground">
                {r.pct != null && Number.isFinite(r.pct) ? (
                  <span className={cn(r.pct >= 50 && "text-emerald-600 dark:text-emerald-400")}>
                    {r.pct.toFixed(0)}%
                  </span>
                ) : (
                  r.of ?? ""
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
