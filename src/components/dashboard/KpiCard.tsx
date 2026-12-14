import type { LucideIcon } from "lucide-react";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { ResponsiveContainer, LineChart, Line } from "recharts";
import { cn } from "@/lib/utils";
import { fmtPct, KPI_TONE_STYLES as TONES, type KpiTone } from "@/lib/dashboard";

export interface KpiFooter {
  label: string;
  value: string;
  tone?: "muted" | "warn" | "good";
}

export interface KpiCardProps {
  label: string;
  value: string;
  icon: LucideIcon;
  delta?: number | null;
  positiveIsGood?: boolean;
  spark?: number[];
  hint?: string;
  tone?: KpiTone;
  footer?: KpiFooter;
}




export function KpiCard({ label, value, icon: Icon, delta, positiveIsGood = true, spark, hint, tone, footer }: KpiCardProps) {
  const hasDelta = delta != null && Number.isFinite(delta);
  const isPositive = hasDelta && delta! > 0;
  const isNegative = hasDelta && delta! < 0;
  const isGood = hasDelta && ((positiveIsGood && isPositive) || (!positiveIsGood && isNegative));
  const isBad = hasDelta && ((positiveIsGood && isNegative) || (!positiveIsGood && isPositive));

  const t = tone ? TONES[tone] : null;
  const sparkData = (spark ?? []).map((v, i) => ({ i, v }));

  return (
    <div className="glass rounded-2xl p-3 sm:p-4 shadow-card hover:shadow-glow transition-shadow relative overflow-hidden">
      {t && <div className={cn("pointer-events-none absolute inset-0 bg-gradient-to-br to-transparent", t.wash)} />}
      <div className="relative">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs text-muted-foreground truncate">{label}</div>
            <div className="text-xl sm:text-2xl font-display font-bold mt-1 tracking-tight">{value}</div>
            {hint && <div className="text-[11px] text-muted-foreground mt-0.5 truncate">{hint}</div>}
          </div>
          <div className={cn(
            "h-8 w-8 sm:h-9 sm:w-9 rounded-xl flex items-center justify-center shrink-0",
            t ? t.chip : "bg-primary/10 text-primary",
          )}>
            <Icon className="h-4 w-4" />
          </div>
        </div>
        <div className="mt-3 flex items-end justify-between gap-2">
          {hasDelta ? (
            <span className={cn(
              "inline-flex items-center gap-0.5 text-[11px] font-medium rounded-full px-1.5 py-0.5",
              isGood && "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
              isBad && "bg-red-500/15 text-red-600 dark:text-red-400",
              !isGood && !isBad && "bg-muted text-muted-foreground",
            )}>
              {isPositive ? <ArrowUpRight className="h-3 w-3" /> : isNegative ? <ArrowDownRight className="h-3 w-3" /> : <Minus className="h-3 w-3" />}
              {fmtPct(Math.abs(delta!), 1)}
            </span>
          ) : <span />}
          {sparkData.length > 1 && (
            <div className="hidden sm:block h-8 w-24">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={sparkData}>
                  <Line type="monotone" dataKey="v" stroke={t ? t.stroke : "var(--primary)"} strokeWidth={1.5} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
        {footer && (
          <div className="mt-2 pt-2 border-t border-glass-border/60 flex items-center justify-between gap-2">
            <span className="text-[11px] text-muted-foreground truncate">{footer.label}</span>
            <span className={cn(
              "text-[11px] font-semibold tabular-nums rounded-full px-1.5 py-0.5 shrink-0",
              footer.tone === "warn" && "bg-amber-500/15 text-amber-600 dark:text-amber-400",
              footer.tone === "good" && "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
              (!footer.tone || footer.tone === "muted") && "bg-muted text-muted-foreground",
            )}>
              {footer.value}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
