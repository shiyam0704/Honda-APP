import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Boxes, Truck, CalendarClock, AlertTriangle, Bike, ShoppingCart, ClipboardList, Wrench, ShieldAlert, ArrowLeftRight, PackageCheck } from "lucide-react";
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Cell, LabelList,
} from "recharts";
import {
  AGE_BUCKET_COLORS, CHART_LABEL_STYLE, TOOLTIP_STYLE, chartColor, kpiTone, ymd,
} from "@/lib/dashboard";
import { listVehicleUnitsPaged, pagedSelect, selectMany, unwrap } from "@/services/database";
import { fetchPendingBookings } from "@/lib/booking-counts";
import { fetchPendingAllocations } from "@/lib/allocation-counts";
import { useInvoicedUnitIds } from "@/lib/invoiced-units";
import { useWorkspace } from "@/hooks/use-workspace";
import { scopedFilter } from "@/lib/scope";
import { PageHeader } from "@/components/app/PageHeader";
import { DataTable } from "@/components/app/DataTable";
import { KpiCard } from "@/components/dashboard/KpiCard";
import { ChartCard } from "@/components/dashboard/ChartCard";
import { useChartLayout } from "@/lib/chart-responsive";
import { useLocations, shortLocationLabel, locationLabel } from "@/components/app/DealerBranchFields";
import { useWorkspaceFormat } from "@/lib/format";
import {
  AGE_BUCKETS, IN_TRANSIT, ageToneClass, daysSince, isFloorStock, isInStock, isInTransit, isUnitInTransit, unitBucket,
  unitAge,
} from "@/lib/stock-fields";

export const Route = createFileRoute("/c/$slug/stocks/dashboard")({
  head: () => ({
    meta: [
      { title: "Stock Dashboard — Smart Work Plus" },
      { name: "description", content: "Stock KPIs, dealer and branch distribution, ageing analysis and oldest units." },
      { property: "og:title", content: "Stock Dashboard — Smart Work Plus" },
      { property: "og:description", content: "Stock KPIs, dealer and branch distribution, ageing analysis and oldest units." },
    ],
  }),
  component: StockDashboard,
});

interface UnitRow {
  id: string; frame_number: string;
  model_name: string | null; model_variant: string | null; colour_name: string | null;
  vehicle_status: string | null; booking_status: string | null;
  fitting_status: string | null; condition_status: string | null; damage_note: string | null;
  dealer_id: string | null; location_id: string | null;
  received_date: string | null;
  manufacturing_date: string | null; dispatch_date: string | null; mrn_date: string | null;
}

type Basis = "manufacturing" | "dispatch" | "mrn";
const BASES: { key: Basis; label: string }[] = [
  { key: "manufacturing", label: "Manufacturing age" },
  { key: "dispatch", label: "Dispatch age" },
  { key: "mrn", label: "MRN age" },
];

const hideZero = (v: unknown) => (Number(v) ? String(v) : "");

type PeriodKey = "this_month" | "last_30" | "last_90" | "this_year";
const PERIODS: { key: PeriodKey; label: string }[] = [
  { key: "this_month", label: "This month" },
  { key: "last_30", label: "Last 30 days" },
  { key: "last_90", label: "Last 90 days" },
  { key: "this_year", label: "This year" },
];

/** ISO start date (inclusive) for the demand period; end is always today. */
function periodStart(key: PeriodKey): string {
  const now = new Date();
  const d =
    key === "this_month" ? new Date(now.getFullYear(), now.getMonth(), 1)
    : key === "this_year" ? new Date(now.getFullYear(), 0, 1)
    : new Date(now.getFullYear(), now.getMonth(), now.getDate() - (key === "last_30" ? 30 : 90));
  return ymd(d);
}

function monthStart(): string {
  const n = new Date();
  return ymd(new Date(n.getFullYear(), n.getMonth(), 1));
}

const FULL_FITTING = "Full Fitting";
const DAMAGED = "Damaged";
const OPEN_TRANSFER = new Set(["draft", "dispatched", "in_transit", "in transit", "pending"]);

interface TransferRow {
  id: string; number: string | null; transfer_date: string | null; status: string | null;
  from_dealer_id: string | null; from_location_id: string | null;
  to_dealer_id: string | null; to_location_id: string | null;
  received_at: string | null;
  stock_transfer_items: { count: number }[] | null;
}

interface InvoiceRow {
  id: string; invoice_date: string | null; status: string | null;
  dealer_id: string | null; location_id: string | null; vehicle_unit_id: string | null;
}

function transferStatusClass(status: string | null) {
  const s = (status ?? "").toLowerCase();
  if (s === "received") return "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400";
  if (s === "cancelled") return "bg-muted text-muted-foreground";
  if (s === "dispatched" || s === "in_transit") return "bg-amber-500/15 text-amber-600 dark:text-amber-400";
  return "bg-primary/10 text-primary";
}


/** Same ageing rule as the Aged Stock page. */
function ageOf(u: UnitRow, basis: Basis) {
  return unitAge(u, basis);
}

function StockDashboard() {
  const cl = useChartLayout();
  const { slug } = Route.useParams();
  const { currentWorkspace, loading: wsLoading, scope: userScope } = useWorkspace();
  const wsId = currentWorkspace?.id;
  const { byId, dealers, branchesByDealer } = useLocations(wsId);
  const invoicedUnitIds = useInvoicedUnitIds(wsId);
  const { formatDate } = useWorkspaceFormat();

  const [dealer, setDealer] = useState("");
  const [branch, setBranch] = useState("");
  const [basis, setBasis] = useState<Basis>("manufacturing");
  const [period, setPeriod] = useState<PeriodKey>("this_month");

  const unitsQ = useQuery({
    queryKey: ["stock-dash-units", wsId],
    enabled: !!wsId,
    queryFn: async () =>
      unwrap(
        await listVehicleUnitsPaged<UnitRow>(wsId!, {
          columns:
            "id, frame_number, model_name, model_variant, colour_name, vehicle_status, booking_status, fitting_status, condition_status, damage_note, dealer_id, location_id, received_date, manufacturing_date, dispatch_date, mrn_date",
          label: "stock-dash-units",
        }),
      ),
  });

  // Bookings are demand only (model/variant/colour) — they never reserve a unit.
  const bookingsQ = useQuery({
    queryKey: ["stock-dash-pending-bookings", wsId],
    enabled: !!wsId,
    queryFn: async () => fetchPendingBookings(wsId!),
  });
  const openBookings = useMemo(() => (bookingsQ.data ?? []).length, [bookingsQ.data]);

  // Allocations still at the allocation step — same figure as Sales › Allocations.
  const allocationsQ = useQuery({
    queryKey: ["stock-dash-pending-allocations", wsId],
    enabled: !!wsId,
    queryFn: async () => fetchPendingAllocations(wsId!),
  });
  const pendingAllocations = useMemo(() => (allocationsQ.data ?? []).length, [allocationsQ.data]);

  const transfersQ = useQuery({
    queryKey: ["stock-dash-transfers", wsId],
    enabled: !!wsId,
    queryFn: async () => {
      const data = unwrap(
        await selectMany({
          table: "stock_transfers",
          columns:
            "id, number, transfer_date, status, from_dealer_id, from_location_id, to_dealer_id, to_location_id, to_external_dealer_id, dispatched_at, received_at, stock_transfer_items(count)",
          filters: [{ op: "eq", column: "workspace_id", value: wsId! }],
          orderBy: { column: "transfer_date", ascending: false },
          limit: 200,
        }),
      );
      return data as unknown as TransferRow[];
    },
  });

  const invoicesQ = useQuery({
    queryKey: ["stock-dash-invoices", wsId],
    enabled: !!wsId,
    queryFn: async () =>
      unwrap(
        await pagedSelect<InvoiceRow>({
          table: "sales_invoices",
          columns: "id, invoice_date, status, dealer_id, location_id, vehicle_unit_id",
          filters: [{ op: "eq", column: "workspace_id", value: wsId! }],
          orderBy: { column: "id", ascending: true },
          label: "stock-dash-invoices",
        }),
      ),
  });


  const eff = scopedFilter(userScope, dealer || undefined, branch && branch !== "__transit" ? branch : undefined);
  const effDealer = eff.dealerId ?? "";
  const effBranch = branch === "__transit" ? "__transit" : eff.branchId ?? "";
  const branchOptions = effDealer ? branchesByDealer.get(effDealer) ?? [] : [];

  const stock = useMemo(() => {
    let arr = (unitsQ.data ?? []).filter((u) => isInStock(u.vehicle_status) && !invoicedUnitIds.has(u.id));
    if (effDealer) arr = arr.filter((u) => u.dealer_id === effDealer);
    if (effBranch === "__transit") arr = arr.filter((u) => isUnitInTransit(u));
    else if (effBranch) arr = arr.filter((u) => u.location_id === effBranch && !isUnitInTransit(u));
    return arr;
  }, [unitsQ.data, effDealer, effBranch, invoicedUnitIds]);

  // Units physically on the floor (in-transit excluded) — used by all availability/ageing panels.
  // When the user explicitly picks the "In Transit" view, those units are the subject of the page.
  const floorStock = useMemo(
    () => (effBranch === "__transit" ? stock : stock.filter((u) => !isUnitInTransit(u))),
    [stock, effBranch],
  );

  const kpis = useMemo(() => {
    const transit = stock.filter((u) => isUnitInTransit(u)).length;
    const floor = floorStock;
    const booked = openBookings;
    const allocated = pendingAllocations;
    // Available = all physical floor stock; booking and allocation never reduce it.
    const available = floor.filter(isFloorStock).length;
    const ages = floor.map((u) => ageOf(u, basis)).filter((d): d is number => d != null);
    const avg = ages.length ? Math.round(ages.reduce((a, b) => a + b, 0) / ages.length) : 0;
    const old90 = ages.filter((d) => d > 90).length;
    const models = new Set(floor.map((u) => u.model_name ?? "—")).size;
    return { total: floor.length, available, transit, booked, allocated, avg, old90, models };
  }, [stock, floorStock, basis, openBookings, pendingAllocations]);

  const byDealer = useMemo(() => {
    const m = new Map<string, number>();
    for (const u of floorStock) {
      const name = u.dealer_id ? shortLocationLabel(u.dealer_id, byId) : "Unassigned";
      m.set(name, (m.get(name) ?? 0) + 1);
    }
    return Array.from(m, ([name, units]) => ({ name, units })).sort((a, b) => b.units - a.units);
  }, [floorStock, byId]);


  const byBranch = useMemo(() => {
    const m = new Map<string, number>();
    for (const u of floorStock) {
      const name = isUnitInTransit(u)
        ? IN_TRANSIT
        : u.location_id ? shortLocationLabel(u.location_id, byId) : "Unassigned";
      m.set(name, (m.get(name) ?? 0) + 1);
    }
    return Array.from(m, ([name, units]) => ({ name, units })).sort((a, b) => b.units - a.units);
  }, [floorStock, byId]);

  const byBucket = useMemo(() => {
    const counts = AGE_BUCKETS.map((b) => ({ name: b.label, units: 0 }));
    let unknown = 0;
    for (const u of floorStock) {
      const d = ageOf(u, basis);
      if (d == null) { unknown++; continue; }
      const idx = AGE_BUCKETS.findIndex((b) => b.test(d));
      if (idx >= 0) counts[idx].units++;
    }
    return unknown ? [...counts, { name: "No date", units: unknown }] : counts;
  }, [floorStock, basis]);

  const byModel = useMemo(() => {
    const m = new Map<string, number>();
    for (const u of floorStock) {
      const name = u.model_name ?? "—";
      m.set(name, (m.get(name) ?? 0) + 1);
    }
    return Array.from(m, ([name, units]) => ({ name, units })).sort((a, b) => b.units - a.units).slice(0, 8);
  }, [floorStock]);

  // ---- Condition & fitting -------------------------------------------------
  const quality = useMemo(() => {
    const full = floorStock.filter((u) => (u.fitting_status ?? "").toLowerCase() === FULL_FITTING.toLowerCase()).length;
    const damaged = floorStock.filter((u) => (u.condition_status ?? "") === DAMAGED).length;
    const withNote = floorStock.filter((u) => (u.damage_note ?? "").trim().length > 0).length;
    // Condition defaults to Good until a unit is explicitly marked Damaged.
    const good = floorStock.length - damaged;
    const conditionMix = [
      { name: "Good", units: good },
      { name: "Damaged", units: damaged },
    ];
    const fittingMix = [
      { name: "Full fitting", units: full },
      { name: "Not set", units: floorStock.length - full },
    ];
    return { full, damaged, withNote, conditionMix, fittingMix };
  }, [floorStock]);

  const damagedUnits = useMemo(
    () => floorStock.filter((u) => (u.condition_status ?? "") === DAMAGED || (u.damage_note ?? "").trim()).slice(0, 10),
    [floorStock],
  );


  // ---- Transfers -----------------------------------------------------------
  const transfers = useMemo(() => {
    let arr = transfersQ.data ?? [];
    if (effDealer) arr = arr.filter((t) => t.from_dealer_id === effDealer || t.to_dealer_id === effDealer);
    if (effBranch && effBranch !== "__transit") {
      arr = arr.filter((t) => t.from_location_id === effBranch || t.to_location_id === effBranch);
    }
    return arr;
  }, [transfersQ.data, effDealer, effBranch]);

  const transferKpis = useMemo(() => {
    const unitsOf = (t: TransferRow) => t.stock_transfer_items?.[0]?.count ?? 0;
    const open = transfers.filter((t) => OPEN_TRANSFER.has((t.status ?? "").toLowerCase()));
    const ms = monthStart();
    const receivedThisMonth = transfers.filter(
      (t) => (t.status ?? "").toLowerCase() === "received" && (t.received_at ?? t.transfer_date ?? "").slice(0, 10) >= ms,
    ).length;
    const sentOut = transfers.filter(
      (t) => (t.status ?? "").toLowerCase() === "sent_out" && ((t as { dispatched_at?: string | null }).dispatched_at ?? t.transfer_date ?? "").slice(0, 10) >= ms,
    );
    return {
      sentOutUnits: sentOut.reduce((a, t) => a + unitsOf(t), 0),
      open: open.length,
      moving: open.reduce((a, t) => a + unitsOf(t), 0),
      receivedThisMonth,
      unitsOf,
    };
  }, [transfers]);

  // ---- Demand: most sold / most interested ---------------------------------
  const from = periodStart(period);
  const unitById = useMemo(() => new Map((unitsQ.data ?? []).map((u) => [u.id, u])), [unitsQ.data]);
  const stockByModel = useMemo(() => {
    const m = new Map<string, number>();
    for (const u of floorStock) m.set(u.model_name ?? "—", (m.get(u.model_name ?? "—") ?? 0) + 1);
    return m;
  }, [floorStock]);

  const mostSold = useMemo(() => {
    const m = new Map<string, number>();
    for (const inv of invoicesQ.data ?? []) {
      if ((inv.status ?? "").toLowerCase() === "cancelled") continue;
      const d = (inv.invoice_date ?? "").slice(0, 10);
      if (!d || d < from) continue;
      if (effDealer && inv.dealer_id !== effDealer) continue;
      if (effBranch && effBranch !== "__transit" && inv.location_id !== effBranch) continue;
      const name = (inv.vehicle_unit_id ? unitById.get(inv.vehicle_unit_id)?.model_name : null) ?? "—";
      m.set(name, (m.get(name) ?? 0) + 1);
    }
    return Array.from(m, ([name, sold]) => ({ name, sold, onHand: stockByModel.get(name) ?? 0 }))
      .sort((a, b) => b.sold - a.sold)
      .slice(0, 10);
  }, [invoicesQ.data, from, effDealer, effBranch, unitById, stockByModel]);


  // Units received into stock in the period (received date, then MRN, then dispatch).
  const mostPurchased = useMemo(() => {
    const m = new Map<string, number>();
    for (const u of unitsQ.data ?? []) {
      const d = (u.received_date ?? u.mrn_date ?? u.dispatch_date ?? "").slice(0, 10);
      if (!d || d < from) continue;
      if (effDealer && u.dealer_id !== effDealer) continue;
      if (effBranch && effBranch !== "__transit" && u.location_id !== effBranch) continue;
      const name = u.model_name?.trim() || "—";
      m.set(name, (m.get(name) ?? 0) + 1);
    }
    return Array.from(m, ([name, purchased]) => ({ name, purchased, onHand: stockByModel.get(name) ?? 0 }))
      .sort((a, b) => b.purchased - a.purchased)
      .slice(0, 10);
  }, [unitsQ.data, from, effDealer, effBranch, stockByModel]);

  const oldest = useMemo(() => {
    return stock
      .map((u) => ({ u, age: ageOf(u, basis) }))
      .filter((r): r is { u: UnitRow; age: number } => r.age != null)
      .sort((a, b) => b.age - a.age)
      .slice(0, 10);
  }, [stock, basis]);

  if (wsLoading) return <div className="p-6 text-sm text-muted-foreground">Loading…</div>;

  const basisLabel = BASES.find((b) => b.key === basis)?.label ?? "";

  return (
    <div>
      <PageHeader title="Stock Dashboard" subtitle="Key stock indicators, distribution and ageing" />
      <div className="p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap gap-2 items-center">
          <select className="h-9 rounded-md border border-input bg-background text-foreground px-3 text-sm"
            value={effDealer} onChange={(e) => { setDealer(e.target.value); setBranch(""); }}>
            <option value="">All dealers</option>
            {dealers.map((d) => <option key={d.id} value={d.id}>{locationLabel(d)}</option>)}
          </select>
          <select className="h-9 rounded-md border border-input bg-background text-foreground px-3 text-sm"
            value={effBranch} onChange={(e) => setBranch(e.target.value)}>
            <option value="">All branches</option>
            <option value="__transit">{IN_TRANSIT}</option>
            {branchOptions.map((b) => <option key={b.id} value={b.id}>{locationLabel(b)}</option>)}
          </select>
          <div className="flex items-center gap-1 ml-auto">
            {BASES.map((b) => (
              <button key={b.key} type="button" onClick={() => setBasis(b.key)}
                className={`px-2.5 py-1.5 text-xs rounded-md border ${basis === b.key ? "bg-primary text-primary-foreground border-primary" : "border-input"}`}>
                {b.label}
              </button>
            ))}
          </div>
        </div>

        {unitsQ.isLoading ? (
          <div className="text-sm text-muted-foreground">Loading…</div>
        ) : (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-7 gap-3">
              <KpiCard label="Available units" value={String(kpis.available)} icon={Boxes} tone={kpiTone(0)} hint="All physical floor stock — in-transit units are counted separately" />
              <KpiCard label="In transit" value={String(kpis.transit)} icon={Truck} tone={kpiTone(1)} hint="Stays in transit until received" />
              <KpiCard label="Pending bookings" value={String(kpis.booked)} icon={ShoppingCart} tone={kpiTone(2)} hint="Bookings still at the booking step — no vehicle held yet" />
              <KpiCard label="Allocated" value={String(kpis.allocated)} icon={ClipboardList} tone={kpiTone(4)} />
              <KpiCard label={`Avg ${basisLabel.toLowerCase()}`} value={`${kpis.avg}d`} icon={CalendarClock} tone={kpiTone(3)} />
              <KpiCard label="Aged 90+ days" value={String(kpis.old90)} icon={AlertTriangle} positiveIsGood={false} tone={kpiTone(5)} />
              <KpiCard label="Models in stock" value={String(kpis.models)} icon={Bike} tone={kpiTone(4)} />
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3">
              <KpiCard
                label="Full fitting"
                value={String(quality.full)}
                hint={kpis.total ? `${Math.round((quality.full / kpis.total) * 100)}% of stock` : undefined}
                icon={Wrench}
                tone={kpiTone(1)}
              />
              <KpiCard
                label="Damaged units"
                value={String(quality.damaged)}
                hint={quality.withNote ? `${quality.withNote} with damage note` : "No damage notes"}
                icon={ShieldAlert}
                tone={kpiTone(3)}
              />
              <KpiCard label="Transfers in progress" value={String(transferKpis.open)} icon={ArrowLeftRight} tone={kpiTone(0)} />
              <KpiCard label="Units moving" value={String(transferKpis.moving)} hint="In open transfers" icon={Truck} tone={kpiTone(5)} />
              <KpiCard label="Transfers received" value={String(transferKpis.receivedThisMonth)} hint="This month" icon={PackageCheck} tone={kpiTone(2)} />
              <KpiCard label="Transferred to other dealers" value={String(transferKpis.sentOutUnits)} hint="Units sent to outside dealers this month" icon={ArrowLeftRight} tone={kpiTone(4)} />
            </div>

            <div className="grid gap-3 lg:grid-cols-2">
              <ChartCard title="Dealer-wise stock" subtitle="Available units per dealer">
                <div className="h-52 sm:h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={byDealer} margin={cl.margin}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                      <XAxis dataKey="name" tick={cl.tick} {...cl.xAxisCategory} tickFormatter={cl.truncate(8)} />
                      <YAxis tick={cl.tick} allowDecimals={false} />
                      <Tooltip cursor={{ fill: "var(--muted)", opacity: 0.35 }} contentStyle={TOOLTIP_STYLE} />
                      <Bar dataKey="units" radius={[6, 6, 0, 0]}>
                        {byDealer.map((_, i) => <Cell key={i} fill={chartColor(i)} />)}
                        <LabelList dataKey="units" position="top" style={CHART_LABEL_STYLE} formatter={hideZero} />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </ChartCard>

              <ChartCard title="Branch-wise stock" subtitle="In Transit shown as its own location">
                <div className="h-52 sm:h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={byBranch} margin={cl.margin}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                      <XAxis dataKey="name" tick={cl.tick} {...cl.xAxisCategory} tickFormatter={cl.truncate(8)} />
                      <YAxis tick={cl.tick} allowDecimals={false} />
                      <Tooltip cursor={{ fill: "var(--muted)", opacity: 0.35 }} contentStyle={TOOLTIP_STYLE} />
                      <Bar dataKey="units" radius={[6, 6, 0, 0]}>
                        {byBranch.map((_, i) => <Cell key={i} fill={chartColor(i + 2)} />)}
                        <LabelList dataKey="units" position="top" style={CHART_LABEL_STYLE} formatter={hideZero} />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </ChartCard>

              <ChartCard title="Age distribution" subtitle={basisLabel}>
                <div className="h-52 sm:h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={byBucket} margin={cl.margin}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                      <XAxis dataKey="name" tick={cl.tick} />
                      <YAxis tick={cl.tick} allowDecimals={false} />
                      <Tooltip cursor={{ fill: "var(--muted)", opacity: 0.35 }} contentStyle={TOOLTIP_STYLE} />
                      <Bar dataKey="units" radius={[6, 6, 0, 0]}>
                        {byBucket.map((b, i) => <Cell key={i} fill={AGE_BUCKET_COLORS[b.name] ?? chartColor(i)} />)}
                        <LabelList dataKey="units" position="top" style={CHART_LABEL_STYLE} formatter={hideZero} />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </ChartCard>

              <ChartCard title="Stock by model" subtitle="Top models by units on hand">
                <div className="h-52 sm:h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={byModel} layout="vertical" margin={cl.verticalMargin}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" horizontal={false} />
                      <XAxis type="number" tick={cl.tick} allowDecimals={false} />
                      <YAxis type="category" dataKey="name" tick={cl.tick} width={cl.catWidth} tickFormatter={cl.truncate()} />
                      <Tooltip cursor={{ fill: "var(--muted)", opacity: 0.35 }} contentStyle={TOOLTIP_STYLE} />
                      <Bar dataKey="units" radius={[0, 6, 6, 0]}>
                        {byModel.map((_, i) => <Cell key={i} fill={chartColor(i + 4)} />)}
                        <LabelList dataKey="units" position="right" style={CHART_LABEL_STYLE} formatter={hideZero} />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </ChartCard>
            </div>


            <div className="grid gap-3 lg:grid-cols-2">
              <ChartCard title="Condition" subtitle="Available units by recorded condition">
                <div className="h-44 sm:h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={quality.conditionMix} margin={cl.margin}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                      <XAxis dataKey="name" tick={cl.tick} interval={0} />
                      <YAxis tick={cl.tick} allowDecimals={false} />
                      <Tooltip cursor={{ fill: "var(--muted)", opacity: 0.35 }} contentStyle={TOOLTIP_STYLE} />
                      <Bar dataKey="units" radius={[6, 6, 0, 0]}>
                        {quality.conditionMix.map((d, i) => (
                          <Cell key={i} fill={d.name === "Damaged" ? "var(--chart-4)" : chartColor(i)} />
                        ))}
                        <LabelList dataKey="units" position="top" style={CHART_LABEL_STYLE} formatter={hideZero} />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </ChartCard>

              <ChartCard title="Fitting" subtitle="Units marked as full fitting">
                <div className="h-44 sm:h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={quality.fittingMix} margin={cl.margin}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                      <XAxis dataKey="name" tick={cl.tick} interval={0} />
                      <YAxis tick={cl.tick} allowDecimals={false} />
                      <Tooltip cursor={{ fill: "var(--muted)", opacity: 0.35 }} contentStyle={TOOLTIP_STYLE} />
                      <Bar dataKey="units" radius={[6, 6, 0, 0]}>
                        {quality.fittingMix.map((_, i) => <Cell key={i} fill={chartColor(i + 1)} />)}
                        <LabelList dataKey="units" position="top" style={CHART_LABEL_STYLE} formatter={hideZero} />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </ChartCard>
            </div>

            {damagedUnits.length > 0 && (
              <div>
                <div className="text-sm font-medium mb-2">Damaged units</div>
                <DataTable columns={["Frame no", "Model / Variant / Colour", "Location", "Damage note", "Age"]}>
                  {damagedUnits.map((u) => {
                    const age = ageOf(u, basis);
                    return (
                      <tr key={u.id} className="border-b border-glass-border/60 last:border-0 hover:bg-muted/40">
                        <td className="px-4 py-2 text-xs font-medium">
                          <Link to="/c/$slug/stocks/units/$unitId" params={{ slug, unitId: u.id }} className="hover:underline">
                            {u.frame_number}
                          </Link>
                        </td>
                        <td className="px-4 py-2 text-xs">
                          {[u.model_name, u.model_variant, u.colour_name].filter(Boolean).join(" · ") || "—"}
                        </td>
                        <td className="px-4 py-2 text-xs">
                          {isUnitInTransit(u) ? IN_TRANSIT : u.location_id ? shortLocationLabel(u.location_id, byId, "—") : IN_TRANSIT}
                        </td>
                        <td className="px-4 py-2 text-xs text-red-600 dark:text-red-400">{u.damage_note || "—"}</td>
                        <td className="px-4 py-2 text-xs">{age == null ? "—" : `${age} days`}</td>
                      </tr>
                    );
                  })}
                </DataTable>
              </div>
            )}

            <div>
              <div className="text-sm font-medium mb-2">Recent stock transfers</div>
              {transfers.length === 0 ? (
                <div className="text-sm text-muted-foreground">No transfers in this selection.</div>
              ) : (
                <DataTable columns={["Number", "Date", "From", "To", "Units", "Status"]}>
                  {transfers.slice(0, 10).map((t) => (
                    <tr key={t.id} className="border-b border-glass-border/60 last:border-0 hover:bg-muted/40">
                      <td className="px-4 py-2 text-xs font-medium">{t.number || "—"}</td>
                      <td className="px-4 py-2 text-xs">{formatDate(t.transfer_date ?? "")}</td>
                      <td className="px-4 py-2 text-xs">{t.from_location_id ? shortLocationLabel(t.from_location_id, byId, "—") : "—"}</td>
                      <td className="px-4 py-2 text-xs">{t.to_location_id ? shortLocationLabel(t.to_location_id, byId, "—") : "—"}</td>
                      <td className="px-4 py-2 text-xs">{transferKpis.unitsOf(t)}</td>
                      <td className="px-4 py-2 text-xs">
                        <span className={`inline-flex rounded-full px-2 py-0.5 font-medium capitalize ${transferStatusClass(t.status)}`}>
                          {(t.status ?? "—").replace(/_/g, " ")}
                        </span>
                      </td>
                    </tr>
                  ))}
                </DataTable>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="text-sm font-medium">Demand</div>
              <div className="flex flex-wrap items-center gap-1">
                {PERIODS.map((p) => (
                  <button key={p.key} type="button" onClick={() => setPeriod(p.key)}
                    className={`px-2.5 py-1.5 text-xs rounded-md border ${period === p.key ? "bg-primary text-primary-foreground border-primary" : "border-input"}`}>
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-3 lg:grid-cols-3">
              <div>
                <div className="text-sm font-medium mb-2">Most sold models</div>
                {mostSold.length === 0 ? (
                  <div className="text-sm text-muted-foreground">No retails in this period.</div>
                ) : (
                  <DataTable columns={["Model", "Sold", "In stock"]}>
                    {mostSold.map((r) => (
                      <tr key={r.name} className="border-b border-glass-border/60 last:border-0 hover:bg-muted/40">
                        <td className="px-4 py-2 text-xs font-medium">{r.name}</td>
                        <td className="px-4 py-2 text-xs">{r.sold}</td>
                        <td className={`px-4 py-2 text-xs ${r.onHand === 0 ? "text-red-600 dark:text-red-400 font-medium" : ""}`}>{r.onHand}</td>
                      </tr>
                    ))}
                  </DataTable>
                )}
              </div>

              <div>
                <div className="text-sm font-medium mb-2">Most purchased models</div>
                {mostPurchased.length === 0 ? (
                  <div className="text-sm text-muted-foreground">No units received in this period.</div>
                ) : (
                  <DataTable columns={["Model", "Purchased", "In stock"]}>
                    {mostPurchased.map((r) => (
                      <tr key={r.name} className="border-b border-glass-border/60 last:border-0 hover:bg-muted/40">
                        <td className="px-4 py-2 text-xs font-medium">{r.name}</td>
                        <td className="px-4 py-2 text-xs">{r.purchased}</td>
                        <td className={`px-4 py-2 text-xs ${r.onHand === 0 ? "text-red-600 dark:text-red-400 font-medium" : ""}`}>{r.onHand}</td>
                      </tr>
                    ))}
                  </DataTable>
                )}
              </div>
            </div>

            <div>
              <div className="text-sm font-medium mb-2">Top 10 oldest stock · {basisLabel}</div>
              {oldest.length === 0 ? (
                <div className="text-sm text-muted-foreground">No dated units in this selection.</div>
              ) : (
                <DataTable columns={["Frame no", "Model / Variant / Colour", "Location", "Date", "Age"]}>
                  {oldest.map(({ u, age }) => (
                    <tr key={u.id} className="border-b border-glass-border/60 last:border-0 hover:bg-muted/40">
                      <td className="px-4 py-2 text-xs font-medium">
                        <Link to="/c/$slug/stocks/units/$unitId" params={{ slug, unitId: u.id }} className="hover:underline">
                          {u.frame_number}
                        </Link>
                      </td>
                      <td className="px-4 py-2 text-xs">
                        {[u.model_name, u.model_variant, u.colour_name].filter(Boolean).join(" · ") || "—"}
                      </td>
                      <td className="px-4 py-2 text-xs">
                        {isUnitInTransit(u) ? IN_TRANSIT : u.location_id ? shortLocationLabel(u.location_id, byId, "—") : IN_TRANSIT}
                      </td>
                      <td className="px-4 py-2 text-xs">
                        {formatDate((basis === "manufacturing" ? u.manufacturing_date : basis === "dispatch" ? u.dispatch_date : u.mrn_date) ?? "")}
                      </td>
                      <td className="px-4 py-2 text-xs">
                        <span className={`inline-flex rounded-full px-2 py-0.5 font-medium ${ageToneClass(age)}`}>{age} days</span>
                      </td>
                    </tr>
                  ))}
                </DataTable>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
