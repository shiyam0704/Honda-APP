import {
  startOfDay, endOfDay, startOfWeek, endOfWeek, startOfMonth, endOfMonth,
  subDays, subWeeks, subMonths, differenceInCalendarDays, addDays, format, parseISO,
} from "date-fns";
import { APP_TIMEZONE, nowInTz, instantFromTz, zonedYmd } from "@/lib/format";

export type RangePreset =
  | "all"
  | "today"
  | "yesterday"
  | "this_week"
  | "last_week"
  | "this_month"
  | "last_month"
  | "range";

export interface DateRange { from: Date; to: Date; }

/** Wall-clock day bounds in the app timezone → real UTC instants. */
const dayBounds = (from: Date, to: Date): DateRange => ({
  from: instantFromTz(startOfDay(from), APP_TIMEZONE),
  to: instantFromTz(endOfDay(to), APP_TIMEZONE),
});

export function resolveRange(
  preset: RangePreset,
  from?: string,
  to?: string,
  referenceNow?: Date,
): DateRange {
  // `now` carries the app timezone's wall clock, so every calendar operation
  // below (today, this month, last month, week start) is an India-time calculation.
  const now = referenceNow ?? nowInTz(APP_TIMEZONE);
  switch (preset) {
    case "all":
      return dayBounds(new Date(1970, 0, 1), now);
    case "last_month": {
      const lm = subMonths(now, 1);
      return dayBounds(startOfMonth(lm), endOfMonth(lm));
    }
    case "yesterday": {
      const y = subDays(now, 1);
      return dayBounds(y, y);
    }
    case "this_week":
      return dayBounds(startOfWeek(now, { weekStartsOn: 1 }), endOfWeek(now, { weekStartsOn: 1 }));
    case "last_week": {
      const lw = subWeeks(now, 1);
      return dayBounds(startOfWeek(lw, { weekStartsOn: 1 }), endOfWeek(lw, { weekStartsOn: 1 }));
    }
    case "this_month":
      return dayBounds(startOfMonth(now), endOfMonth(now));
    case "range":
      if (from && to) {
        try { return dayBounds(parseISO(from), parseISO(to)); } catch { /* fall through */ }
      }
      return dayBounds(now, now);
    case "today":
    default:
      return dayBounds(now, now);
  }
}

export function previousPeriod(r: DateRange): DateRange {
  const days = differenceInCalendarDays(parseISO(ymd(r.to)), parseISO(ymd(r.from))) + 1;
  return dayBounds(
    subDays(parseISO(ymd(r.from)), days),
    subDays(parseISO(ymd(r.to)), days),
  );
}


export function pctDelta(curr: number, prev: number): number | null {
  if (!prev) return curr > 0 ? 100 : null;
  return ((curr - prev) / prev) * 100;
}

export function bucketByDay<T>(rows: T[], dateKey: keyof T, range: DateRange): { date: string; items: T[] }[] {
  const start = parseISO(ymd(range.from));
  const days = differenceInCalendarDays(parseISO(ymd(range.to)), start) + 1;
  const buckets: Record<string, T[]> = {};
  for (let i = 0; i < days; i++) {
    buckets[format(addDays(start, i), "yyyy-MM-dd")] = [];
  }
  for (const r of rows) {
    const raw = (r as Record<string, unknown>)[dateKey as string];
    if (!raw) continue;
    // Date-only strings are already calendar days; instants are read in app time.
    const key = typeof raw === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw)
      ? raw
      : ymd(typeof raw === "string" ? parseISO(raw) : (raw as Date));
    if (buckets[key]) buckets[key].push(r);
  }
  return Object.entries(buckets).map(([date, items]) => ({ date, items }));
}

/**
 * `yyyy-MM-dd` in the app timezone (India by default). Date-only columns
 * (invoice_date, booking_date, …) must be compared against the India calendar
 * day, never the UTC day nor the viewer's device day.
 */
export const ymd = (d: Date) => zonedYmd(d, APP_TIMEZONE);


export const fmtNumber = (n: number) => new Intl.NumberFormat("en-IN").format(n || 0);
export const fmtPct = (n: number, digits = 1) => `${(n || 0).toFixed(digits)}%`;

export const PRESET_LABELS: Record<RangePreset, string> = {
  all: "All Time",
  last_month: "Last Month",
  today: "Today",
  yesterday: "Yesterday",
  this_week: "This Week",
  last_week: "Last Week",
  this_month: "This Month",
  range: "Custom Range",
};

/* ── Chart colours ─────────────────────────────────────────────────────── */

export const CHART_COLORS = [
  "var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)",
  "var(--chart-5)", "var(--chart-6)", "var(--chart-7)", "var(--chart-8)",
];

export const chartColor = (i: number) => CHART_COLORS[i % CHART_COLORS.length];

/** Semantic colours for ageing buckets (green → blue → amber → red). */
export const AGE_BUCKET_COLORS: Record<string, string> = {
  "0-30 days": "var(--chart-7)",
  "31-60 days": "var(--chart-6)",
  "61-90 days": "var(--chart-3)",
  "90+ days": "var(--chart-4)",
  "0-30": "var(--chart-7)",
  "31-60": "var(--chart-6)",
  "61-90": "var(--chart-3)",
  "90+": "var(--chart-4)",
  "No date": "var(--muted-foreground)",
};

/** Default label style for values rendered directly on charts. */
export const CHART_LABEL_STYLE = {
  fill: "var(--chart-label)",
  fontSize: 11,
  fontWeight: 600,
} as const;

export const TOOLTIP_STYLE = {
  background: "var(--popover)",
  border: "1px solid var(--border)",
  borderRadius: 12,
  fontSize: 12,
  color: "var(--popover-foreground)",
} as const;

export type KpiTone = "indigo" | "emerald" | "amber" | "sky" | "violet" | "rose";
export const KPI_TONES: KpiTone[] = ["indigo", "emerald", "amber", "sky", "violet", "rose"];
export const kpiTone = (i: number) => KPI_TONES[i % KPI_TONES.length];

export const KPI_TONE_STYLES: Record<KpiTone, { chip: string; wash: string; stroke: string }> = {
  indigo: { chip: "bg-[var(--chart-1)]/15 text-[var(--chart-1)]", wash: "from-[var(--chart-1)]/10", stroke: "var(--chart-1)" },
  emerald: { chip: "bg-[var(--chart-2)]/15 text-[var(--chart-2)]", wash: "from-[var(--chart-2)]/10", stroke: "var(--chart-2)" },
  amber: { chip: "bg-[var(--chart-3)]/15 text-[var(--chart-3)]", wash: "from-[var(--chart-3)]/10", stroke: "var(--chart-3)" },
  sky: { chip: "bg-[var(--chart-6)]/15 text-[var(--chart-6)]", wash: "from-[var(--chart-6)]/10", stroke: "var(--chart-6)" },
  violet: { chip: "bg-[var(--chart-5)]/15 text-[var(--chart-5)]", wash: "from-[var(--chart-5)]/10", stroke: "var(--chart-5)" },
  rose: { chip: "bg-[var(--chart-4)]/15 text-[var(--chart-4)]", wash: "from-[var(--chart-4)]/10", stroke: "var(--chart-4)" },
};
