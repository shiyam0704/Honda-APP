import { Fragment, Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import {
  AlertCircle,
  Boxes,
  CalendarCheck,
  CalendarClock,
  ClipboardList,
  FileBadge,
  ReceiptText,
  RefreshCw,
  ShieldCheck,
  Target,
  Truck,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useWorkspace } from "@/hooks/use-workspace";
import { resolveRange, ymd, type KpiTone, type RangePreset } from "@/lib/dashboard";
import {
  DEFAULT_FLOW_FILTERS,
  SALES_FLOW_ORDER,
  STOCK_FLOW_ORDER,
  type FlowFilters,
  type FlowStageKey,
  type FlowStageSummary,
} from "@/lib/flow-dashboard";
import {
  useFlowLeadAnalytics,
  useFlowMasterCatalog,
  useFlowOverview,
  useFlowStageDetail,
} from "@/lib/flow-dashboard.queries";
import { FlowGlobalFilters } from "./FlowGlobalFilters";
import { StageBox } from "@/components/dashboard/StageBox";
import { secondaryLineFor } from "./flow-stage-meta";
import { FlowConnectorArrow } from "./FlowConnectorArrow";

// Lazy-load heavy analytics drawers (recharts + xlsx) strictly on card click
const FlowDrilldownPanel = lazy(() =>
  import("./FlowDrilldownPanel").then((m) => ({ default: m.FlowDrilldownPanel })),
);
const FlowLeadAnalyticsPanel = lazy(() =>
  import("./FlowLeadAnalyticsPanel").then((m) => ({ default: m.FlowLeadAnalyticsPanel })),
);

const ICONS: Record<FlowStageKey, { icon: LucideIcon; tone: KpiTone; label: string }> = {
  lead: { icon: Target, tone: "violet", label: "Lead" },
  booking: { icon: CalendarCheck, tone: "indigo", label: "Booking" },
  allocation: { icon: ClipboardList, tone: "sky", label: "Allocation" },
  invoice: { icon: ReceiptText, tone: "emerald", label: "Invoice" },
  insurance: { icon: ShieldCheck, tone: "amber", label: "Insurance" },
  registration: { icon: FileBadge, tone: "rose", label: "Registration" },
  full_fit: { icon: Wrench, tone: "emerald", label: "Full Fitting" },
  total_stock: { icon: Boxes, tone: "sky", label: "Total Stock" },
  in_transit: { icon: Truck, tone: "amber", label: "In Transit" },
  future_stock: { icon: CalendarClock, tone: "violet", label: "Future Stock" },
};

function placeholderStage(
  key: FlowStageKey,
  label: string,
  flow: "sales" | "stock",
): FlowStageSummary {
  return {
    key,
    label,
    flow,
    count: 0,
    subtitle: "Loading...",
  };
}

function formatRangeSubtitle(filters: FlowFilters): string {
  if (filters.preset === "all") return "All Time";
  try {
    const r = resolveRange(filters.preset, filters.from, filters.to);
    const fromFmt = format(parseISO(ymd(r.from)), "dd-MM-yyyy");
    const toFmt = format(parseISO(ymd(r.to)), "dd-MM-yyyy");
    return `${fromFmt} to ${toFmt}`;
  } catch {
    return "Selected Period";
  }
}

interface FlowDashboardViewProps {
  initialPreset?: RangePreset;
  initialFrom?: string;
  initialTo?: string;
  initialDealerId?: string;
  initialBranchId?: string;
}

export function FlowDashboardView({
  initialPreset,
  initialFrom,
  initialTo,
  initialDealerId,
  initialBranchId,
}: FlowDashboardViewProps) {
  const { currentWorkspace, hasPermission, hasModule, scope: userScope, user } = useWorkspace();
  const queryClient = useQueryClient();
  const wsId = currentWorkspace?.id;
  const containerRef = useRef<HTMLDivElement | null>(null);

  const canSales = hasModule("sales") && hasPermission("sales.view");
  const canStocks = hasModule("stocks") && hasPermission("stocks.view");
  const canLeads = hasModule("leads");

  const defaultScoped = useMemo<FlowFilters>(
    () => ({
      ...DEFAULT_FLOW_FILTERS,
      preset: initialPreset ?? DEFAULT_FLOW_FILTERS.preset,
      from: initialFrom,
      to: initialTo,
      dealerId: initialDealerId,
      branchId: initialBranchId,
    }),
    [initialPreset, initialFrom, initialTo, initialDealerId, initialBranchId],
  );

  const [draftFilters, setDraftFilters] = useState<FlowFilters>(defaultScoped);
  const [appliedFilters, setAppliedFilters] = useState<FlowFilters>(defaultScoped);
  const [selectedStage, setSelectedStage] = useState<FlowStageKey | null>(null);
  const [drawerExpanded, setDrawerExpanded] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const closeDrawer = useCallback(() => {
    setSelectedStage(null);
    setDrawerExpanded(false);
  }, []);

  // Close drawer with Escape key
  useEffect(() => {
    if (!selectedStage) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeDrawer();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedStage, closeDrawer]);

  // Listen to browser fullscreen changes cleanly
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement && containerRef.current?.requestFullscreen) {
        await containerRef.current.requestFullscreen();
      } else if (document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
      } else {
        setIsFullscreen((v) => !v);
      }
    } catch {
      setIsFullscreen((v) => !v);
    }
  }, []);

  const mastersQ = useFlowMasterCatalog(wsId);
  const queryCtx = {
    wsId,
    userId: user?.id,
    timezone: currentWorkspace?.timezone,
    filters: appliedFilters,
    scope: userScope,
    canSales,
    canStocks,
    canLeads,
    masters: mastersQ.data,
  };

  const overviewQ = useFlowOverview(queryCtx);
  const leadAnalyticsQ = useFlowLeadAnalytics(selectedStage === "lead", queryCtx);
  const detailQ = useFlowStageDetail(
    selectedStage && selectedStage !== "lead" ? selectedStage : null,
    queryCtx,
  );

  const handleRefresh = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ["flow-dash"] });
    await overviewQ.refreshLeads();
  }, [queryClient, overviewQ]);

  const handleSelectStage = (stage: FlowStageKey) => {
    setSelectedStage((prev) => (prev === stage ? null : stage));
  };

  const lastUpdatedLabel = useMemo(() => {
    const ts = overviewQ.dataUpdatedAt || Date.now();
    try {
      return format(new Date(ts), "dd MMM, HH:mm");
    } catch {
      return "Live";
    }
  }, [overviewQ.dataUpdatedAt]);

  const dateRangeLabel = useMemo(() => formatRangeSubtitle(appliedFilters), [appliedFilters]);

  const stages = overviewQ.data?.stages;
  const overviewLoading = mastersQ.isLoading || overviewQ.isLoading;
  const showSalesFlow = canSales || canLeads;
  const showStockFlow = canStocks;

  return (
    <div
      ref={containerRef}
      className={cn(
        "w-full space-y-4 min-w-0",
        isFullscreen && "fixed inset-0 z-40 overflow-y-auto bg-background p-4 sm:p-6",
      )}
    >
      {/* Compact Global Filter Bar */}
      <FlowGlobalFilters
        draft={draftFilters}
        applied={appliedFilters}
        onDraftChange={setDraftFilters}
        onApply={() => setAppliedFilters(draftFilters)}
        onReset={() => {
          setDraftFilters(defaultScoped);
          setAppliedFilters(defaultScoped);
        }}
        onRefresh={handleRefresh}
        refreshing={overviewQ.isFetching || detailQ.isFetching || leadAnalyticsQ.isFetching}
        lastUpdatedLabel={lastUpdatedLabel}
        isFullscreen={isFullscreen}
        onToggleFullscreen={toggleFullscreen}
        masters={mastersQ.data}
        scope={userScope}
      />

      {/* API Error Banner */}
      {overviewQ.isError && (
        <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm text-foreground">
            <AlertCircle className="h-4.5 w-4.5 text-destructive shrink-0" />
            <div>
              <p className="font-semibold text-xs sm:text-sm">
                Unable to load Flow Dashboard metrics
              </p>
              <p className="text-xs text-muted-foreground">
                {(overviewQ.error as Error | null)?.message ||
                  "Please verify your connection and retry."}
              </p>
            </div>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => overviewQ.refetch()}
            className="gap-1.5 h-8 text-xs"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </Button>
        </div>
      )}

      {/* Empty permission guard */}
      {!canSales && !canStocks && !canLeads && (
        <div className="glass rounded-2xl p-10 text-center text-sm text-muted-foreground">
          You do not currently have access to Sales or Stock modules in this workspace.
        </div>
      )}

      {/* SECTION 1: SALES FLOW — Full-Width Single Horizontal Row (6 Stages on Desktop/Tablet, Stacked on Mobile) */}
      {showSalesFlow && (
        <section
          aria-label="Sales Flow"
          data-flow-section="sales"
          className="w-full glass rounded-2xl px-4 py-4 sm:px-5 sm:py-5 shadow-card"
        >
          <h2 className="mb-3 text-center text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
            Sales Flow
          </h2>
          <div className="md:overflow-x-auto py-1.5 px-1 -mx-1 scrollbar-thin">
            <div className="flex w-full flex-col md:flex-row md:min-w-[880px] lg:min-w-0 md:items-stretch">
              {SALES_FLOW_ORDER.map((stageKey, idx) => {
                const meta = ICONS[stageKey];
                const base = stages?.[stageKey] ?? placeholderStage(stageKey, meta.label, "sales");
                const summary = { ...base, label: meta.label };
                const secondary = secondaryLineFor(summary);
                return (
                  <Fragment key={stageKey}>
                    <div className="w-full md:flex-1 md:min-w-0">
                      <StageBox
                        label={meta.label}
                        count={summary.count}
                        icon={meta.icon}
                        tone={meta.tone}
                        secondaryText={secondary.text}
                        secondaryAlert={secondary.alert}
                        selected={selectedStage === stageKey}
                        loading={overviewLoading}
                        stageKey={stageKey}
                        onClick={() => handleSelectStage(stageKey)}
                      />
                    </div>
                    {idx < SALES_FLOW_ORDER.length - 1 && <FlowConnectorArrow flow="sales" />}
                  </Fragment>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* SECTION 2: STOCK FLOW — Full-Width Single Horizontal Row (4 Stages on Desktop/Tablet, Stacked on Mobile) */}
      {showStockFlow && (
        <section
          aria-label="Stock Flow"
          data-flow-section="stock"
          className="w-full glass rounded-2xl px-4 py-4 sm:px-5 sm:py-5 shadow-card"
        >
          <h2 className="mb-3 text-center text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
            Stock Flow
          </h2>
          <div className="md:overflow-x-auto py-1.5 px-1 -mx-1 scrollbar-thin">
            <div className="flex w-full flex-col md:flex-row md:min-w-[640px] lg:min-w-0 md:items-stretch">
              {STOCK_FLOW_ORDER.map((stageKey, idx) => {
                const meta = ICONS[stageKey];
                const base = stages?.[stageKey] ?? placeholderStage(stageKey, meta.label, "stock");
                const summary = { ...base, label: meta.label };
                const secondary = secondaryLineFor(summary);
                return (
                  <Fragment key={stageKey}>
                    <div className="w-full md:flex-1 md:min-w-0">
                      <StageBox
                        label={meta.label}
                        count={summary.count}
                        icon={meta.icon}
                        tone={meta.tone}
                        secondaryText={secondary.text}
                        secondaryAlert={secondary.alert}
                        selected={selectedStage === stageKey}
                        loading={overviewLoading}
                        stageKey={stageKey}
                        onClick={() => handleSelectStage(stageKey)}
                      />
                    </div>
                    {idx < STOCK_FLOW_ORDER.length - 1 && <FlowConnectorArrow flow="stock" />}
                  </Fragment>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* RIGHT-SIDE SLIDE-OVER ANALYTICS DRAWER */}
      {selectedStage && (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label={`${ICONS[selectedStage].label} analytics drawer`}
        >
          {/* Dark Background Overlay (click outside to close) */}
          <div
            className="fixed inset-0 bg-black/65 backdrop-blur-[2px] transition-opacity"
            onClick={closeDrawer}
            aria-hidden="true"
          />

          {/* Slide-In Drawer Surface */}
          <div
            className={cn(
              "flow-drawer-enter relative z-10 h-full bg-background border-l border-border/80 shadow-2xl flex flex-col overflow-hidden transition-[width] duration-200",
              drawerExpanded ? "w-full sm:w-[760px] max-w-[95vw]" : "w-full sm:w-[420px]",
            )}
          >
            <Suspense
              fallback={
                <div className="p-5 space-y-4">
                  <div className="h-6 w-40 rounded bg-muted animate-pulse" />
                  <div className="grid grid-cols-2 gap-2">
                    <div className="h-16 rounded-xl bg-muted/70 animate-pulse" />
                    <div className="h-16 rounded-xl bg-muted/70 animate-pulse" />
                  </div>
                  <div className="h-32 rounded-xl bg-muted/50 animate-pulse" />
                </div>
              }
            >
              {selectedStage === "lead" ? (
                <FlowLeadAnalyticsPanel
                  data={leadAnalyticsQ.data}
                  leadMeta={leadAnalyticsQ.meta ?? overviewQ.leadMeta}
                  isRefreshing={leadAnalyticsQ.isRefreshing}
                  isLoading={leadAnalyticsQ.isLoading}
                  isError={leadAnalyticsQ.isError}
                  errorMessage={(leadAnalyticsQ.error as Error | null)?.message}
                  onRetry={() => leadAnalyticsQ.refetch()}
                  onClose={closeDrawer}
                  expanded={drawerExpanded}
                  onToggleExpand={() => setDrawerExpanded((v) => !v)}
                  workspaceSlug={currentWorkspace?.slug}
                  dateRangeLabel={dateRangeLabel}
                />
              ) : (
                <FlowDrilldownPanel
                  stageLabel={ICONS[selectedStage].label}
                  data={detailQ.data}
                  isLoading={detailQ.isLoading}
                  isError={detailQ.isError}
                  errorMessage={(detailQ.error as Error | null)?.message}
                  onRetry={() => detailQ.refetch()}
                  onClose={closeDrawer}
                  expanded={drawerExpanded}
                  onToggleExpand={() => setDrawerExpanded((v) => !v)}
                  workspaceSlug={currentWorkspace?.slug}
                  dateRangeLabel={dateRangeLabel}
                />
              )}
            </Suspense>
          </div>
        </div>
      )}
    </div>
  );
}
