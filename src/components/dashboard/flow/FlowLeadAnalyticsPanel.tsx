import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Download,
  ExternalLink,
  Maximize2,
  Minimize2,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { fmtNumber } from "@/lib/dashboard";
import { LeadFreshnessBar } from "@/components/leads/LeadFreshnessBar";
import type { LeadDatasetMeta } from "@/lib/smart-cache";
import {
  exportLeadAnalyticsToExcel,
  filterLeadDrillRecords,
  type LeadAnalyticsResult,
  type LeadDrillFilter,
  type LeadDrillRecord,
  type LeadExportKind,
} from "@/lib/flow-lead-analytics";

const PAGE_SIZE = 12;

interface FlowLeadAnalyticsPanelProps {
  data: LeadAnalyticsResult | undefined;
  leadMeta?: LeadDatasetMeta | null;
  isRefreshing?: boolean;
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

function isSameFilter(a: LeadDrillFilter | null, b: LeadDrillFilter): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

interface MetricBarRowProps {
  label: string;
  value: string | number;
  subLabel?: string;
  pct: number;
  barClass?: string;
  selected?: boolean;
  onClick?: () => void;
}

function MetricBarRow({
  label,
  value,
  subLabel,
  pct,
  barClass = "bg-rose-500",
  selected,
  onClick,
}: MetricBarRowProps) {
  const width = Math.min(100, Math.max(pct > 0 ? 2 : 0, pct));
  const content = (
    <>
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="truncate text-foreground/90 font-medium">
          {label}
          {subLabel && (
            <span className="ml-1.5 text-[10px] font-normal text-muted-foreground">{subLabel}</span>
          )}
        </span>
        <span className="shrink-0 font-semibold tabular-nums text-foreground">
          {typeof value === "number" ? fmtNumber(value) : value}
        </span>
      </div>
      <div className="mt-1.5 h-1.5 w-full rounded-full bg-muted/60 overflow-hidden">
        <div
          className={cn("h-full rounded-full transition-all duration-300", barClass)}
          style={{ width: `${width}%` }}
        />
      </div>
    </>
  );

  if (!onClick) {
    return <div className="py-1.5 px-1.5 rounded-lg">{content}</div>;
  }

  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "w-full text-left py-1.5 px-1.5 -mx-1.5 rounded-lg transition-colors cursor-pointer hover:bg-muted/45",
        selected && "bg-primary/12 ring-1 ring-primary/40",
      )}
    >
      {content}
    </button>
  );
}

type SortField = "enquiryDate" | "customerName" | "followUpCount" | "overdueDays";

export function FlowLeadAnalyticsPanel({
  data,
  leadMeta,
  isRefreshing,
  isLoading,
  isError,
  errorMessage,
  onRetry,
  onClose,
  expanded,
  onToggleExpand,
  workspaceSlug,
  dateRangeLabel,
}: FlowLeadAnalyticsPanelProps) {
  const [activeFilter, setActiveFilter] = useState<LeadDrillFilter | null>(null);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 180);
  const [sortKey, setSortKey] = useState<SortField>("enquiryDate");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);
  const recordsRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setPage(1);
  }, [activeFilter, search, sortKey, sortDir]);

  const handleSelectFilter = (next: LeadDrillFilter) => {
    setActiveFilter((prev) => {
      if (next.kind === "all") return null;
      return prev && isSameFilter(prev, next) ? null : next;
    });
    setTimeout(() => {
      recordsRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }, 30);
  };

  const filteredRecords = useMemo(() => {
    if (!data) return [];
    const base = filterLeadDrillRecords(data.records, activeFilter, debouncedSearch);
    return [...base].sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      const cmp =
        typeof av === "number" || typeof bv === "number"
          ? Number(av ?? -1) - Number(bv ?? -1)
          : String(av ?? "").localeCompare(String(bv ?? ""), undefined, { numeric: true });
      return sortDir === "asc" ? cmp : -cmp;
    });
  }, [data, activeFilter, debouncedSearch, sortKey, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filteredRecords.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = filteredRecords.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const toggleSort = (key: SortField) => {
    if (sortKey === key) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortKey(key);
      setSortDir("desc");
    }
  };

  const handleExport = (kind: LeadExportKind) => {
    if (!data) return;
    exportLeadAnalyticsToExcel(kind, data, filteredRecords, workspaceSlug);
  };

  const openMaxBucket = Math.max(1, ...(data?.countMatrix.map((r) => r.open) ?? [1]));
  const disciplineMax = Math.max(
    1,
    data?.discipline.overdue ?? 0,
    data?.discipline.dueToday ?? 0,
    data?.discipline.upcoming ?? 0,
    data?.discipline.noNextFollowUp ?? 0,
    data?.discipline.notTouched7Plus ?? 0,
  );
  const stageMax = Math.max(1, ...(data?.byStatus.rows.map((r) => r.total) ?? [1]));
  const sourceMax = Math.max(1, ...(data?.bySource.rows.map((r) => r.total) ?? [1]));

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Sticky Drawer Header (Matches Lovable Reference) */}
      <div className="shrink-0 px-5 py-4 border-b border-border/70 bg-card/60 space-y-2.5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-bold tracking-tight text-foreground truncate">
              Lead — {isLoading ? "…" : fmtNumber(data?.totalEnquiries ?? 0)}
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5 tabular-nums">{dateRangeLabel}</p>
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
        <LeadFreshnessBar meta={leadMeta} isRefreshing={isRefreshing} onRefresh={onRetry} compact />

        {/* Header Export Row */}
        {data && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => handleExport("all")}
              className="h-7 px-2.5 text-xs gap-1.5"
              title="Download multi-sheet Excel workbook (Summary, Follow-up Count, Discipline, By Status, By Source, Enquiries)"
            >
              <Download className="h-3.5 w-3.5" />
              Excel
            </Button>
            <button
              type="button"
              onClick={() => handleSelectFilter({ kind: "open", label: "Open Enquiries" })}
              className={cn(
                "rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300 tabular-nums cursor-pointer",
                activeFilter?.kind === "open" && "ring-1 ring-amber-500",
              )}
            >
              Open: {fmtNumber(data.openEnquiries)}
            </button>
            <button
              type="button"
              onClick={() => handleSelectFilter({ kind: "closed", label: "Closed Enquiries" })}
              className={cn(
                "rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300 tabular-nums cursor-pointer",
                activeFilter?.kind === "closed" && "ring-1 ring-emerald-500",
              )}
            >
              Closed: {fmtNumber(data.closedEnquiries)}
            </button>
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
              {errorMessage || "Failed to load Lead enquiries."}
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
            {/* 1. Follow-up count (open enquiries) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-foreground">
                  Follow-up count (open enquiries)
                </h3>
                <button
                  type="button"
                  onClick={() => handleExport("count_matrix")}
                  className="text-[10px] text-muted-foreground hover:text-foreground inline-flex items-center gap-1 cursor-pointer"
                  title="Export Follow-up Count Matrix"
                >
                  <Download className="h-3 w-3" />
                  XLSX
                </button>
              </div>
              <div className="space-y-0.5">
                {data.countMatrix.map((row) => {
                  const f: LeadDrillFilter = {
                    kind: "bucket",
                    bucket: row.bucket,
                    state: "open",
                    label: `${row.label} (Open)`,
                  };
                  const labelLower =
                    row.bucket === "1"
                      ? "1 follow-up"
                      : row.bucket === "5+"
                        ? "5+ follow-ups"
                        : `${row.bucket} follow-ups`;
                  return (
                    <MetricBarRow
                      key={row.bucket}
                      label={labelLower}
                      value={row.open}
                      pct={(row.open / openMaxBucket) * 100}
                      barClass={row.bucket === "0" ? "bg-rose-500" : "bg-rose-500/80"}
                      selected={isSameFilter(activeFilter, f)}
                      onClick={() => handleSelectFilter(f)}
                    />
                  );
                })}
              </div>
            </div>

            {/* 2. Follow-up discipline */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-foreground">Follow-up discipline</h3>
                <button
                  type="button"
                  onClick={() => handleExport("discipline")}
                  className="text-[10px] text-muted-foreground hover:text-foreground inline-flex items-center gap-1 cursor-pointer"
                  title="Export Follow-up Discipline Matrix"
                >
                  <Download className="h-3 w-3" />
                  XLSX
                </button>
              </div>
              <p className="text-[10px] text-muted-foreground">
                Current status as of {data.discipline.asOfDate} for selected period
              </p>
              <div className="space-y-0.5">
                <MetricBarRow
                  label="Overdue next follow-up"
                  value={data.discipline.overdue}
                  pct={(data.discipline.overdue / disciplineMax) * 100}
                  barClass="bg-red-500"
                  selected={
                    activeFilter?.kind === "discipline" && activeFilter.metric === "overdue"
                  }
                  onClick={() =>
                    handleSelectFilter({
                      kind: "discipline",
                      metric: "overdue",
                      label: "Overdue next follow-up",
                    })
                  }
                />
                <MetricBarRow
                  label="Due today"
                  value={data.discipline.dueToday}
                  pct={(data.discipline.dueToday / disciplineMax) * 100}
                  barClass="bg-amber-500"
                  selected={
                    activeFilter?.kind === "discipline" && activeFilter.metric === "dueToday"
                  }
                  onClick={() =>
                    handleSelectFilter({
                      kind: "discipline",
                      metric: "dueToday",
                      label: "Due today",
                    })
                  }
                />
                <MetricBarRow
                  label="Upcoming"
                  value={data.discipline.upcoming}
                  pct={(data.discipline.upcoming / disciplineMax) * 100}
                  barClass="bg-sky-500"
                  selected={
                    activeFilter?.kind === "discipline" && activeFilter.metric === "upcoming"
                  }
                  onClick={() =>
                    handleSelectFilter({
                      kind: "discipline",
                      metric: "upcoming",
                      label: "Upcoming follow-ups",
                    })
                  }
                />
                <MetricBarRow
                  label="No next follow-up date"
                  value={data.discipline.noNextFollowUp}
                  pct={(data.discipline.noNextFollowUp / disciplineMax) * 100}
                  barClass="bg-rose-500/90"
                  selected={
                    activeFilter?.kind === "discipline" && activeFilter.metric === "noNextFollowUp"
                  }
                  onClick={() =>
                    handleSelectFilter({
                      kind: "discipline",
                      metric: "noNextFollowUp",
                      label: "No next follow-up date",
                    })
                  }
                />
                <MetricBarRow
                  label="Not touched in 7+ days"
                  value={data.discipline.notTouched7Plus}
                  pct={(data.discipline.notTouched7Plus / disciplineMax) * 100}
                  barClass="bg-red-500/90"
                  selected={
                    activeFilter?.kind === "discipline" && activeFilter.metric === "notTouched7Plus"
                  }
                  onClick={() =>
                    handleSelectFilter({
                      kind: "discipline",
                      metric: "notTouched7Plus",
                      label: "Not touched in 7+ days",
                    })
                  }
                />
                <MetricBarRow
                  label="Average follow-ups"
                  subLabel={`(${fmtNumber(data.discipline.totalFollowUps)} ÷ ${fmtNumber(data.discipline.totalEnquiries)})`}
                  value={data.discipline.averageFollowUps.toFixed(2)}
                  pct={Math.min(100, (data.discipline.averageFollowUps / 5) * 100)}
                  barClass="bg-emerald-500"
                />
              </div>
            </div>

            {/* 3. By stage */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-foreground">By stage</h3>
                <button
                  type="button"
                  onClick={() => handleExport("status_matrix")}
                  className="text-[10px] text-muted-foreground hover:text-foreground inline-flex items-center gap-1 cursor-pointer"
                  title="Export Status-wise Matrix"
                >
                  <Download className="h-3 w-3" />
                  XLSX
                </button>
              </div>
              {data.byStatus.rows.length === 0 ? (
                <p className="text-xs text-muted-foreground">No enquiries in period</p>
              ) : (
                <div className="space-y-0.5">
                  {data.byStatus.rows.map((row) => {
                    const f: LeadDrillFilter = {
                      kind: "status",
                      status: row.label,
                      label: `Stage: ${row.label}`,
                    };
                    return (
                      <MetricBarRow
                        key={row.key}
                        label={row.label}
                        value={row.total}
                        pct={(row.total / stageMax) * 100}
                        barClass="bg-rose-500"
                        selected={isSameFilter(activeFilter, f)}
                        onClick={() => handleSelectFilter(f)}
                      />
                    );
                  })}
                </div>
              )}
            </div>

            {/* 4. By source */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-foreground">By source</h3>
                <button
                  type="button"
                  onClick={() => handleExport("source_matrix")}
                  className="text-[10px] text-muted-foreground hover:text-foreground inline-flex items-center gap-1 cursor-pointer"
                  title="Export Source-wise Matrix"
                >
                  <Download className="h-3 w-3" />
                  XLSX
                </button>
              </div>
              {data.bySource.rows.length === 0 ? (
                <p className="text-xs text-muted-foreground">No source breakdown available</p>
              ) : (
                <div className="space-y-0.5">
                  {data.bySource.rows.map((row) => {
                    const f: LeadDrillFilter = {
                      kind: "source",
                      source: row.label,
                      label: `Source: ${row.label}`,
                    };
                    return (
                      <MetricBarRow
                        key={row.key}
                        label={row.label}
                        value={row.total}
                        pct={(row.total / sourceMax) * 100}
                        barClass="bg-sky-500"
                        selected={isSameFilter(activeFilter, f)}
                        onClick={() => handleSelectFilter(f)}
                      />
                    );
                  })}
                </div>
              )}
            </div>

            {/* 5. Enquiry Drill-Down Records */}
            <div ref={recordsRef} className="pt-4 border-t border-border/70 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <h3 className="text-xs font-semibold text-foreground">
                    Enquiries ({fmtNumber(filteredRecords.length)})
                  </h3>
                  {activeFilter && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-primary/40 bg-primary/12 px-2 py-0.5 text-[10px] font-medium text-primary">
                      {activeFilter.label}
                      <button
                        type="button"
                        onClick={() => setActiveFilter(null)}
                        className="cursor-pointer hover:opacity-75"
                        aria-label="Clear filter"
                      >
                        <X className="h-2.5 w-2.5" />
                      </button>
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => handleExport("records")}
                  className="text-[10px] text-muted-foreground hover:text-foreground inline-flex items-center gap-1 cursor-pointer"
                >
                  <Download className="h-3 w-3" />
                  Records XLSX
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <div className="relative flex-1">
                  <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <Input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search customer, mobile, enquiry #..."
                    className="h-8 pl-8 text-xs"
                  />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => toggleSort("enquiryDate")}
                  className="h-8 px-2 text-[11px] gap-1 shrink-0"
                  title="Sort by enquiry date"
                >
                  Date
                  {sortKey === "enquiryDate" &&
                    (sortDir === "asc" ? (
                      <ArrowUp className="h-3 w-3" />
                    ) : (
                      <ArrowDown className="h-3 w-3" />
                    ))}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => toggleSort("overdueDays")}
                  className="h-8 px-2 text-[11px] gap-1 shrink-0"
                  title="Sort by overdue days"
                >
                  Overdue
                  {sortKey === "overdueDays" &&
                    (sortDir === "asc" ? (
                      <ArrowUp className="h-3 w-3" />
                    ) : (
                      <ArrowDown className="h-3 w-3" />
                    ))}
                </Button>
              </div>

              {pageRows.length === 0 ? (
                <div className="rounded-lg border border-border/60 p-5 text-center text-xs text-muted-foreground">
                  No enquiries match the active filter.
                </div>
              ) : (
                <div className="space-y-1.5">
                  {pageRows.map((rec: LeadDrillRecord) => (
                    <div
                      key={rec.id}
                      className="rounded-lg border border-border/60 bg-card/60 px-3 py-2 text-xs space-y-1 hover:border-border transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-semibold text-foreground truncate">
                            {rec.customerName}
                          </span>
                          <span className="text-[10px] text-muted-foreground font-mono shrink-0">
                            {workspaceSlug ? (
                              <Link
                                to="/c/$slug/leads/details"
                                params={{ slug: workspaceSlug }}
                                search={{ q: rec.enquiryNo }}
                                className="inline-flex items-center gap-0.5 text-primary hover:underline"
                                title="Open in Lead Data"
                              >
                                {rec.enquiryNo}
                                <ExternalLink className="h-2.5 w-2.5" />
                              </Link>
                            ) : (
                              rec.enquiryNo
                            )}
                          </span>
                        </div>
                        <span
                          className={cn(
                            "shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold",
                            !rec.isOpen
                              ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                              : rec.isOverdue
                                ? "bg-red-500/15 text-red-700 dark:text-red-300"
                                : rec.isDueToday
                                  ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                                  : "bg-sky-500/15 text-sky-700 dark:text-sky-300",
                          )}
                        >
                          {rec.overdueDays != null ? `${rec.overdueDays}d overdue` : rec.status}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-muted-foreground">
                        <span className="tabular-nums">{rec.mobile}</span>
                        <span>· {rec.model}</span>
                        <span>· {rec.executive}</span>
                        <span>· {rec.branch}</span>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-muted-foreground pt-0.5">
                        <span>
                          Date: <strong className="text-foreground/80">{rec.enquiryDate}</strong> ·
                          FUPs: <strong className="text-foreground/80">{rec.followUpCount}</strong>
                        </span>
                        <span>
                          Next:{" "}
                          <strong className="text-foreground/80">
                            {rec.nextFollowUpDate ?? "Not set"}
                          </strong>
                        </span>
                      </div>
                    </div>
                  ))}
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
