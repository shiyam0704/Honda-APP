import { useMemo } from "react";
import {
  CalendarIcon,
  Clock,
  Maximize2,
  Minimize2,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PRESET_LABELS, type RangePreset } from "@/lib/dashboard";
import { DEFAULT_FLOW_FILTERS, type FlowFilters } from "@/lib/flow-dashboard";
import type { FlowMasterCatalog } from "@/lib/flow-dashboard.queries";
import { effectiveScope, isOwnScope, type Scope } from "@/lib/scope";
import { cn } from "@/lib/utils";

const FLOW_PRESETS: RangePreset[] = [
  "today",
  "yesterday",
  "this_week",
  "last_week",
  "this_month",
  "last_month",
  "all",
  "range",
];

interface FlowGlobalFiltersProps {
  draft: FlowFilters;
  applied: FlowFilters;
  onDraftChange: (next: FlowFilters) => void;
  onApply: () => void;
  onReset: () => void;
  onRefresh: () => void;
  refreshing?: boolean;
  lastUpdatedLabel: string;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  masters: FlowMasterCatalog | undefined;
  scope: Scope | null | undefined;
}

export function FlowGlobalFilters({
  draft,
  applied,
  onDraftChange,
  onApply,
  onReset,
  onRefresh,
  refreshing,
  lastUpdatedLabel,
  isFullscreen,
  onToggleFullscreen,
  masters,
  scope,
}: FlowGlobalFiltersProps) {
  const eff = effectiveScope(scope);
  const lockDealer = eff.level !== "all" && !!eff.dealerId;
  const lockBranch = (eff.level === "branch" || eff.level === "own") && !!eff.branchId;
  const lockExec = isOwnScope(scope);

  const locations = useMemo(() => masters?.locations ?? [], [masters?.locations]);
  const dealers = useMemo(() => locations.filter((l) => l.kind === "dealer"), [locations]);
  const branches = useMemo(() => {
    const activeDealer = lockDealer ? eff.dealerId : draft.dealerId;
    return locations.filter(
      (l) => l.kind !== "dealer" && (!activeDealer || l.parent_id === activeDealer),
    );
  }, [locations, draft.dealerId, lockDealer, eff.dealerId]);

  const models = useMemo(() => masters?.models ?? [], [masters?.models]);
  const variants = useMemo(() => {
    const allV = masters?.variants ?? [];
    if (!draft.modelName) return allV;
    const matchModel = models.find((m) => m.name.toLowerCase() === draft.modelName!.toLowerCase());
    if (!matchModel) return allV;
    return allV.filter((v) => v.vehicle_model_id === matchModel.id);
  }, [masters?.variants, models, draft.modelName]);

  const colours = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const c of masters?.colours ?? []) {
      const n = c.name.trim();
      if (!n || seen.has(n.toLowerCase())) continue;
      seen.add(n.toLowerCase());
      out.push(n);
    }
    return out.sort((a, b) => a.localeCompare(b));
  }, [masters?.colours]);

  const executives = useMemo(() => {
    const activeDealer = lockDealer ? eff.dealerId : draft.dealerId;
    const activeBranch = lockBranch ? eff.branchId : draft.branchId;
    return (masters?.employees ?? []).filter((e) => {
      if (activeDealer && e.dealer_id && e.dealer_id !== activeDealer) return false;
      if (activeBranch && e.location_id && e.location_id !== activeBranch) return false;
      return true;
    });
  }, [
    masters?.employees,
    draft.dealerId,
    draft.branchId,
    lockDealer,
    lockBranch,
    eff.dealerId,
    eff.branchId,
  ]);

  const hasUnapplied = JSON.stringify(draft) !== JSON.stringify(applied);
  const isDefault = JSON.stringify(applied) === JSON.stringify(DEFAULT_FLOW_FILTERS);

  const customRangeLabel =
    draft.preset === "range" && draft.from && draft.to
      ? `${draft.from} – ${draft.to}`
      : PRESET_LABELS.range;

  const triggerCls =
    "h-10 sm:h-8 w-full bg-background/90 text-sm sm:text-xs sm:px-2.5";

  const activeDateLabel =
    draft.preset === "range" ? customRangeLabel : PRESET_LABELS[draft.preset];

  return (
    <div className="rounded-xl border border-border/70 bg-card/60 px-3 py-2.5 shadow-xs space-y-2 overflow-x-hidden">
      {/* Row 1: Responsive Dropdown Filters (full-width stacked on mobile, compact inline on desktop) */}
      <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center sm:gap-2">
        <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-semibold text-muted-foreground mr-0.5">
          <SlidersHorizontal className="h-3.5 w-3.5 text-primary" />
          <span className="hidden xl:inline">Filters</span>
        </span>

        {/* Date Range (SelectTrigger with horizontal calendar icon + text + chevron) */}
        <Select
          value={draft.preset}
          onValueChange={(v) => onDraftChange({ ...draft, preset: v as RangePreset })}
        >
          <SelectTrigger
            aria-label="Date range preset"
            className={cn(triggerCls, "gap-2 sm:w-[152px]")}
          >
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <CalendarIcon className="h-4 w-4 sm:h-3.5 sm:w-3.5 shrink-0 text-muted-foreground" />
              <span className="min-w-0 truncate whitespace-nowrap text-left">
                <SelectValue placeholder="Select date range">{activeDateLabel}</SelectValue>
              </span>
            </div>
          </SelectTrigger>
          <SelectContent>
            {FLOW_PRESETS.map((p) => (
              <SelectItem key={p} value={p}>
                {p === "range" ? customRangeLabel : PRESET_LABELS[p]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {/* Dealer (when multiple dealers exist and not locked) */}
        {dealers.length > 1 && !lockDealer && (
          <Select
            value={draft.dealerId ?? "__all__"}
            onValueChange={(v) =>
              onDraftChange({
                ...draft,
                dealerId: v === "__all__" ? undefined : v,
                branchId: undefined,
                executiveId: undefined,
              })
            }
          >
            <SelectTrigger aria-label="Dealer" className={cn(triggerCls, "sm:w-[138px]")}>
              <SelectValue placeholder="All Dealers" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__">All Dealers</SelectItem>
              {dealers.map((d) => (
                <SelectItem key={d.id} value={d.id}>
                  {d.code ? `${d.code} · ${d.name}` : d.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}

        {/* Branch */}
        <Select
          value={(lockBranch ? eff.branchId : draft.branchId) || "__all__"}
          disabled={lockBranch}
          onValueChange={(v) => {
            const branchId = v === "__all__" ? undefined : v;
            const loc = branchId ? locations.find((l) => l.id === branchId) : undefined;
            onDraftChange({
              ...draft,
              branchId,
              dealerId: lockDealer
                ? (eff.dealerId ?? undefined)
                : (loc?.parent_id ?? draft.dealerId),
              executiveId: undefined,
            });
          }}
        >
          <SelectTrigger aria-label="Branch" className={cn(triggerCls, "sm:w-[140px]")}>
            <SelectValue placeholder="All Branches" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__all__">All Branches</SelectItem>
            {branches.map((b) => (
              <SelectItem key={b.id} value={b.id}>
                {b.code ? `${b.code} · ${b.name}` : b.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {/* Model */}
        <Select
          value={draft.modelName || "__all__"}
          onValueChange={(v) =>
            onDraftChange({
              ...draft,
              modelName: v === "__all__" ? undefined : v,
              variantName: undefined,
            })
          }
        >
          <SelectTrigger aria-label="Model" className={cn(triggerCls, "sm:w-[134px]")}>
            <SelectValue placeholder="All Models" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__all__">All Models</SelectItem>
            {models.map((m) => (
              <SelectItem key={m.id} value={m.name}>
                {m.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {/* Variant */}
        <Select
          value={draft.variantName || "__all__"}
          onValueChange={(v) =>
            onDraftChange({
              ...draft,
              variantName: v === "__all__" ? undefined : v,
            })
          }
        >
          <SelectTrigger aria-label="Variant" className={cn(triggerCls, "sm:w-[134px]")}>
            <SelectValue placeholder="All Variants" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__all__">All Variants</SelectItem>
            {variants.map((v) => (
              <SelectItem key={v.id} value={v.name}>
                {v.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {/* Colour */}
        <Select
          value={draft.colourName || "__all__"}
          onValueChange={(v) =>
            onDraftChange({
              ...draft,
              colourName: v === "__all__" ? undefined : v,
            })
          }
        >
          <SelectTrigger aria-label="Colour" className={cn(triggerCls, "sm:w-[130px]")}>
            <SelectValue placeholder="All Colours" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__all__">All Colours</SelectItem>
            {colours.map((c) => (
              <SelectItem key={c} value={c}>
                {c}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {/* Sales Executive */}
        <Select
          value={(lockExec ? eff.employeeId : draft.executiveId) || "__all__"}
          disabled={lockExec}
          onValueChange={(v) =>
            onDraftChange({
              ...draft,
              executiveId: v === "__all__" ? undefined : v,
            })
          }
        >
          <SelectTrigger aria-label="Sales Executive" className={cn(triggerCls, "sm:w-[140px]")}>
            <SelectValue placeholder="All Executives" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__all__">All Executives</SelectItem>
            {executives.map((e) => (
              <SelectItem key={e.id} value={e.id}>
                {e.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {/* Custom Range Dates (inline when selected) */}
        {draft.preset === "range" && (
          <div className="grid grid-cols-2 gap-2 sm:contents">
            <Input
              type="date"
              aria-label="From date"
              value={draft.from ?? ""}
              onChange={(e) => onDraftChange({ ...draft, from: e.target.value || undefined })}
              className="h-10 sm:h-8 w-full sm:w-[126px] text-sm sm:text-xs px-2.5 sm:px-2"
            />
            <Input
              type="date"
              aria-label="To date"
              value={draft.to ?? ""}
              onChange={(e) => onDraftChange({ ...draft, to: e.target.value || undefined })}
              className="h-10 sm:h-8 w-full sm:w-[126px] text-sm sm:text-xs px-2.5 sm:px-2"
            />
          </div>
        )}

        {/* Right Actions: Apply · Reset · Timestamp · Refresh · Full Screen */}
        <div className="flex flex-wrap items-center justify-between sm:justify-end gap-1.5 sm:ml-auto">
          <Button
            type="button"
            size="sm"
            onClick={onApply}
            className={cn("h-8 px-3 text-xs font-semibold", hasUnapplied && "shadow-glow")}
          >
            Apply Filters{hasUnapplied ? " *" : ""}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onReset}
            disabled={isDefault && !hasUnapplied}
            className="h-8 px-2 text-xs gap-1"
            title="Reset Filters"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Reset</span>
          </Button>
          <span
            className="hidden 2xl:inline-flex items-center gap-1 text-[11px] text-muted-foreground tabular-nums px-1"
            title="Last refreshed"
          >
            <Clock className="h-3 w-3" />
            {lastUpdatedLabel}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onRefresh}
            disabled={refreshing}
            className="h-8 w-8 p-0"
            title={`Refresh (${lastUpdatedLabel})`}
            aria-label="Refresh dashboard"
          >
            <RefreshCw className={cn("h-3.5 w-3.5", refreshing && "animate-spin")} />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onToggleFullscreen}
            className="h-8 w-8 p-0"
            title={isFullscreen ? "Exit full-screen view" : "Enter full-screen view"}
            aria-label={isFullscreen ? "Exit full-screen view" : "Enter full-screen view"}
          >
            {isFullscreen ? (
              <Minimize2 className="h-3.5 w-3.5" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" />
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}
