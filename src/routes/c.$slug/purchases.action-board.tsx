import { useMemo, useState, type ReactNode } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Building2, ChevronRight, Download, BarChart3 } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import {
  listCategories,
  listVehicleModels,
  listVehicleVariants,
  pagedSelect,
  unwrap,
  type QueryFilter,
} from "@/services/database";
import { PageHeader } from "@/components/app/PageHeader";
import { EmptyState } from "@/components/app/EmptyState";
import { ChartCard } from "@/components/dashboard/ChartCard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
import { ymd } from "@/lib/dashboard";
import { NOT_LIVE_INVOICE_STATUSES } from "@/lib/record-status";
import { fetchLoadPlanProgress } from "@/lib/load-plan-progress";
import { normalizeVehicleCategory } from "@/lib/vehicle-category";
import { buildForecast, type ForecastResult } from "@/lib/demand-forecast";
import { DemandForecastChart } from "@/components/purchases/DemandForecastChart";

const OPEN_BOOKING = ["draft", "confirmed", "booked"];
const DEAD_BOOKING = ["cancelled"];
interface FcAgg { free: number; open: number; dates: string[]; arrivals: { date: string | null; qty: number }[] }
const fcBlank = (): FcAgg => ({ free: 0, open: 0, dates: [], arrivals: [] });

export const Route = createFileRoute("/c/$slug/purchases/action-board")({
  validateSearch: (s: Record<string, unknown>) =>
    typeof s.model === "string" && s.model ? { model: s.model } : {},
  head: () => ({
    meta: [
      { title: "Purchase Action Board — Smart Work Plus" },
      { name: "description", content: "Demand, old stock, purchases, sales and future loads per model for this month." },
      { property: "og:title", content: "Purchase Action Board — Smart Work Plus" },
      { property: "og:description", content: "Demand, old stock, purchases, sales and future loads per model for this month." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ActionBoardPage,
});

const keyOf = (s: string | null | undefined) =>
  (s ?? "").toLowerCase().replace(/obd\s*-?\s*2\s*b?/g, "").replace(/[^a-z0-9]/g, "");

interface Row {
  key: string; name: string; category: string;
  demand: number; old: number; purchased: number; sales: number; future: number;
  purchasedLast: number; salesLast: number;
}

const COLORS = {
  demand: "#f97316",
  old: "#64748b",
  purchased: "#0ea5e9",
  sales: "#10b981",
  future: "#8b5cf6",
};

function monthBounds() {
  const today = ymd(new Date());
  const thisStart = today.slice(0, 8) + "01";
  const y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7));
  const ly = m === 1 ? y - 1 : y, lm = m === 1 ? 12 : m - 1;
  const lastStart = `${ly}-${String(lm).padStart(2, "0")}-01`;
  return { thisStart, lastStart };
}

function ActionBoardPage() {
  const { currentWorkspace } = useWorkspace();
  const wsId = currentWorkspace?.id;
  const { dealers } = useLocations(wsId);
  const { dealerId, setDealerId } = useDealerScope(wsId);
  const [category, setCategory] = useState("");
  const [search, setSearch] = useState("");
  const [showLast, setShowLast] = useState(false);
  const searchParams = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const selectedModel = searchParams.model ?? null;
  const openModel = (key: string | null) =>
    navigate({ search: key ? { model: key } : {}, replace: false });

  const q = useQuery({
    queryKey: ["purchase-action-board", wsId, dealerId],
    enabled: !!wsId,
    queryFn: async () => {
      const { thisStart, lastStart } = monthBounds();
      const dealerFilter: QueryFilter[] = dealerId ? [{ op: "eq", column: "dealer_id", value: dealerId }] : [];
      const [enqRes, unitsRes, invRes, progress, models, cats, variants, bookingsRes] = await Promise.all([
        pagedSelect<{ model_name: string | null; model_variant: string | null; model_category: string | null }>({
          table: "lead_enquiries",
          columns: "id, model_name, model_variant, model_category",
          filters: [
            { op: "eq", column: "workspace_id", value: wsId! },
            { op: "gte", column: "enquiry_date", value: thisStart },
            ...dealerFilter,
          ],
          orderBy: { column: "id", ascending: true },
          label: "action-board-enquiries",
        }),
        pagedSelect<Record<string, string | null>>({
          table: "vehicle_units",
          columns:
            "id, vehicle_model_id, vehicle_variant_id, model_name, model_variant, model_category, vehicle_status, dispatch_date, received_date, mrn_date, sold_date, created_at",
          filters: [{ op: "eq", column: "workspace_id", value: wsId! }, ...dealerFilter],
          orderBy: { column: "id", ascending: true },
          label: "action-board-units",
        }),
        pagedSelect<{ invoice_date: string; vehicle_unit_id: string | null }>({
          table: "sales_invoices",
          columns: "id, invoice_date, vehicle_unit_id",
          filters: [
            { op: "eq", column: "workspace_id", value: wsId! },
            { op: "gte", column: "invoice_date", value: lastStart },
            { op: "not", column: "status", notOp: "in", value: NOT_LIVE_INVOICE_STATUSES },
            ...dealerFilter,
          ],
          orderBy: { column: "id", ascending: true },
          label: "action-board-invoices",
        }),
        fetchLoadPlanProgress(wsId!),
        listVehicleModels<{ id: string; name: string; category_id: string | null }>(wsId!, {
          columns: "id, name, category_id",
        }),
        listCategories<{ id: string; name: string }>(wsId!, { columns: "id, name" }),
        listVehicleVariants<{ id: string; name: string; vehicle_model_id: string | null }>(wsId!, {
          columns: "id, name, vehicle_model_id",
        }),
        pagedSelect<{ booking_date: string | null; status: string | null; vehicle_variant_id: string | null; created_at: string }>({
          table: "sales_bookings",
          columns: "id, booking_date, status, vehicle_variant_id, created_at",
          filters: [
            { op: "eq", column: "workspace_id", value: wsId! },
            { op: "is", column: "archived_at", value: null },
            ...dealerFilter,
          ],
          orderBy: { column: "id", ascending: true },
          label: "action-board-bookings",
        }),
      ]);
      const enq = unwrap(enqRes);
      const units = unwrap(unitsRes);
      const inv = unwrap(invRes);
      const bookings = unwrap(bookingsRes);
      return {
        thisStart, lastStart, enq, units, inv, bookings,
        progress: progress.filter((l) => !dealerId || l.dealerId === dealerId),
        models: models.data ?? [], cats: cats.data ?? [], variants: variants.data ?? [],
      };
    },
  });

  const board = useMemo<{ rows: Row[]; variantsByModel: Map<string, Row[]>; unattrDemand: Map<string, number>; fc: Map<string, FcAgg> }>(() => {
    const d = q.data;
    const empty = { rows: [], variantsByModel: new Map<string, Row[]>(), unattrDemand: new Map<string, number>(), fc: new Map<string, FcAgg>() };
    if (!d) return empty;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const catName = new Map<string, string>((d.cats as any[]).map((c) => [c.id, normalizeVehicleCategory(c.name)]));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const modelById = new Map<string, { name: string; category: string }>((d.models as any[]).map((m) => [m.id, { name: m.name, category: catName.get(m.category_id) ?? "" }]));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const variantById = new Map<string, string>((d.variants as any[]).map((v) => [v.id, v.name]));
    const blank = (key: string, name: string, category: string): Row => ({ key, name, category, demand: 0, old: 0, purchased: 0, sales: 0, future: 0, purchasedLast: 0, salesLast: 0 });
    const map = new Map<string, Row>();
    for (const m of modelById.values()) {
      const k = keyOf(m.name);
      if (k && !map.has(k)) map.set(k, blank(k, m.name, m.category));
    }
    const touch = (modelId: string | null | undefined, name: string | null | undefined, cat?: string | null) => {
      const catalog = modelId ? modelById.get(modelId) : undefined;
      const nm = catalog?.name || name || "Unknown";
      const k = keyOf(nm) || "unknown";
      let r = map.get(k);
      const normalizedCategory = normalizeVehicleCategory(catalog?.category || cat);
      if (!r) { r = blank(k, nm, normalizedCategory); map.set(k, r); }
      if (!r.category && normalizedCategory) r.category = normalizedCategory;
      return r;
    };
    const vmap = new Map<string, Row>();
    const unattrDemand = new Map<string, number>();
    const vtouch = (modelKey: string, variantId: string | null | undefined, fallback: string | null | undefined, cat?: string | null) => {
      const nm = (variantId ? variantById.get(variantId) : undefined) || fallback || "";
      const vk = keyOf(nm);
      if (!vk) return null;
      const key = `${modelKey}|${vk}`;
      let r = vmap.get(key);
      if (!r) { r = blank(key, nm, normalizeVehicleCategory(cat)); vmap.set(key, r); }
      if (!r.category && cat) r.category = normalizeVehicleCategory(cat);
      return r;
    };
    const { thisStart, lastStart } = d;
    for (const e of d.enq) {
      const r = touch(null, e.model_name, e.model_category);
      r.demand += 1;
      const v = vtouch(r.key, null, e.model_variant, e.model_category);
      if (v) v.demand += 1;
      else unattrDemand.set(r.key, (unattrDemand.get(r.key) ?? 0) + 1);
    }
    for (const u of d.units) {
      const status = (u.vehicle_status ?? "").toLowerCase();
      if (status.includes("written") || status.includes("not in stock")) continue;
      const inDate = (u.dispatch_date ?? u.received_date ?? u.mrn_date ?? u.created_at ?? "").slice(0, 10);
      const sold = (u.sold_date ?? "").slice(0, 10);
      const isSoldNoDate = !sold && /sold|invoic|deliver|retail/.test(status);
      const r = touch(u.vehicle_model_id, u.model_name, u.model_category);
      const v = vtouch(r.key, u.vehicle_variant_id, u.model_variant, u.model_category);
      if (inDate && inDate < thisStart && (sold ? sold >= thisStart : !isSoldNoDate)) { r.old += 1; if (v) v.old += 1; }
      if (inDate >= thisStart) { r.purchased += 1; if (v) v.purchased += 1; }
      else if (inDate >= lastStart) { r.purchasedLast += 1; if (v) v.purchasedLast += 1; }
    }
    const unitById = new Map(d.units.map((u) => [u.id, u]));
    for (const i of d.inv) {
      const u = i.vehicle_unit_id ? unitById.get(i.vehicle_unit_id) : undefined;
      const r = touch(u?.vehicle_model_id, u?.model_name);
      const v = vtouch(r.key, u?.vehicle_variant_id, u?.model_variant);
      if (i.invoice_date >= thisStart) { r.sales += 1; if (v) v.sales += 1; }
      else { r.salesLast += 1; if (v) v.salesLast += 1; }
    }
    for (const l of d.progress) if (l.pending > 0) {
      const r = touch(l.modelId, l.modelName, l.category);
      r.future += l.pending;
      const v = vtouch(r.key, l.variantId, l.variantName, l.category);
      if (v) v.future += l.pending;
    }
    const fc = new Map<string, FcAgg>();
    const fcGet = (k: string) => { let a = fc.get(k); if (!a) { a = fcBlank(); fc.set(k, a); } return a; };
    for (const u of d.units) {
      if ((u.vehicle_status ?? "").toLowerCase() !== "available") continue;
      const r = touch(u.vehicle_model_id, u.model_name, u.model_category);
      fcGet(r.key).free += 1;
      const v = vtouch(r.key, u.vehicle_variant_id, u.model_variant, u.model_category);
      if (v) fcGet(v.key).free += 1;
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const variantModel = new Map<string, string>((d.variants as any[]).map((v) => [v.id, v.vehicle_model_id]));
    for (const b of d.bookings) {
      const st = (b.status ?? "").toLowerCase();
      if (DEAD_BOOKING.includes(st) || !b.vehicle_variant_id) continue;
      const r = touch(variantModel.get(b.vehicle_variant_id), null);
      const v = vtouch(r.key, b.vehicle_variant_id, null);
      const bd = (b.booking_date ?? b.created_at ?? "").slice(0, 10);
      for (const a of [fcGet(r.key), v ? fcGet(v.key) : null]) {
        if (!a) continue;
        if (OPEN_BOOKING.includes(st)) a.open += 1;
        if (bd >= thisStart) a.dates.push(bd);
      }
    }
    for (const l of d.progress) if (l.pending > 0) {
      const r = touch(l.modelId, l.modelName, l.category);
      fcGet(r.key).arrivals.push({ date: l.dispatchDate, qty: l.pending });
      const v = vtouch(r.key, l.variantId, l.variantName, l.category);
      if (v) fcGet(v.key).arrivals.push({ date: l.dispatchDate, qty: l.pending });
    }
    const hasData = (r: Row) => r.demand + r.old + r.purchased + r.sales + r.future + r.purchasedLast + r.salesLast > 0;
    const variantsByModel = new Map<string, Row[]>();
    for (const v of vmap.values()) {
      if (!hasData(v)) continue;
      const mk = v.key.split("|")[0];
      const list = variantsByModel.get(mk) ?? [];
      list.push(v);
      variantsByModel.set(mk, list);
    }
    return { rows: Array.from(map.values()).filter(hasData), variantsByModel, unattrDemand, fc };
  }, [q.data]);
  const rows = board.rows;

  const categories = useMemo(() => Array.from(new Set(rows.map((r) => r.category).filter(Boolean))).sort(), [rows]);
  const gapOf = (r: Row) => r.demand - (r.old + r.purchased + r.future);
  const filtered = useMemo(() => {
    const t = search.trim().toLowerCase();
    return rows
      .filter((r) => !category || r.category === category)
      .filter((r) => !t || r.name.toLowerCase().includes(t))
      .sort((a, b) => gapOf(b) - gapOf(a) || a.name.localeCompare(b.name));
  }, [rows, category, search]);

  const tot = filtered.reduce(
    (s, r) => ({ demand: s.demand + r.demand, old: s.old + r.old, purchased: s.purchased + r.purchased, sales: s.sales + r.sales, future: s.future + r.future, purchasedLast: s.purchasedLast + r.purchasedLast, salesLast: s.salesLast + r.salesLast }),
    { demand: 0, old: 0, purchased: 0, sales: 0, future: 0, purchasedLast: 0, salesLast: 0 },
  );
  const gap = tot.demand - (tot.old + tot.purchased + tot.future);
  const change = (now: number, last: number) => (last ? `${now >= last ? "+" : ""}${Math.round(((now - last) / last) * 100)}%` : "—");

  const today = ymd(new Date());
  const monthEnd = (() => { const y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7)); return `${today.slice(0, 8)}${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0")}`; })();
  const forecastFor = (keys: string[]): ForecastResult => {
    const a = fcBlank();
    for (const k of keys) { const x = board.fc.get(k); if (!x) continue; a.free += x.free; a.open += x.open; a.dates.push(...x.dates); a.arrivals.push(...x.arrivals); }
    return buildForecast({ today, monthStart: today.slice(0, 8) + "01", monthEnd, freeStock: a.free, openBookings: a.open, bookingDates: a.dates, arrivals: a.arrivals });
  };
  const [fcModel, setFcModel] = useState<string | null>(null);
  const scopeRows = selectedModel ? variantRowsAll() : filtered;
  function variantRowsAll() { return board.variantsByModel.get(selectedModel!) ?? []; }
  const fcKeys = fcModel && scopeRows.some((r) => r.key === fcModel) ? [fcModel] : scopeRows.map((r) => r.key);
  const forecast = forecastFor(fcKeys);
  const modelForecasts = scopeRows.map((r) => ({ r, f: forecastFor([r.key]) }))
    .filter((x) => x.f.openBookings + x.f.plannedTotal + (board.fc.get(x.r.key)?.free ?? 0) > 0)
    .sort((a, b) => b.f.oversold - a.f.oversold || (a.f.firstShortDate ?? "9").localeCompare(b.f.firstShortDate ?? "9") || a.r.name.localeCompare(b.r.name));

  async function download() {
    const XLSX = await import("xlsx");
    const head = ["Model", "Category", "Demand", "Old stock", "Purchased", "Sales", "Future", "Gap", "Purchased (last month)", "Sales (last month)"];
    const body = filtered.map((r) => [r.name, r.category, r.demand, r.old, r.purchased, r.sales, r.future, gapOf(r), r.purchasedLast, r.salesLast]);
    const ws = XLSX.utils.aoa_to_sheet([["Purchase Action Board"], [], head, ...body]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Action Board");
    const fh = ["Model", "Free stock now", "Open bookings", "Planned arrivals", "First short date", "Before next load", "Oversold"];
    const fb = filtered.map((r) => { const f = forecastFor([r.key]); return [r.name, board.fc.get(r.key)?.free ?? 0, f.openBookings, f.plannedTotal, f.firstShortDate ?? "", f.beforeNextLoad, f.oversold]; });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["Bookings vs Future Stock"], [], fh, ...fb]), "Forecast");
    XLSX.writeFile(wb, `purchase-action-board-${ymd(new Date())}.xlsx`);
  }

  const selectedRow = selectedModel ? rows.find((r) => r.key === selectedModel) : undefined;
  const variantRows = useMemo(() => {
    if (!selectedModel) return [];
    const t = search.trim().toLowerCase();
    return (board.variantsByModel.get(selectedModel) ?? [])
      .filter((r) => !t || r.name.toLowerCase().includes(t))
      .sort((a, b) => gapOf(b) - gapOf(a) || a.name.localeCompare(b.name));
  }, [board, selectedModel, search]);
  const unattributed = selectedModel ? board.unattrDemand.get(selectedModel) ?? 0 : 0;

  const renderChart = (r: Row, title: ReactNode) => {
    const g = gapOf(r);
    const data = [
      { name: "Demand", value: r.demand, fill: COLORS.demand },
      { name: "Old stock", value: r.old, fill: COLORS.old },
      { name: "Purchased", value: r.purchased, fill: COLORS.purchased },
      ...(showLast ? [{ name: "Purch. last", value: r.purchasedLast, fill: "#7dd3fc" }] : []),
      { name: "Sales", value: r.sales, fill: COLORS.sales },
      ...(showLast ? [{ name: "Sales last", value: r.salesLast, fill: "#6ee7b7" }] : []),
      { name: "Future", value: r.future, fill: COLORS.future },
    ];
    return (
      <ChartCard
        key={r.key}
        title={title}
        subtitle={r.category || undefined}
        action={
          <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${g > 0 ? "bg-destructive/10 text-destructive" : "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"}`}>
            {g > 0 ? `Short ${g}` : "OK"}
          </span>
        }
      >
        <div className="h-56">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 16, right: 8, left: -16, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} className="stroke-border" />
              <XAxis dataKey="name" tick={{ fontSize: 11 }} interval={0} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
              <Tooltip />
              <Bar dataKey="value" radius={[4, 4, 0, 0]} label={{ position: "top", fontSize: 11 }}>
                {data.map((e) => <Cell key={e.name} fill={e.fill} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </ChartCard>
    );
  };

  const cards = [
    { label: "Demand", value: tot.demand, sub: "Enquiries this month" },
    { label: "Old stock", value: tot.old, sub: "In stock on the 1st" },
    { label: "Purchased", value: tot.purchased, sub: showLast ? `Last month ${tot.purchasedLast} · ${change(tot.purchased, tot.purchasedLast)}` : "Dispatched this month" },
    { label: "Sales", value: tot.sales, sub: showLast ? `Last month ${tot.salesLast} · ${change(tot.sales, tot.salesLast)}` : "Invoices this month" },
    { label: "Future purchase", value: tot.future, sub: "Pending in load plan" },
  ];

  return (
    <div>
      <PageHeader
        title="Purchase Action Board"
        subtitle="Demand against old stock, purchases, sales and future loads — this month"
        actions={<Button variant="outline" onClick={download} disabled={filtered.length === 0}><Download className="h-4 w-4" /> Excel</Button>}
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
                {dealers.map((dl) => (
                  <SelectItem key={dl.id} value={dl.id}>
                    {locationLabel(dl)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Select
            value={category || "__all__"}
            onValueChange={(v) => setCategory(v === "__all__" ? "" : v)}
          >
            <SelectTrigger aria-label="Category" className="h-10 sm:h-9 w-full sm:w-[160px]">
              <SelectValue placeholder="All categories" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__">All categories</SelectItem>
              {categories.map((c) => (
                <SelectItem key={c} value={c}>
                  {c}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Input placeholder="Search model…" value={search} onChange={(e) => setSearch(e.target.value)} className="h-9 w-full sm:w-56" />
          <label className="inline-flex items-center gap-1.5 text-sm text-muted-foreground cursor-pointer select-none">
            <input type="checkbox" className="h-4 w-4 accent-primary" checked={showLast} onChange={(e) => setShowLast(e.target.checked)} />
            Show last month
          </label>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {cards.map((c) => (
            <div key={c.label} className="glass rounded-2xl p-4 shadow-card">
              <div className="text-xs text-muted-foreground">{c.label}</div>
              <div className="text-xl font-semibold tabular-nums">{q.isLoading ? "…" : c.value}</div>
              <div className="text-[11px] text-muted-foreground mt-0.5">{c.sub}</div>
            </div>
          ))}
          <div className={`rounded-2xl p-4 shadow-card ${gap > 0 ? "bg-destructive/10" : "bg-emerald-500/10"}`}>
            <div className="text-xs text-muted-foreground">Gap</div>
            <div className={`text-xl font-semibold tabular-nums ${gap > 0 ? "text-destructive" : "text-emerald-600 dark:text-emerald-400"}`}>{q.isLoading ? "…" : gap > 0 ? `${gap} short` : `${-gap} spare`}</div>
            <div className="text-[11px] text-muted-foreground mt-0.5">Demand − (old + purchased + future)</div>
          </div>
        </div>

        {!q.isLoading && !q.error && (
          <div className="space-y-3">
            <DemandForecastChart
              f={forecast}
              today={today}
              title={fcModel ? `Demand forecast — ${scopeRows.find((r) => r.key === fcModel)?.name ?? ""}` : selectedModel ? `Demand forecast — ${selectedRow?.name ?? ""} (all variants)` : "Demand forecast — all models"}
            />
            {modelForecasts.length > 0 && (
              <div className="glass rounded-2xl shadow-card overflow-x-auto">
                <div className="flex items-center justify-between px-4 pt-3">
                  <div className="text-sm font-medium">Shortfall by {selectedModel ? "variant" : "model"}</div>
                  {fcModel && <Button variant="ghost" size="sm" onClick={() => setFcModel(null)}>Show all</Button>}
                </div>
                <table className="w-full text-sm">
                  <thead className="text-xs text-muted-foreground">
                    <tr className="text-left">
                      <th className="px-4 py-2">{selectedModel ? "Variant" : "Model"}</th>
                      <th className="px-2 py-2 text-right">Free now</th>
                      <th className="px-2 py-2 text-right">Open bookings</th>
                      <th className="px-2 py-2 text-right">Planned</th>
                      <th className="px-2 py-2">First short</th>
                      <th className="px-4 py-2 text-right">Oversold</th>
                    </tr>
                  </thead>
                  <tbody>
                    {modelForecasts.slice(0, 15).map(({ r, f }) => (
                      <tr key={r.key} className={`border-t border-border cursor-pointer hover:bg-muted/40 ${fcModel === r.key ? "bg-muted/60" : ""}`} onClick={() => setFcModel(fcModel === r.key ? null : r.key)}>
                        <td className="px-4 py-2 font-medium">{r.name}</td>
                        <td className="px-2 py-2 text-right tabular-nums">{board.fc.get(r.key)?.free ?? 0}</td>
                        <td className="px-2 py-2 text-right tabular-nums">{f.openBookings}</td>
                        <td className="px-2 py-2 text-right tabular-nums">{f.plannedTotal}</td>
                        <td className="px-2 py-2">{f.firstShortDate ? <span className="text-destructive">{f.firstShortDate.slice(8, 10)}-{f.firstShortDate.slice(5, 7)}</span> : "—"}</td>
                        <td className={`px-4 py-2 text-right tabular-nums ${f.oversold > 0 ? "text-destructive font-semibold" : ""}`}>{f.oversold}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {q.isLoading ? (
          <div className="text-sm text-muted-foreground p-6">Building the board…</div>
        ) : q.error ? (
          <div role="alert" className="text-sm text-destructive p-6">{(q.error as Error).message}</div>
        ) : selectedModel ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="outline" size="sm" onClick={() => openModel(null)}>
                <ArrowLeft className="h-4 w-4" /> All models
              </Button>
              <div className="text-sm font-medium">{selectedRow?.name ?? selectedModel} — variant breakup</div>
            </div>
            {unattributed > 0 && (
              <div className="text-xs text-muted-foreground">
                {unattributed} enquir{unattributed === 1 ? "y" : "ies"} named this model without a variant, so {unattributed === 1 ? "it isn't" : "they aren't"} in any variant chart below.
              </div>
            )}
            {variantRows.length === 0 ? (
              <EmptyState icon={BarChart3} title="No variant data" description="No variant-level demand, stock or sales for this model this month." />
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {variantRows.map((r) => renderChart(r, r.name))}
              </div>
            )}
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState icon={BarChart3} title="Nothing to show" description="No demand, stock or sales for this month with these filters." />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {filtered.map((r) =>
              renderChart(
                r,
                <button
                  type="button"
                  onClick={() => openModel(r.key)}
                  className="inline-flex items-center gap-1 hover:underline underline-offset-2 cursor-pointer"
                  title="Show variant breakup"
                >
                  {r.name}
                  <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
                </button>,
              ),
            )}
          </div>
        )}
      </div>
    </div>
  );
}
