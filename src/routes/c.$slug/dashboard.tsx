import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useMemo } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { zodValidator, fallback } from "@/lib/zod-search";
import { z } from "zod";
import {
  ResponsiveContainer, XAxis, YAxis, Tooltip, CartesianGrid,
  BarChart, Bar, PieChart, Pie, Cell, Legend, LabelList,
} from "recharts";
import {
  ShoppingBag, Boxes, Truck,
  CalendarCheck, Wrench,
  ClipboardCheck, ClipboardList, PackageCheck, RefreshCw,
} from "lucide-react";
import { Button } from "@/components/ui/button";

import { PageHeader } from "@/components/app/PageHeader";

import { useWorkspace } from "@/hooks/use-workspace";
import { scopedFilter } from "@/lib/scope";
import { useLocations } from "@/components/app/DealerBranchFields";

import { useIsMobile } from "@/hooks/use-mobile";
import { DateRangeToolbar } from "@/components/dashboard/DateRangeToolbar";
import { KpiCard } from "@/components/dashboard/KpiCard";
import { ChartCard } from "@/components/dashboard/ChartCard";
import { useChartLayout } from "@/lib/chart-responsive";
import {
  resolveRange, previousPeriod, pctDelta, fmtNumber, fmtPct, ymd,
  AGE_BUCKET_COLORS, CHART_LABEL_STYLE, TOOLTIP_STYLE, chartColor, kpiTone,
  type RangePreset,
} from "@/lib/dashboard";
import { AGE_BUCKETS } from "@/lib/stock-fields";
import {
  salesKpiQuery, stockKpiQuery, cancelledKpiQuery,
  bookingsKpiQuery, registrationsKpiQuery, insuranceKpiQuery,
  branchStockSalesQuery, stockByModelQuery, purchaseInwardQuery,
} from "@/lib/dashboard.queries";


const searchSchema = z.object({
  tab: fallback(z.string().optional(), undefined),
  preset: fallback(z.string(), "this_month").default("this_month"),
  from: fallback(z.string().optional(), undefined),
  to: fallback(z.string().optional(), undefined),
  dealer: fallback(z.string().optional(), undefined),
  branch: fallback(z.string().optional(), undefined),

});


export const Route = createFileRoute("/c/$slug/dashboard")({
  head: () => ({ meta: [{ title: "Dashboard — Smart Work Plus" }] }),
  validateSearch: zodValidator(searchSchema),
  beforeLoad: ({ params, search }) => {
    if (search.tab === "flow") {
      throw redirect({
        to: "/c/$slug/flow-dashboard",
        params: { slug: params.slug },
        search: {
          preset: search.preset,
          from: search.from,
          to: search.to,
          dealer: search.dealer,
          branch: search.branch,
        },
        replace: true,
      });
    }
  },
  component: DashboardPage,
});

const hideZero = (v: unknown) => (Number(v) ? String(v) : "");

// Value label rendered on each pie slice (hidden for tiny slices).
function pieLabel(props: Record<string, number>) {
  const { cx, cy, midAngle, innerRadius, outerRadius, value, percent } = props;
  if (!value || percent < 0.05) return null;
  const r = innerRadius + (outerRadius - innerRadius) * 0.55;
  const rad = -midAngle * (Math.PI / 180);
  return (
    <text
      x={cx + r * Math.cos(rad)}
      y={cy + r * Math.sin(rad)}
      textAnchor="middle"
      dominantBaseline="central"
      fill="var(--chart-label)"
      fontSize={11}
      fontWeight={700}
    >
      {value}
    </text>
  );
}

function DashboardPage() {
  const { currentWorkspace, hasPermission, hasModule, scope: userScope } = useWorkspace();
  const isMobile = useIsMobile();
  const cl = useChartLayout();
  const catW = cl.catWidth;
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const qc = useQueryClient();
  const wsId = currentWorkspace?.id ?? "";
  const eff = scopedFilter(userScope, search.dealer, search.branch);
  const dealerId = eff.dealerId ?? null;
  const branchId = eff.branchId ?? null;


  const preset = (search.preset as RangePreset) || "this_month";
  const range = useMemo(() => resolveRange(preset, search.from, search.to), [preset, search.from, search.to]);
  const prev = useMemo(() => previousPeriod(range), [range]);

  const canSales = hasModule("sales") && hasPermission("sales.view");
  const canStocks = hasModule("stocks") && hasPermission("stocks.view");
  const canPurchases = hasModule("purchases") && hasPermission("purchases.view");

  // Dealers / branches for the toolbar filters
  const { dealers, branchesByDealer } = useLocations(wsId || undefined);
  const dealerOptions = useMemo(
    () => dealers.map((d) => ({ id: d.id, name: d.code ?? d.name, code: d.code })),
    [dealers],
  );
  const branchOptions = useMemo(() => {
    const list = dealerId
      ? branchesByDealer.get(dealerId) ?? []
      : Array.from(branchesByDealer.values()).flat();
    return list.map((b) => ({ id: b.id, name: b.code ?? b.name, code: b.code }));
  }, [dealerId, branchesByDealer]);

  // Current period (keepPreviousData prevents zero-flashes during filter/date changes)
  const salesCur = useQuery({ ...salesKpiQuery({ wsId, range, dealerId, branchId }), enabled: !!wsId && canSales, placeholderData: keepPreviousData });
  const stockCur = useQuery({ ...stockKpiQuery({ wsId, dealerId, branchId }), enabled: !!wsId && canStocks, placeholderData: keepPreviousData });
  const cancelledCur = useQuery({ ...cancelledKpiQuery({ wsId, range, dealerId, branchId }), enabled: !!wsId && canSales, placeholderData: keepPreviousData });

  const bookCur = useQuery({ ...bookingsKpiQuery({ wsId, range, dealerId, branchId }), enabled: !!wsId && canSales, placeholderData: keepPreviousData });
  const regCur = useQuery({ ...registrationsKpiQuery({ wsId, range, dealerId, branchId }), enabled: !!wsId && canSales, placeholderData: keepPreviousData });
  const insCur = useQuery({ ...insuranceKpiQuery({ wsId, range, dealerId, branchId }), enabled: !!wsId && canSales, placeholderData: keepPreviousData });

  // Previous period for deltas
  const salesPrev = useQuery({ ...salesKpiQuery({ wsId, range: prev, dealerId, branchId }), enabled: !!wsId && canSales, placeholderData: keepPreviousData });
  
  const bookPrev = useQuery({ ...bookingsKpiQuery({ wsId, range: prev, dealerId, branchId }), enabled: !!wsId && canSales, placeholderData: keepPreviousData });

  const units = salesCur.data?.units ?? 0;
  const unitsPrev = salesPrev.data?.units ?? 0;
  // Shared definition: "New bookings" = live bookings dated in range (see booking-counts.ts).
  const bookings = bookCur.data?.pending ?? 0;
  const bookingsPrev = bookPrev.data?.pending ?? 0;

  const cancelledInvoices = cancelledCur.data?.invoices ?? 0;
  const cancelledBookings = cancelledCur.data?.bookings ?? 0;

  const avail = stockCur.data?.available ?? 0;
  const transit = stockCur.data?.transit ?? 0;
  const bookedStock = stockCur.data?.booked ?? 0;
  const allocatedStock = stockCur.data?.allocated ?? 0;
  const damagedUnits = stockCur.data?.damaged ?? 0;
  const inStockTotal = stockCur.data?.total ?? 0;
  const damagedPct = inStockTotal ? (damagedUnits / inStockTotal) * 100 : 0;
  const avgAge = stockCur.data?.avgAge ?? 0;


  const unitsSpark = (salesCur.data?.daily ?? []).map((d) => d.units);

  const stockMix = useMemo(() => {
    const labels: Record<string, string> = {
      available: "Available", booked: "Booked", allocated: "Allocated", transit: "In Transit",
    };
    const order = ["available", "booked", "allocated", "transit"];
    const mix = stockCur.data?.statusMix ?? {};
    return order
      .filter((k) => (mix[k] ?? 0) > 0)
      .map((k) => ({ name: labels[k] ?? k, value: mix[k] ?? 0 }));
  }, [stockCur.data]);
  const agedData = useMemo(() => {
    const aged = stockCur.data?.aged ?? {};
    return AGE_BUCKETS.map((b) => ({ bucket: b.key, count: aged[b.key] ?? 0 }));
  }, [stockCur.data]);


  const branchStockSales = useQuery({ ...branchStockSalesQuery({ wsId, range, dealerId, branchId }), enabled: !!wsId && (canStocks || canSales), placeholderData: keepPreviousData });
  const branchRows = branchStockSales.data ?? [];
  const branchChartHeight = Math.max(224, branchRows.length * (isMobile ? 34 : 40) + 60);
  const stockByModel = useQuery({ ...stockByModelQuery({ wsId, dealerId, branchId }), enabled: !!wsId && canStocks, placeholderData: keepPreviousData });

  // Purchase = units received into stock in range
  const purchaseCur = useQuery({ ...purchaseInwardQuery({ wsId, range, dealerId, branchId }), enabled: !!wsId && canPurchases, placeholderData: keepPreviousData });
  const purchasePrev = useQuery({ ...purchaseInwardQuery({ wsId, range: prev, dealerId, branchId }), enabled: !!wsId && canPurchases, placeholderData: keepPreviousData });
  const purchaseTotal = purchaseCur.data?.total ?? 0;
  const purchaseSpark = (purchaseCur.data?.daily ?? []).map((d) => d.units);
  const purchaseByModel = purchaseCur.data?.byModel ?? [];
  const purchaseByBranch = purchaseCur.data?.byBranch ?? [];
  const purchaseModelHeight = Math.max(224, purchaseByModel.length * (isMobile ? 30 : 34) + 50);
  const purchaseBranchHeight = Math.max(224, purchaseByBranch.length * (isMobile ? 34 : 40) + 50);



  const agedOver90 = stockCur.data?.aged?.["90+"] ?? 0;
  const agedPct = avail ? (agedOver90 / avail) * 100 : 0;

  const invoiceTotal = regCur.data?.invoices ?? 0;
  const regPending = regCur.data?.pending ?? 0;
  const regPendingPct = invoiceTotal ? (regPending / invoiceTotal) * 100 : 0;
  const insPending = insCur.data?.pending ?? 0;
  const insPendingPct = invoiceTotal ? (insPending / invoiceTotal) * 100 : 0;


  const isRefreshingDashboard =
    salesCur.isFetching ||
    stockCur.isFetching ||
    bookCur.isFetching ||
    regCur.isFetching ||
    insCur.isFetching ||
    branchStockSales.isFetching ||
    stockByModel.isFetching ||
    purchaseCur.isFetching;

  return (
    <div>
      <PageHeader
        title="Dashboard"
        subtitle={currentWorkspace?.name ?? ""}
        actions={
          <div className="flex w-full sm:w-auto flex-col sm:flex-row sm:items-center gap-2">
            <DateRangeToolbar
              value={{ preset, from: search.from, to: search.to }}
              onChange={(v) => navigate({ search: (p: Record<string, unknown>) => ({ ...p, preset: v.preset, from: v.from, to: v.to }) })}
              dealers={dealerOptions}
              dealerId={eff.dealerId}
              onDealerChange={(id) => navigate({ search: (p: Record<string, unknown>) => ({ ...p, dealer: id, branch: undefined }) })}
              branches={branchOptions}
              branchId={eff.branchId}
              onBranchChange={(id) => navigate({ search: (p: Record<string, unknown>) => ({ ...p, branch: id }) })}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isRefreshingDashboard}
              onClick={() => {
                void qc.invalidateQueries({ queryKey: ["dash"] });
              }}
              className="h-10 sm:h-8 px-2.5 gap-1.5 shrink-0"
              title="Refresh current dashboard"
              aria-label="Refresh dashboard"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isRefreshingDashboard ? "animate-spin" : ""}`} />
              <span className="sm:hidden">Refresh</span>
            </Button>
          </div>
        }
      />

      <div className="p-3 sm:p-6 space-y-4 sm:space-y-6 min-w-0 overflow-x-hidden">
        {/* KPI row */}
        <div className="grid grid-cols-2 lg:grid-cols-4 xl:grid-cols-4 2xl:grid-cols-5 gap-2.5 sm:gap-3">
          {canStocks && (
            <KpiCard
              label="Available stock" value={fmtNumber(avail)} icon={Boxes} tone={kpiTone(4)}
              hint="All non-retail floor units, including booked and allocated; excludes in transit"
            />
          )}
          {canStocks && (
            <KpiCard
              label="In transit" value={fmtNumber(transit)} icon={Truck} tone={kpiTone(5)}
              hint="Yet to be received — stays in transit even if booked or allocated"
            />
          )}
          {canSales && (
            <KpiCard
              label="Pending bookings" value={fmtNumber(bookings)} icon={CalendarCheck}
              tone={kpiTone(3)}
              hint="Bookings still at the booking step — allocated or invoiced ones excluded"
            />

          )}
          {canStocks && (
            <KpiCard
              label="Allocated stock" value={fmtNumber(allocatedStock)} icon={ClipboardList} tone={kpiTone(2)}
              hint="Allocations still at the allocation step — invoiced or cancelled ones excluded"
            />
          )}
          {canSales && (
            <KpiCard
              label="Total sales" value={fmtNumber(units)} icon={ShoppingBag}
              delta={pctDelta(units, unitsPrev)} spark={unitsSpark} tone={kpiTone(0)}
              hint="Units invoiced in range"
            />
          )}
          {canSales && (
            <KpiCard
              label="Insurance pending" value={fmtNumber(insPending)} icon={ClipboardList} positiveIsGood={false} tone={kpiTone(3)}
              hint="Invoices with no insurance policy yet — all time, not limited to the date range"
              footer={{ label: "Share of invoices", value: fmtPct(insPendingPct), tone: insPending ? "warn" : "good" }}
            />
          )}
          {canSales && (
            <KpiCard
              label="Registration pending" value={fmtNumber(regPending)} icon={ClipboardCheck} positiveIsGood={false} tone={kpiTone(4)}
              hint="Invoices with no RTO registration yet — all time, not limited to the date range"
              footer={{ label: "Share of invoices", value: fmtPct(regPendingPct), tone: regPending ? "warn" : "good" }}
            />
          )}
          {canSales && (
            <KpiCard
              label="Invoices cancelled" value={fmtNumber(cancelledInvoices)} icon={ClipboardList} positiveIsGood={false} tone={kpiTone(0)}
              hint="Invoices cancelled in range"
            />
          )}
          {canPurchases && (
            <KpiCard
              label="Total purchase" value={fmtNumber(purchaseTotal)} icon={PackageCheck}
              delta={pctDelta(purchaseTotal, purchasePrev.data?.total ?? 0)} spark={purchaseSpark} tone={kpiTone(5)}
              hint="Units received into stock in range"
            />
          )}
          {canStocks && (
            <KpiCard
              label="Damaged units" value={fmtNumber(damagedUnits)} icon={Wrench} positiveIsGood={false} tone={kpiTone(1)}
              hint="Units in stock marked damaged"
              footer={{ label: "Share of stock", value: fmtPct(damagedPct), tone: damagedUnits ? "warn" : "good" }}
            />
          )}
        </div>



        {/* Branch stock vs sales + Stock by model */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 min-w-0">
          {(canStocks || canSales) && (
            <ChartCard title="Branch-wise Stock vs Sales" subtitle="Available stock vs units sold in range">
              <div style={{ height: branchChartHeight }}>
                {branchRows.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-xs text-muted-foreground">No branch data</div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%" minWidth={1} minHeight={1}>
                    <BarChart data={branchRows} layout="vertical" margin={cl.verticalMargin}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" horizontal={false} />
                      <XAxis type="number" tick={cl.tick} allowDecimals={false} />
                      <YAxis dataKey="branch" type="category" tick={cl.tick} width={catW} interval={0} tickFormatter={cl.truncate()} />
                      <Tooltip cursor={{ fill: "var(--muted)", opacity: 0.35 }} contentStyle={TOOLTIP_STYLE} />
                      <Legend wrapperStyle={cl.legend.wrapperStyle} />
                      <Bar dataKey="stock" fill="var(--chart-1)" radius={[0, 6, 6, 0]} name="Stock">
                        <LabelList dataKey="stock" position="right" style={CHART_LABEL_STYLE} formatter={hideZero} />
                      </Bar>
                      <Bar dataKey="sales" fill="var(--chart-2)" radius={[0, 6, 6, 0]} name="Sales">
                        <LabelList dataKey="sales" position="right" style={CHART_LABEL_STYLE} formatter={hideZero} />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </ChartCard>
          )}
          {canStocks && (
            <ChartCard title="Stock by Model" subtitle="Available units by model (top 8)">
              <div className="h-56 sm:h-64">
                {(stockByModel.data ?? []).length === 0 ? (
                  <div className="h-full flex items-center justify-center text-xs text-muted-foreground">No stock data</div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%" minWidth={1} minHeight={1}>
                    <BarChart data={stockByModel.data ?? []} layout="vertical" margin={cl.verticalMargin}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" horizontal={false} />
                      <XAxis type="number" tick={cl.tick} allowDecimals={false} />
                      <YAxis dataKey="model" type="category" tick={cl.tick} width={catW} tickFormatter={cl.truncate()} />
                      <Tooltip cursor={{ fill: "var(--muted)", opacity: 0.35 }} contentStyle={TOOLTIP_STYLE} />
                      <Bar dataKey="count" radius={[0, 6, 6, 0]}>
                        {(stockByModel.data ?? []).map((_, i) => <Cell key={i} fill={chartColor(i + 4)} />)}
                        <LabelList dataKey="count" position="right" style={CHART_LABEL_STYLE} formatter={hideZero} />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </ChartCard>
          )}
        </div>

        {/* Purchase (units received) */}
        {canPurchases && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 min-w-0">
            <ChartCard title="Model-wise Purchase" subtitle="Units received by model in range (top 10)">
              <div style={{ height: purchaseModelHeight }}>
                {purchaseByModel.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-xs text-muted-foreground">No purchases in this range</div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%" minWidth={1} minHeight={1}>
                    <BarChart data={purchaseByModel} layout="vertical" margin={cl.verticalMargin}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" horizontal={false} />
                      <XAxis type="number" tick={cl.tick} allowDecimals={false} />
                      <YAxis dataKey="name" type="category" tick={cl.tick} width={catW} interval={0} tickFormatter={cl.truncate()} />
                      <Tooltip cursor={{ fill: "var(--muted)", opacity: 0.35 }} contentStyle={TOOLTIP_STYLE} />
                      <Bar dataKey="count" radius={[0, 6, 6, 0]} name="Purchased">
                        {purchaseByModel.map((_, i) => <Cell key={i} fill={chartColor(i + 1)} />)}
                        <LabelList dataKey="count" position="right" style={CHART_LABEL_STYLE} formatter={hideZero} />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </ChartCard>
            <ChartCard title="Branch-wise Purchase" subtitle="Units received by branch in range">
              <div style={{ height: purchaseBranchHeight }}>
                {purchaseByBranch.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-xs text-muted-foreground">No purchases in this range</div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%" minWidth={1} minHeight={1}>
                    <BarChart data={purchaseByBranch} layout="vertical" margin={cl.verticalMargin}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" horizontal={false} />
                      <XAxis type="number" tick={cl.tick} allowDecimals={false} />
                      <YAxis dataKey="name" type="category" tick={cl.tick} width={catW} interval={0} tickFormatter={cl.truncate()} />
                      <Tooltip cursor={{ fill: "var(--muted)", opacity: 0.35 }} contentStyle={TOOLTIP_STYLE} />
                      <Bar dataKey="count" radius={[0, 6, 6, 0]} name="Purchased">
                        {purchaseByBranch.map((_, i) => <Cell key={i} fill={chartColor(i + 3)} />)}
                        <LabelList dataKey="count" position="right" style={CHART_LABEL_STYLE} formatter={hideZero} />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </ChartCard>
          </div>
        )}



        {/* Stock mix + aging */}
        {canStocks && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 min-w-0">
            <ChartCard title="Stock mix" subtitle={`${fmtNumber(inStockTotal)} units in stock${damagedUnits ? ` · ${fmtNumber(damagedUnits)} damaged` : ""}`}>
              <div className="h-56 sm:h-64">
                {stockMix.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-xs text-muted-foreground">No stock data</div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%" minWidth={1} minHeight={1}>
                    <PieChart>
                      <Pie data={stockMix} dataKey="value" nameKey="name" innerRadius={isMobile ? 38 : 50} outerRadius={isMobile ? 66 : 90} paddingAngle={2}
                        isAnimationActive={false} labelLine={false} label={pieLabel}>
                        {stockMix.map((_, i) => <Cell key={i} fill={chartColor(i)} stroke="var(--card)" strokeWidth={2} />)}
                      </Pie>
                      <Tooltip contentStyle={TOOLTIP_STYLE} />
                      <Legend wrapperStyle={cl.legend.wrapperStyle} />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </div>
            </ChartCard>
            <ChartCard title="Aged stock" subtitle="Available units by age (days since manufacturing)">
              <div className="h-56 sm:h-64">
                <ResponsiveContainer width="100%" height="100%" minWidth={1} minHeight={1}>
                  <BarChart data={agedData} margin={cl.margin}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                    <XAxis dataKey="bucket" tick={cl.tick} interval={0} tickFormatter={cl.truncate(8)} />
                    <YAxis tick={cl.tick} allowDecimals={false} />
                    <Tooltip cursor={{ fill: "var(--muted)", opacity: 0.35 }} contentStyle={TOOLTIP_STYLE} />
                    <Bar dataKey="count" radius={[6, 6, 0, 0]}>
                      {agedData.map((d, i) => <Cell key={i} fill={AGE_BUCKET_COLORS[d.bucket] ?? chartColor(i)} />)}
                      <LabelList dataKey="count" position="top" style={CHART_LABEL_STYLE} formatter={hideZero} />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </ChartCard>
          </div>
        )}

      </div>
    </div>
  );
}
