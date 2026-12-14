import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useLoadPlanProgress } from "@/lib/load-plan-progress";
import { Upload, Truck, ChevronDown, ChevronRight, LayoutGrid, Table2, Building2 } from "lucide-react";
import { listLoadPlans, unwrap } from "@/services/database";
import { PageHeader } from "@/components/app/PageHeader";
import { EmptyState } from "@/components/app/EmptyState";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useWorkspace } from "@/hooks/use-workspace";
import { useLocations, locationLabel } from "@/components/app/DealerBranchFields";
import { useDealerScope } from "@/lib/purchases";
import { useWorkspaceFormat } from "@/lib/format";
import { LoadPlanImportDialog } from "@/components/purchases/LoadPlanImportDialog";
import { normalizeVehicleCategory } from "@/lib/vehicle-category";

export const Route = createFileRoute("/c/$slug/purchases/load-plans")({
  head: () => ({
    meta: [
      { title: "Load Plans — Smart Work Plus" },
      { name: "description", content: "Factory dispatch load plans by load reference, dispatch date, model and colour." },
      { property: "og:title", content: "Load Plans — Smart Work Plus" },
      { property: "og:description", content: "Factory dispatch load plans by load reference, dispatch date, model and colour." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  validateSearch: (search: Record<string, unknown>) => ({
    upload: search.upload === true || search.upload === "true" ? true : undefined,
  }),
  component: LoadPlansPage,
});

interface PlanItem {
  id: string;
  quantity: number;
  option_code: string | null;
  model_name: string | null;
  variant_name: string | null;
  colour_name: string | null;
  vehicle_model_id: string | null;
  colour_id: string | null;
}

interface PlanRow {
  id: string;
  number: string;
  planned_date: string | null;
  status: string | null;
  plan_group: string | null;
  dealer_id: string | null;
  load_plan_items: PlanItem[];
}

const STATUS_TONE: Record<string, string> = {
  planned: "bg-sky-500/10 text-sky-600 dark:text-sky-400",
  part_dispatched: "bg-orange-500/10 text-orange-600 dark:text-orange-400",
  dispatched: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
  received: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  cancelled: "bg-destructive/10 text-destructive",
};

const STATUS_LABEL: Record<string, string> = {
  planned: "Planned",
  part_dispatched: "Part dispatched",
  dispatched: "Dispatched",
  received: "Received",
  cancelled: "Cancelled",
  draft: "Draft",
  approved: "Approved",
};

function LoadPlansPage() {
  const { currentWorkspace, hasPermission } = useWorkspace();
  const wsId = currentWorkspace?.id;
  const { formatDate } = useWorkspaceFormat();
  const { dealers } = useLocations(wsId);
  const { dealerId, setDealerId } = useDealerScope(wsId);
  const canManage = hasPermission("purchases.loadplan.manage");

  const [view, setView] = useState<"list" | "matrix">("list");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const { upload: uploadParam } = Route.useSearch();
  const [uploadOpen, setUploadOpen] = useState(Boolean(uploadParam));
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const progressQ = useLoadPlanProgress(wsId);

  const plansQ = useQuery({
    queryKey: ["load-plan-board", wsId, dealerId, progressQ.dataUpdatedAt],
    enabled: !!wsId && !progressQ.isLoading,
    queryFn: async (): Promise<PlanRow[]> =>
      unwrap(
        await listLoadPlans<PlanRow>(wsId!, {
          columns:
            "id, number, planned_date, status, plan_group, dealer_id, load_plan_items(id, quantity, option_code, model_name, variant_name, colour_name, vehicle_model_id, colour_id)",
          filters: dealerId ? [{ op: "eq", column: "dealer_id", value: dealerId }] : undefined,
          orderBy: { column: "planned_date", ascending: false },
        }),
      ),
  });

  const plans = plansQ.data ?? [];

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return plans.filter((p) => {
      if (status && (p.status ?? "") !== status) return false;
      if (!term) return true;
      if (p.number.toLowerCase().includes(term)) return true;
      if ((p.plan_group ?? "").toLowerCase().includes(term)) return true;
      return p.load_plan_items.some((i) =>
        `${i.model_name ?? ""} ${i.variant_name ?? ""} ${i.colour_name ?? ""}`.toLowerCase().includes(term),
      );
    });
  }, [plans, search, status]);

  const totals = useMemo(() => {
    const units = filtered.reduce((s, p) => s + p.load_plan_items.reduce((x, i) => x + (i.quantity ?? 0), 0), 0);
    return { loads: filtered.length, units };
  }, [filtered]);

  const dealerCodeById = useMemo(
    () => new Map(dealers.map((d) => [d.id, locationLabel(d)])),
    [dealers],
  );
  const perDealer = useMemo(() => {
    const m = new Map<string, { loads: number; units: number }>();
    for (const p of filtered) {
      const k = dealerCodeById.get(p.dealer_id ?? "") ?? "—";
      const r = m.get(k) ?? { loads: 0, units: 0 };
      r.loads++;
      r.units += p.load_plan_items.reduce((x, i) => x + (i.quantity ?? 0), 0);
      m.set(k, r);
    }
    return [...m.entries()];
  }, [filtered, dealerCodeById]);

  /** Matrix: rows are model + colour, columns are dispatch dates. */
  const matrix = useMemo(() => {
    const dates = new Set<string>();
    const rows = new Map<string, { model: string; variant: string; colour: string; byDate: Map<string, number>; total: number }>();
    for (const p of filtered) {
      const d = p.planned_date ?? "—";
      dates.add(d);
      for (const i of p.load_plan_items) {
        const k = `${i.model_name ?? ""}|${i.variant_name ?? ""}|${i.colour_name ?? ""}`;
        let row = rows.get(k);
        if (!row) {
          row = { model: i.model_name ?? "—", variant: i.variant_name ?? "", colour: i.colour_name ?? "—", byDate: new Map(), total: 0 };
          rows.set(k, row);
        }
        row.byDate.set(d, (row.byDate.get(d) ?? 0) + (i.quantity ?? 0));
        row.total += i.quantity ?? 0;
      }
    }
    const dateList = Array.from(dates).sort();
    const rowList = Array.from(rows.values()).sort(
      (a, b) => a.model.localeCompare(b.model) || a.variant.localeCompare(b.variant) || a.colour.localeCompare(b.colour),
    );
    const colTotals = dateList.map((d) => rowList.reduce((s, r) => s + (r.byDate.get(d) ?? 0), 0));
    return { dateList, rowList, colTotals };
  }, [filtered]);

  function toggle(id: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <div>
      <PageHeader
        title="Load Plans"
        subtitle="Planned factory dispatches by load reference and date"
        actions={
          canManage ? (
            <Button onClick={() => setUploadOpen(true)}>
              <Upload className="h-4 w-4" /> Upload Load Plan
            </Button>
          ) : undefined
        }
      />

      <div className="p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <Building2 className="h-4 w-4 text-muted-foreground shrink-0" />
            <Select
              value={dealerId ?? "__all__"}
              onValueChange={(v) => setDealerId(v === "__all__" ? null : v)}
            >
              <SelectTrigger aria-label="Dealer" className="h-10 sm:h-9 flex-1 sm:w-[160px]">
                <SelectValue placeholder="All dealers" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">All dealers</SelectItem>
                {dealers.map((d) => (
                  <SelectItem key={d.id} value={d.id}>
                    {locationLabel(d)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Select
            value={status || "__all__"}
            onValueChange={(v) => setStatus(v === "__all__" ? "" : v)}
          >
            <SelectTrigger aria-label="Status" className="h-10 sm:h-9 w-full sm:w-[160px]">
              <SelectValue placeholder="All statuses" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__">All statuses</SelectItem>
              {["planned", "part_dispatched", "dispatched", "received", "cancelled"].map((s) => (
                <SelectItem key={s} value={s}>
                  {STATUS_LABEL[s]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Input
            placeholder="Search load reference, plan or model…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-9 w-full sm:w-72"
          />
          {!dealerId && perDealer.length > 0 && (
            <div className="w-full text-xs text-muted-foreground flex flex-wrap gap-x-4">
              {perDealer.map(([code, r]) => (
                <span key={code}><span className="font-semibold text-foreground">{code}</span>: {r.loads} loads · {r.units} units</span>
              ))}
            </div>
          )}
          <div className="ml-auto flex items-center gap-1 rounded-lg border border-input p-0.5">
            <Button size="sm" variant={view === "list" ? "secondary" : "ghost"} onClick={() => setView("list")}>
              <LayoutGrid className="h-4 w-4" /> Loads
            </Button>
            <Button size="sm" variant={view === "matrix" ? "secondary" : "ghost"} onClick={() => setView("matrix")}>
              <Table2 className="h-4 w-4" /> Matrix
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap gap-3 text-sm">
          <span className="glass rounded-xl px-3 py-1.5">Loads <b className="tabular-nums">{totals.loads}</b></span>
          <span className="glass rounded-xl px-3 py-1.5">Planned units <b className="tabular-nums">{totals.units}</b></span>
        </div>

        {plansQ.isLoading ? (
          <div className="text-sm text-muted-foreground p-6">Loading load plans…</div>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={Truck}
            title="No load plans"
            description={canManage ? "Upload the factory plan file to see planned loads here." : "No load plans have been uploaded yet."}
          />
        ) : view === "list" ? (
          <div className="space-y-2">
            {filtered.map((p) => {
              const units = p.load_plan_items.reduce((s, i) => s + (i.quantity ?? 0), 0);
              const open = expanded.has(p.id);
              return (
                <div key={p.id} className="glass rounded-2xl shadow-card overflow-hidden">
                  <button
                    type="button"
                    onClick={() => toggle(p.id)}
                    className="w-full flex items-center gap-3 p-4 text-left hover:bg-muted/30 transition-colors"
                  >
                    {open ? <ChevronDown className="h-4 w-4 shrink-0" /> : <ChevronRight className="h-4 w-4 shrink-0" />}
                    <div className="flex-1 min-w-0">
                      <div className="font-mono text-sm font-medium flex items-center gap-2">
                        {p.number}
                        {!dealerId && dealerCodeById.get(p.dealer_id ?? "") && (
                          <span className="rounded bg-primary/10 text-primary px-1.5 py-0.5 text-[10px] font-sans font-semibold">
                            {dealerCodeById.get(p.dealer_id ?? "")}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {p.planned_date ? formatDate(p.planned_date) : "No dispatch date"}
                        {p.plan_group ? ` · ${p.plan_group}` : ""}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-sm font-semibold tabular-nums">{units}</div>
                      <div className="text-[11px] text-muted-foreground">units</div>

                    </div>
                    <Badge className={`shrink-0 ${STATUS_TONE[p.status ?? ""] ?? "bg-muted text-muted-foreground"}`} variant="secondary">
                      {STATUS_LABEL[p.status ?? ""] ?? p.status ?? "—"}
                    </Badge>
                  </button>

                  {open && (
                    <div className="border-t border-glass-border overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="text-left text-muted-foreground border-b border-glass-border">
                            <th className="px-4 py-2 font-medium">Model</th>
                            <th className="px-4 py-2 font-medium">Variant</th>
                            <th className="px-4 py-2 font-medium">Colour</th>
                            <th className="px-4 py-2 font-medium">Type</th>
                            <th className="px-4 py-2 font-medium text-right">Units</th>
                          </tr>
                        </thead>
                        <tbody>
                          {p.load_plan_items.map((i) => (
                            <tr key={i.id} className="border-b border-glass-border/50 last:border-0">
                              <td className="px-4 py-2">{i.model_name ?? "—"}</td>
                              <td className="px-4 py-2 text-muted-foreground">{i.variant_name ?? "—"}</td>
                              <td className="px-4 py-2">{i.colour_name ?? "—"}</td>
                              <td className="px-4 py-2 text-muted-foreground">{normalizeVehicleCategory(i.option_code) || "—"}</td>
                              <td className="px-4 py-2 text-right tabular-nums">{i.quantity}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="glass rounded-2xl shadow-card overflow-x-auto scrollbar-thin">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-glass-border text-left text-muted-foreground">
                  <th className="px-4 py-3 font-medium sticky left-0 bg-card">Model / Colour</th>
                  {matrix.dateList.map((d) => (
                    <th key={d} className="px-3 py-3 font-medium text-right whitespace-nowrap">
                      {d === "—" ? "No date" : formatDate(d)}
                    </th>
                  ))}
                  <th className="px-4 py-3 font-medium text-right">Total</th>
                </tr>
              </thead>
              <tbody>
                {matrix.rowList.map((r, idx) => (
                  <tr key={idx} className="border-b border-glass-border/50 last:border-0">
                    <td className="px-4 py-2 sticky left-0 bg-card">
                      <div className="font-medium">{r.model}{r.variant ? ` ${r.variant}` : ""}</div>
                      <div className="text-xs text-muted-foreground">{r.colour}</div>
                    </td>
                    {matrix.dateList.map((d) => (
                      <td key={d} className="px-3 py-2 text-right tabular-nums">
                        {r.byDate.get(d) ?? ""}
                      </td>
                    ))}
                    <td className="px-4 py-2 text-right tabular-nums font-semibold">{r.total}</td>
                  </tr>
                ))}
                <tr className="bg-muted/40 font-semibold">
                  <td className="px-4 py-2 sticky left-0 bg-muted/40">Total</td>
                  {matrix.colTotals.map((t, i) => (
                    <td key={i} className="px-3 py-2 text-right tabular-nums">{t}</td>
                  ))}
                  <td className="px-4 py-2 text-right tabular-nums">{totals.units}</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </div>

      <LoadPlanImportDialog
        open={uploadOpen}
        onOpenChange={setUploadOpen}
        workspaceId={wsId}
        defaultDealerId={dealerId}
      />
    </div>
  );
}
