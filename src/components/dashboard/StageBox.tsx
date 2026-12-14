import { memo } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { fmtNumber, KPI_TONE_STYLES as TONES, type KpiTone } from "@/lib/dashboard";

export interface StageBoxProps {
  label: string;
  count: number;
  icon: LucideIcon;
  tone: KpiTone;
  secondaryText?: string;
  secondaryAlert?: boolean;
  selected?: boolean;
  loading?: boolean;
  stageKey?: string;
  onClick: () => void;
}

export const StageBox = memo(function StageBox({
  label,
  count,
  icon: Icon,
  tone,
  secondaryText,
  secondaryAlert,
  selected = false,
  loading = false,
  stageKey,
  onClick,
}: StageBoxProps) {
  const t = TONES[tone];

  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      data-stage={stageKey}
      className={cn(
        "group relative w-full h-full min-h-[162px] glass rounded-2xl px-3.5 py-4 shadow-card hover:shadow-glow hover:border-primary/45 hover:-translate-y-0.5 active:translate-y-0 transition-[transform,box-shadow,border-color] duration-200 overflow-hidden flex flex-col items-center justify-between text-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        selected && "ring-2 ring-primary/60 border-primary/60 shadow-glow",
      )}
    >
      {/* Subtle stage-specific colour wash matching Main Dashboard KpiCard */}
      <div
        className={cn(
          "pointer-events-none absolute inset-0 bg-gradient-to-br to-transparent opacity-100",
          t.wash,
        )}
      />

      <div className="relative z-10 w-full flex flex-col items-center text-center gap-1.5">
        {/* 1. Coloured circular icon chip */}
        <div
          className={cn(
            "h-9 w-9 rounded-full flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105",
            t.chip,
          )}
        >
          <Icon className="h-4 w-4" />
        </div>

        {/* 2. Stage label */}
        <div className="mt-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground group-hover:text-foreground transition-colors truncate max-w-full">
          {label}
        </div>

        {/* 3. Large KPI value */}
        <div className="my-0.5">
          {loading ? (
            <div className="h-8 w-16 mx-auto rounded-lg bg-muted animate-pulse" />
          ) : (
            <span className="text-2xl xl:text-[30px] font-display font-bold tracking-tight tabular-nums text-foreground leading-none">
              {fmtNumber(count)}
            </span>
          )}
        </div>

        {/* 4. Secondary KPI information */}
        <div className="min-h-[16px] max-w-full px-1">
          {loading ? (
            <div className="h-3 w-24 mx-auto rounded bg-muted/70 animate-pulse" />
          ) : secondaryText ? (
            <p
              className={cn(
                "text-[11px] truncate tabular-nums",
                secondaryAlert
                  ? "text-rose-600 dark:text-rose-400 font-medium"
                  : "text-muted-foreground",
              )}
              title={secondaryText}
            >
              {secondaryText}
            </p>
          ) : null}
        </div>

        {/* 5. Small muted "View details →" cue */}
        <div className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground/85 group-hover:text-foreground transition-colors">
          <span>View details</span>
          <span
            aria-hidden="true"
            className="transition-transform duration-200 group-hover:translate-x-0.5"
          >
            →
          </span>
        </div>
      </div>
    </button>
  );
});
