import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Download,
  Info,
  Maximize2,
  Minimize2,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import { Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { TOOLTIP_STYLE, chartColor, fmtNumber, fmtPct } from "@/lib/dashboard";
import {
  exportFlowStageToExcel,
  exportPrioritySectionToExcel,
  filterDrilldownRecords,
  type DrilldownFilterTag,
  type StageDrilldownData,
} from "@/lib/flow-dashboard";

const PAGE_SIZE = 12;

interface FlowDrilldownPanelProps {
  stageLabel: string;
  data: StageDrilldownData | undefined;
  isLoading: boolean;
  isError: boolean;
  errorMessage?: string;
  onRetry: () => void;
  onClose: () => void;
  expanded: boolean;
  onToggleExpand: () => void;
  workspaceSlug?: string;
  dateRangeLabel: string;
}

function toneBarClass(tone?: "good" | "warn" | "bad" | "neutral", flow?: "sales" | "stock") {
  switch (tone) {
    case "good":
      return "bg-emerald-500";
    case "warn":
      return "bg-amber-500";
    case "bad":
      return "bg-red-500";
    default:
      return flow === "stock" ? "bg-sky-500" : "bg-rose-500";
  }
}

function tonePillClass(tone?: "good" | "warn" | "bad" | "neutral") {
  switch (tone) {
    case "good":
      return "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300";
    case "warn":
      return "bg-amber-500/15 text-amber-700 dark:text-amber-300";
    case "bad":
      return "bg-red-500/15 text-red-700 dark:text-red-300";
    default:
      return "bg-muted text-foreground";
  }
}

function toneTextClass(tone?: "good" | "warn" | "bad" | "neutral") {
  switch (tone) {
    case "good":
      return "text-emerald-600 dark:text-emerald-400";
    case "warn":
      return "text-amber-600 dark:text-amber-400";
    case "bad":
      return "text-red-600 dark:text-red-400";
    default:
      return "text-foreground";
  }
}

export function FlowDrilldownPanel({
  stageLabel,
  data,
  isLoading,
  isError,
  errorMessage,
  onRetry,
  onClose,
  expanded,
  onToggleExpand,
  workspaceSlug,
  dateRangeLabel,
}: FlowDrilldownPanelProps) {
  const [activeTag, setActiveTag] = useState<DrilldownFilterTag | null>(null);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 180);
  const [page, setPage] = useState(1);
  const [priorityTabId, setPriorityTabId] = useState<string>("all");
  const [priorityPage, setPriorityPage] = useState(1);
  const recordsRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setActiveTag(null);
    setSearch("");
    setPage(1);
    setPriorityTabId(data?.prioritySection?.defaultTabId ?? "all");
    setPriorityPage(1);
  }, [data?.stage, data?.prioritySection?.defaultTabId]);

  useEffect(() => {
    setPage(1);
  }, [activeTag, search]);

  useEffect(() => {
    setPriorityPage(1);
  }, [priorityTabId]);

  const activeRecordSet = useMemo(() => {
    if (!data || !activeTag?.recordSet) return undefined;
    return data.extraRecordSets?.[activeTag.recordSet];
  }, [data, activeTag]);

  const activeColumns = activeRecordSet?.columns ?? data?.columns ?? [];

  const filteredRecords = useMemo(() => {
    if (!data) return [];
    const sourceRecords = activeRecordSet?.records ?? data.records;
    return filterDrilldownRecords(sourceRecords, activeTag, debouncedSearch);
  }, [data, activeRecordSet, activeTag, debouncedSearch]);

  const priorityFilteredRecords = useMemo(() => {
    const sec = data?.prioritySection;
    if (!sec) return [];
    const tab = sec.tabs.find((t) => t.id === priorityTabId) ?? sec.tabs[0];
    return filterDrilldownRecords(sec.records, tab?.filterTag ?? null, "");
  }, [data?.prioritySection, priorityTabId]);

  const totalPages = Math.max(1, Math.ceil(filteredRecords.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = filteredRecords.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const priorityTotalPages = Math.max(1, Math.ceil(priorityFilteredRecords.length / 8));
  const safePriorityPage = Math.min(priorityPage, priorityTotalPages);
  const priorityPageRows = priorityFilteredRecords.slice(
    (safePriorityPage - 1) * 8,
    safePriorityPage * 8,
  );

  const isTagSelected = (tag: DrilldownFilterTag | undefined) =>
    !!tag &&
    activeTag?.key === tag.key &&
    activeTag?.value === tag.value &&
    (activeTag?.recordSet ?? "") === (tag.recordSet ?? "");

  const handleSelectTag = (tag: DrilldownFilterTag | undefined) => {
    if (!tag) return;
    setActiveTag((prev) =>
      prev &&
      prev.key === tag.key &&
      prev.value === tag.value &&
      (prev.recordSet ?? "") === (tag.recordSet ?? "")
        ? null
        : tag,
    );
    setTimeout(() => {
      recordsRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }, 30);
  };

  // Preserve interactive donut charts (e.g., Cash vs Finance on Invoice, Fitting Status on Allocation / Full Fit)
  const donutChart = data?.charts.find((c) => c.kind === "donut" && c.data.length > 0);
  const barOrLineCharts = (data?.charts ?? []).filter(
    (c) => c.kind !== "donut" && c.data.length > 0,
  );

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Sticky Drawer Header (Matches Lovable Reference) */}
      <div className="shrink-0 px-5 py-4 border-b border-border/70 bg-card/60">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-bold tracking-tight text-foreground truncate">
              {stageLabel} — {isLoading ? "…" : fmtNumber(data?.totalCount ?? 0)}
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5 tabular-nums">
              {data?.headerScopeLabel ??
                (data?.flow === "stock" ? "Current stock position" : dateRangeLabel)}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onToggleExpand}
              className="hidden sm:inline-flex h-7 w-7 p-0 rounded-full text-muted-foreground hover:text-foreground"
              aria-label={expanded ? "Restore drawer width" : "Expand drawer width"}
              title={expanded ? "Compact drawer" : "Wider view"}
            >
              {expanded ? (
                <Minimize2 className="h-3.5 w-3.5" />
              ) : (
                <Maximize2 className="h-3.5 w-3.5" />
              )}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onClose}
              className="h-7 w-7 p-0 rounded-full border border-border/70 text-muted-foreground hover:text-foreground"
              aria-label="Close drawer"
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>

        {data && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                exportFlowStageToExcel(data, filteredRecords, workspaceSlug, activeColumns)
              }
              className="h-7 px-2.5 text-xs gap-1.5"
            >
              <Download className="h-3.5 w-3.5" />
              Excel
            </Button>
          </div>
        )}
      </div>

      {/* Independent Scrollable Drawer Content */}
      <div className="flex-1 overflow-y-auto scrollbar-thin px-5 py-4 space-y-6">
        {isLoading && (
          <div className="space-y-4">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="space-y-1.5">
                <div className="h-3.5 w-full rounded bg-muted/70 animate-pulse" />
                <div className="h-1.5 w-full rounded-full bg-muted/50 animate-pulse" />
              </div>
            ))}
          </div>
        )}

        {isError && !isLoading && (
          <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-center space-y-2.5">
            <AlertCircle className="h-6 w-6 text-destructive mx-auto" />
            <p className="text-xs text-muted-foreground">
              {errorMessage || "Failed to load stage analytics."}
            </p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onRetry}
              className="h-7 text-xs gap-1"
            >
              <RefreshCw className="h-3 w-3" />
              Retry
            </Button>
          </div>
        )}

        {!isLoading && !isError && data && (
          <>
            {/* Summary KPI Bars */}
            {data.kpis.length > 0 && (
              <div className="space-y-1.5">
                <h3 className="text-xs font-semibold text-foreground">Summary</h3>
                <div className="grid grid-cols-2 gap-2">
                  {data.kpis.map((k) => {
                    const isActive = isTagSelected(k.filterTag);
                    return (
                      <button
                        key={k.key}
                        type="button"
                        disabled={!k.filterTag}
                        onClick={() => handleSelectTag(k.filterTag)}
                        className={cn(
                          "rounded-xl border border-border/70 bg-card/60 p-2.5 text-left transition-colors",
                          k.filterTag && "cursor-pointer hover:bg-muted/45",
                          !k.filterTag && "cursor-default",
                          isActive && "ring-1 ring-primary border-primary/50 bg-primary/10",
                        )}
                      >
                        <div className="text-[11px] text-muted-foreground truncate">{k.label}</div>
                        <div
                          className={cn(
                            "text-lg font-bold tabular-nums mt-0.5",
                            toneTextClass(k.tone),
                          )}
                        >
                          {typeof k.value === "number" ? fmtNumber(k.value) : k.value}
                        </div>
                        {k.sub && (
                          <div className="text-[10px] text-muted-foreground truncate">{k.sub}</div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Compact Interactive Donut Chart (e.g., Cash vs Finance on Invoice) */}
            {donutChart && (
              <div className="space-y-1.5">
                <h3 className="text-xs font-semibold text-foreground">{donutChart.title}</h3>
                <div className="h-44 w-full rounded-xl border border-border/60 bg-card/40 p-2">
                  <ResponsiveContainer width="100%" height="100%" minWidth={1} minHeight={1}>
                    <PieChart>
                      <Pie
                        data={donutChart.data}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={38}
                        outerRadius={60}
                        paddingAngle={2}
                        isAnimationActive={false}
                        className="cursor-pointer"
                        onClick={(entry) => {
                          if (entry?.filterTag) handleSelectTag(entry.filterTag);
                        }}
                      >
                        {donutChart.data.map((d, i) => (
                          <Cell
                            key={d.name}
                            fill={d.color ?? chartColor(i)}
                            stroke="var(--card)"
                            strokeWidth={2}
                          />
                        ))}
                      </Pie>
                      <Tooltip
                        contentStyle={TOOLTIP_STYLE}
                        formatter={(value: number, name: string) => [fmtNumber(value), name]}
                      />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            {/* Ageing / Distribution Charts rendered as compact horizontal progress bars (Image 2 style) */}
            {barOrLineCharts.map((chart) => {
              const maxV = Math.max(1, ...chart.data.map((d) => d.value));
              const items = chart.data.slice(0, 12);
              return (
                <div key={chart.id} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-xs font-semibold text-foreground">{chart.title}</h3>
                      {chart.subtitle && (
                        <p className="text-[10px] text-muted-foreground">{chart.subtitle}</p>
                      )}
                    </div>
                    {chart.badge && (
                      <span className="shrink-0 rounded-full border border-border/70 bg-muted/50 px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                        {chart.badge}
                      </span>
                    )}
                  </div>
                  <div className="space-y-0.5">
                    {items.map((pt) => {
                      const active = isTagSelected(pt.filterTag);
                      const pct = (pt.value / maxV) * 100;
                      return (
                        <button
                          key={pt.name}
                          type="button"
                          disabled={!pt.filterTag}
                          onClick={() => handleSelectTag(pt.filterTag)}
                          className={cn(
                            "w-full text-left py-1.5 px-1.5 -mx-1.5 rounded-lg transition-colors",
                            pt.filterTag && "cursor-pointer hover:bg-muted/45",
                            !pt.filterTag && "cursor-default",
                            active && "bg-primary/12 ring-1 ring-primary/40",
                          )}
                        >
                          <div className="flex items-baseline justify-between gap-2 text-xs">
                            <span
                              className={cn(
                                "truncate font-medium",
                                pt.tone === "bad" && pt.value > 0
                                  ? "text-red-600 dark:text-red-400"
                                  : "text-foreground/90",
                              )}
                            >
                              {pt.name}
                            </span>
                            <span
                              className={cn(
                                "shrink-0 font-semibold tabular-nums",
                                pt.tone === "bad" && pt.value > 0
                                  ? "text-red-600 dark:text-red-400"
                                  : "text-foreground",
                              )}
                            >
                              {fmtNumber(pt.value)}
                            </span>
                          </div>
                          <div className="mt-1.5 h-1.5 w-full rounded-full bg-muted/60 overflow-hidden">
                            <div
                              className={cn(
                                "h-full rounded-full transition-all duration-300",
                                pt.tone
                                  ? toneBarClass(pt.tone, data.flow)
                                  : data.flow === "stock"
                                    ? "bg-emerald-500"
                                    : "bg-rose-500",
                              )}
                              style={{ width: `${pt.value > 0 ? Math.max(2, pct) : 0}%` }}
                            />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}

            {/* Breakdown Matrices in Compact Horizontal Progress-Bar Style */}
            {data.matrices.map((m) => {
              const maxCount = Math.max(
                1,
                ...m.rows.map((r) => Math.max(r.count, r.secondary ?? 0)),
              );
              return (
                <div key={m.id} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-xs font-semibold text-foreground">{m.title}</h3>
                      {m.subtitle && (
                        <p className="text-[10px] text-muted-foreground">{m.subtitle}</p>
                      )}
                    </div>
                    {m.badge && (
                      <span className="shrink-0 rounded-full border border-border/70 bg-muted/50 px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                        {m.badge}
                      </span>
                    )}
                  </div>
                  {m.rows.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No records in this breakdown</p>
                  ) : (
                    <div className="space-y-0.5">
                      {m.rows.slice(0, 20).map((row) => {
                        const selected = isTagSelected(row.filterTag);
                        const pct = (row.count / maxCount) * 100;
                        return (
                          <button
                            key={row.key}
                            type="button"
                            disabled={!row.filterTag}
                            onClick={() => handleSelectTag(row.filterTag)}
                            className={cn(
                              "w-full text-left py-1.5 px-1.5 -mx-1.5 rounded-lg transition-colors",
                              row.filterTag && "cursor-pointer hover:bg-muted/45",
                              !row.filterTag && "cursor-default",
                              selected && "bg-primary/12 ring-1 ring-primary/40",
                            )}
                          >
                            <div className="flex items-baseline justify-between gap-2 text-xs">
                              <span
                                className={cn(
                                  "truncate font-medium",
                                  row.tone === "bad" && row.count > 0
                                    ? "text-red-600 dark:text-red-400"
                                    : "text-foreground/90",
                                )}
                              >
                                {row.label}
                                {row.subLabel && (
                                  <span className="ml-1 text-[10px] font-normal text-muted-foreground">
                                    · {row.subLabel}
                                  </span>
                                )}
                              </span>
                              <span
                                className={cn(
                                  "shrink-0 font-semibold tabular-nums",
                                  row.tone === "bad" && row.count > 0
                                    ? "text-red-600 dark:text-red-400"
                                    : "text-foreground",
                                )}
                              >
                                {fmtNumber(row.count)}
                                {row.secondary != null && m.secondaryHeader && (
                                  <span className="ml-1 text-[10px] font-normal text-muted-foreground">
                                    / {fmtNumber(row.secondary)}
                                  </span>
                                )}
                                {row.pct != null && row.secondary == null && (
                                  <span className="ml-1 text-[10px] font-normal text-muted-foreground">
                                    ({fmtPct(row.pct, 0)})
                                  </span>
                                )}
                              </span>
                            </div>
                            <div className="mt-1.5 h-1.5 w-full rounded-full bg-muted/60 overflow-hidden">
                              <div
                                className={cn(
                                  "h-full rounded-full transition-all duration-300",
                                  toneBarClass(row.tone, data.flow),
                                )}
                                style={{ width: `${row.count > 0 ? Math.max(2, pct) : 0}%` }}
                              />
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}

            {/* Multi-Column Pivot & Comparison Matrices (with sticky headers and clickable cells) */}
            {(data.pivotTables ?? []).map((pt) => (
              <div key={pt.id} className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-xs font-semibold text-foreground">{pt.title}</h3>
                    {pt.subtitle && (
                      <p className="text-[10px] text-muted-foreground">{pt.subtitle}</p>
                    )}
                  </div>
                  {pt.badge && (
                    <span className="shrink-0 rounded-full border border-border/70 bg-muted/50 px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                      {pt.badge}
                    </span>
                  )}
                </div>

                {pt.summaryStats && pt.summaryStats.length > 0 && (
                  <div className="grid grid-cols-2 gap-1.5">
                    {pt.summaryStats.map((stat) => {
                      const active = isTagSelected(stat.filterTag);
                      return (
                        <button
                          key={stat.label}
                          type="button"
                          disabled={!stat.filterTag}
                          onClick={() => handleSelectTag(stat.filterTag)}
                          className={cn(
                            "rounded-lg border border-border/70 bg-card/50 px-2.5 py-1.5 text-left transition-colors",
                            stat.filterTag && "cursor-pointer hover:bg-muted/45",
                            !stat.filterTag && "cursor-default",
                            active && "ring-1 ring-primary border-primary/50 bg-primary/10",
                          )}
                        >
                          <div className="text-[10px] text-muted-foreground truncate">
                            {stat.label}
                          </div>
                          <div
                            className={cn(
                              "text-sm font-bold tabular-nums",
                              toneTextClass(stat.tone),
                            )}
                          >
                            {typeof stat.value === "number" ? fmtNumber(stat.value) : stat.value}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {pt.rows.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No records in this matrix</p>
                ) : (
                  <div className="max-h-72 overflow-auto rounded-lg border border-border/70 bg-card/40 scrollbar-thin">
                    <table className="w-full border-collapse text-[11px]">
                      <thead className="sticky top-0 z-10 bg-card/95 backdrop-blur border-b border-border/70">
                        <tr>
                          <th className="py-1.5 px-2 text-left font-semibold text-muted-foreground whitespace-nowrap">
                            {pt.rowHeader}
                          </th>
                          {pt.columns.map((col) => (
                            <th
                              key={col.key}
                              className={cn(
                                "py-1.5 px-1.5 text-right font-semibold whitespace-nowrap",
                                col.tone ? toneTextClass(col.tone) : "text-muted-foreground",
                              )}
                            >
                              {col.label}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/40">
                        {pt.rows.map((row) => (
                          <tr
                            key={row.key}
                            className={cn(
                              row.isTotal
                                ? "bg-muted/40 font-semibold border-t border-border/80"
                                : "hover:bg-muted/25",
                            )}
                          >
                            <td className="py-1.5 px-2 text-left text-foreground/95 max-w-[140px]">
                              <div className="truncate font-medium" title={row.label}>
                                {row.label}
                              </div>
                              {row.subLabel && (
                                <div className="truncate text-[10px] text-muted-foreground">
                                  {row.subLabel}
                                </div>
                              )}
                            </td>
                            {row.cells.map((cell, cIdx) => {
                              const selected = isTagSelected(cell.filterTag);
                              const formatted =
                                typeof cell.value === "number" ? fmtNumber(cell.value) : cell.value;
                              return (
                                <td
                                  key={`${row.key}-${cIdx}`}
                                  className="py-1 px-1 text-right tabular-nums whitespace-nowrap"
                                >
                                  {cell.filterTag ? (
                                    <button
                                      type="button"
                                      onClick={() => handleSelectTag(cell.filterTag)}
                                      className={cn(
                                        "inline-flex items-center justify-end min-w-[24px] rounded px-1.5 py-0.5 font-semibold transition-colors cursor-pointer hover:bg-muted/70",
                                        toneTextClass(cell.tone),
                                        selected && "bg-primary/20 ring-1 ring-primary",
                                      )}
                                    >
                                      {formatted}
                                    </button>
                                  ) : (
                                    <span
                                      className={cn(
                                        "inline-block px-1.5 py-0.5 font-medium",
                                        toneTextClass(cell.tone),
                                      )}
                                    >
                                      {formatted}
                                    </span>
                                  )}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            ))}

            {/* Priority Section (e.g., Not Yet Fitted – Priority Queue on Full Fitting) */}
            {data.prioritySection && (
              <div className="space-y-2 pt-2 border-t border-border/60">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-xs font-semibold text-foreground">
                      {data.prioritySection.title}
                    </h3>
                    {data.prioritySection.subtitle && (
                      <p className="text-[10px] text-muted-foreground">
                        {data.prioritySection.subtitle}
                      </p>
                    )}
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      exportPrioritySectionToExcel(
                        data.prioritySection!,
                        priorityFilteredRecords,
                        workspaceSlug,
                      )
                    }
                    className="h-6 px-2 text-[10px] gap-1 shrink-0"
                  >
                    <Download className="h-3 w-3" />
                    Excel
                  </Button>
                </div>

                {/* Filter Tabs */}
                <div className="flex flex-wrap gap-1.5">
                  {data.prioritySection.tabs.map((tab) => {
                    const active = priorityTabId === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setPriorityTabId(tab.id)}
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer",
                          active
                            ? "border-primary/60 bg-primary/15 text-foreground"
                            : "border-border/70 bg-card/50 text-muted-foreground hover:bg-muted/45 hover:text-foreground",
                        )}
                      >
                        <span>{tab.label}</span>
                        <span
                          className={cn(
                            "rounded px-1 py-0.25 text-[10px] font-bold tabular-nums",
                            tonePillClass(tab.tone),
                          )}
                        >
                          {fmtNumber(tab.count)}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {priorityPageRows.length === 0 ? (
                  <p className="rounded-lg border border-border/60 p-3 text-center text-xs text-muted-foreground">
                    All vehicles in this view are fully fitted.
                  </p>
                ) : (
                  <>
                    <div className="max-h-72 overflow-auto rounded-lg border border-border/70 bg-card/40 scrollbar-thin">
                      <table className="w-full border-collapse text-[11px]">
                        <thead className="sticky top-0 z-10 bg-card/95 backdrop-blur border-b border-border/70">
                          <tr>
                            {data.prioritySection.columns.map((c) => (
                              <th
                                key={c.key}
                                className={cn(
                                  "py-1.5 px-2 font-semibold text-muted-foreground whitespace-nowrap",
                                  c.align === "right" ? "text-right" : "text-left",
                                )}
                              >
                                {c.label}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border/40">
                          {priorityPageRows.map((rec) => (
                            <tr key={rec.id} className="hover:bg-muted/25">
                              {data.prioritySection!.columns.map((c) => {
                                const val = String(rec.cells[c.key] ?? "—");
                                return (
                                  <td
                                    key={c.key}
                                    className={cn(
                                      "py-1.5 px-2 whitespace-nowrap",
                                      c.align === "right" ? "text-right tabular-nums" : "text-left",
                                      c.key === "frame" && "font-mono text-[10px]",
                                    )}
                                  >
                                    {c.key === "allocState" ? (
                                      <span
                                        className={cn(
                                          "rounded px-1.5 py-0.5 text-[10px] font-semibold",
                                          tonePillClass(rec.statusTone),
                                        )}
                                      >
                                        {val}
                                      </span>
                                    ) : (
                                      val
                                    )}
                                  </td>
                                );
                              })}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {priorityTotalPages > 1 && (
                      <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                        <span>
                          Showing {fmtNumber(priorityFilteredRecords.length)} vehicles · Page{" "}
                          {safePriorityPage} / {priorityTotalPages}
                        </span>
                        <div className="flex items-center gap-1">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={safePriorityPage <= 1}
                            onClick={() => setPriorityPage((p) => Math.max(1, p - 1))}
                            className="h-6 px-2 text-[11px]"
                          >
                            Prev
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={safePriorityPage >= priorityTotalPages}
                            onClick={() =>
                              setPriorityPage((p) => Math.min(priorityTotalPages, p + 1))
                            }
                            className="h-6 px-2 text-[11px]"
                          >
                            Next
                          </Button>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {/* Notes */}
            {data.notes.length > 0 && (
              <div className="rounded-lg border border-border/60 bg-muted/30 p-2.5 text-[11px] text-muted-foreground flex items-start gap-2">
                <Info className="h-3.5 w-3.5 shrink-0 text-primary mt-0.5" />
                <div className="space-y-1">
                  {data.notes.map((n, i) => (
                    <p key={i}>{n}</p>
                  ))}
                </div>
              </div>
            )}

            {/* Compact Drill-Down Customer / Vehicle Records */}
            <div ref={recordsRef} className="pt-4 border-t border-border/70 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <h3 className="text-xs font-semibold text-foreground">
                    {activeRecordSet?.title ?? "Records"} ({fmtNumber(filteredRecords.length)})
                  </h3>
                  {activeTag && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-primary/40 bg-primary/12 px-2 py-0.5 text-[10px] font-medium text-primary">
                      {activeTag.label ?? activeTag.value}
                      <button
                        type="button"
                        onClick={() => setActiveTag(null)}
                        className="cursor-pointer hover:opacity-75"
                        aria-label="Clear filter"
                      >
                        <X className="h-2.5 w-2.5" />
                      </button>
                    </span>
                  )}
                </div>
              </div>

              <div className="relative">
                <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search customer, frame, model..."
                  className="h-8 pl-8 text-xs"
                />
              </div>

              {pageRows.length === 0 ? (
                <div className="rounded-lg border border-border/60 p-5 text-center text-xs text-muted-foreground">
                  No matching records found.
                </div>
              ) : (
                <div className="space-y-1.5">
                  {pageRows.map((rec) => {
                    const primaryCol = activeColumns[0];
                    const secondaryCol = activeColumns[1] ?? activeColumns[0];
                    const statusCol = activeColumns.find(
                      (c) =>
                        c.key === "status" ||
                        c.key === "state" ||
                        c.key === "fittingStatus" ||
                        c.key === "allocState" ||
                        c.key === "velocity",
                    );
                    const detailCols = activeColumns.filter(
                      (c) =>
                        c.key !== primaryCol?.key &&
                        c.key !== secondaryCol?.key &&
                        c.key !== statusCol?.key,
                    );
                    return (
                      <div
                        key={rec.id}
                        className="rounded-lg border border-border/60 bg-card/60 px-3 py-2 text-xs space-y-1 hover:border-border transition-colors"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="font-semibold text-foreground truncate">
                              {String(rec.cells[primaryCol?.key ?? ""] ?? "—")}
                            </span>
                            {secondaryCol && secondaryCol.key !== primaryCol?.key && (
                              <span className="font-mono text-[10px] text-muted-foreground shrink-0">
                                {String(rec.cells[secondaryCol.key] ?? "")}
                              </span>
                            )}
                          </div>
                          {statusCol && (
                            <span
                              className={cn(
                                "shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold",
                                tonePillClass(rec.statusTone),
                              )}
                            >
                              {String(rec.cells[statusCol.key] ?? "—")}
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-muted-foreground">
                          {detailCols.map((col) => (
                            <span key={col.key}>
                              {col.label}:{" "}
                              <strong className="font-medium text-foreground/80">
                                {String(rec.cells[col.key] ?? "—")}
                              </strong>
                            </span>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {totalPages > 1 && (
                <div className="flex items-center justify-between pt-1 text-[11px] text-muted-foreground">
                  <span>
                    Page {safePage} / {totalPages}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={safePage <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="h-7 px-2 text-xs"
                    >
                      Prev
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={safePage >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      className="h-7 px-2 text-xs"
                    >
                      Next
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
