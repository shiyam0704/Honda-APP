import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { locationLabel } from "@/components/app/DealerBranchFields";
import { useMemo } from "react";
import { zodValidator, fallback } from "@/lib/zod-search";
import { z } from "zod";
import { differenceInDays, format, parseISO } from "date-fns";
import { Target, CalendarCheck, ReceiptText, XCircle, Phone, AlertCircle } from "lucide-react";
import {
  ResponsiveContainer, BarChart, Bar, LineChart, Line, XAxis, YAxis, Tooltip,
  CartesianGrid, Cell, LabelList,
} from "recharts";
import { useWorkspace } from "@/hooks/use-workspace";
import { scopedFilter } from "@/lib/scope";
import { PageHeader } from "@/components/app/PageHeader";
import { KpiCard } from "@/components/dashboard/KpiCard";
import { ChartCard } from "@/components/dashboard/ChartCard";
import { useChartLayout } from "@/lib/chart-responsive";
import { useLeadLocations, LeadFilterSelect } from "@/components/sales/lead-filters";
import { useLeadEmployees, leadDealerBranchOf, execOptionsFor, EMPTY_LEAD_EMPLOYEES } from "@/lib/lead-branch";
import { RetailReconciliation } from "@/components/leads/RetailReconciliation";

import { DateRangeToolbar } from "@/components/dashboard/DateRangeToolbar";
import {
  fmtPct, CHART_LABEL_STYLE, TOOLTIP_STYLE, chartColor, resolveRange, type RangePreset,
} from "@/lib/dashboard";
import { LEAD_PRESETS, stageOf, STAGE_LABELS, STAGE_KEYS, type StageKey } from "@/lib/lead-report";
import { CYCLE_RANK } from "@/lib/lead-enquiries";
import { useLeadEnquiries } from "@/lib/lead-enquiries.query";
import { useBusinessDate } from "@/lib/smart-cache";
import { LeadFreshnessBar } from "@/components/leads/LeadFreshnessBar";
import type { EnquiryRow } from "@/lib/lead-enquiries.types";
import { cn } from "@/lib/utils";


const searchSchema = z.object({
  dealer: fallback(z.string().optional(), undefined),
  branch: fallback(z.string().optional(), undefined),
  exec: fallback(z.string().optional(), undefined),
  team: fallback(z.string().optional(), undefined),
  stage: fallback(z.string().optional(), undefined),

  preset: fallback(z.string().optional(), undefined),
  from: fallback(z.string().optional(), undefined),
  to: fallback(z.string().optional(), undefined),
});

export const Route = createFileRoute("/c/$slug/leads/dashboard")({
  head: () => ({
    meta: [
      { title: "Lead Dashboard — Smart Work Plus" },
      { name: "description", content: "Enquiry funnel, executive scorecard and conversion KPIs from the lead app." },
      { property: "og:title", content: "Lead Dashboard — Smart Work Plus" },
      {
        property: "og:description",
        content: "Enquiry funnel, executive scorecard and conversion KPIs from the lead app.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  validateSearch: zodValidator(searchSchema),
  component: LeadsDashboard,
});

const cycleOf = (r: EnquiryRow) => r.sales_cycle ?? "enquiry";

/** Quotation is not tracked on this dashboard. */
const VISIBLE_STAGES = STAGE_KEYS.filter((k) => k !== "quotation");

function LeadsDashboard() {
  const cl = useChartLayout();
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const { currentWorkspace, scope: userScope } = useWorkspace();
  const eff = scopedFilter(userScope, search.dealer, search.branch);
  const wsId = currentWorkspace?.id;

  const preset = (search.preset ?? "this_month") as RangePreset;
  const isAll = preset === "all";
  const range = resolveRange(preset, search.from, search.to);
  const from = format(range.from, "yyyy-MM-dd");
  const to = format(range.to, "yyyy-MM-dd");

  const { dealers, branches } = useLeadLocations(wsId, eff.dealerId);
  const enquiriesQ = useLeadEnquiries(wsId);
  const businessDate = useBusinessDate(currentWorkspace?.timezone);
  const emps = useLeadEmployees(wsId).data ?? EMPTY_LEAD_EMPLOYEES;
  // Dealer / branch follows the executive's own branch, same rule as retails.
  const all = useMemo(
    () =>
      (enquiriesQ.data ?? []).map((r) => {
        const { dealerId, branchId } = leadDealerBranchOf(r, emps);
        return { ...r, dealerId, branchId };
      }),
    [enquiriesQ.data, emps],
  );

  const setSearch = (patch: Record<string, unknown>) =>
    navigate({ search: (p: Record<string, unknown>) => ({ ...p, ...patch }) });

  const execOptions = useMemo(
    () => execOptionsFor(all, eff.dealerId, eff.branchId),
    [all, eff.dealerId, eff.branchId],
  );
  const teamOptions = useMemo(() => {
    const s = new Set<string>();
    for (const r of all) if (r.sales_team) s.add(r.sales_team);
    return [...s].sort().map((n) => ({ value: n, label: n }));
  }, [all]);

  const rangeRows = useMemo(
    () =>
      all.filter((r) => {
        const d = r.enquiry_date?.slice(0, 10);
        if (!isAll) {
          if (!d) return false;
          if (d < from || d > to) return false;
        }
        if (eff.dealerId && r.dealerId !== eff.dealerId) return false;
        if (eff.branchId && r.branchId !== eff.branchId) return false;
        if (search.exec && r.dse_name !== search.exec) return false;
        if (search.team && r.sales_team !== search.team) return false;
        return true;
      }),
    [all, isAll, from, to, eff.dealerId, eff.branchId, search.exec, search.team],
  );

  /** Mutually exclusive current-stage counts before the stage chip filter. */
  const chipCounts = useMemo(() => {
    const c: Record<string, number> = { enquiry: 0, quotation: 0, booking: 0, invoiced: 0, lost: 0 };
    for (const r of rangeRows) c[stageOf(r)]++;
    return c;
  }, [rangeRows]);

  const activeStage = STAGE_KEYS.includes(search.stage as StageKey) ? (search.stage as StageKey) : undefined;

  const inRange = useMemo(
    () => (activeStage ? rangeRows.filter((r) => stageOf(r) === activeStage) : rangeRows),
    [rangeRows, activeStage],
  );

  const cur = useMemo(() => {
    let quotation = 0, booking = 0, invoiced = 0, lost = 0;
    for (const r of inRange) {
      const c = cycleOf(r);
      if (c === "lost") { lost++; continue; }
      const rank = CYCLE_RANK[c] ?? 0;
      if (rank >= 1) quotation++;
      if (rank >= 2) booking++;
      if (rank >= 3) invoiced++;
    }
    return { total: inRange.length, quotation, booking, invoiced, lost };
  }, [inRange]);

  /** Mutually exclusive current-stage counts — these sum to the total. */
  const stageCounts = useMemo(() => {
    const c: Record<string, number> = { enquiry: 0, quotation: 0, booking: 0, invoiced: 0, lost: 0 };
    for (const r of inRange) c[stageOf(r)]++;
    return c;
  }, [inRange]);


  const conv = cur.total ? (cur.invoiced / cur.total) * 100 : 0;
  const bookingRate = cur.total ? (cur.booking / cur.total) * 100 : 0;
  const lossRate = cur.total ? (cur.lost / cur.total) * 100 : 0;

  const funnel = [
    { label: "Enquiry", value: cur.total },
    { label: "Booking", value: cur.booking },
    { label: "Invoiced", value: cur.invoiced },
  ];
  const maxFunnel = Math.max(1, ...funnel.map((f) => f.value));

  const trend = useMemo(() => {
    const map = new Map<string, { enquiries: number; bookings: number }>();
    for (const r of inRange) {
      const key = (r.enquiry_date ?? "").slice(0, 10);
      if (!key) continue;
      const e = map.get(key) ?? { enquiries: 0, bookings: 0 };
      e.enquiries++;
      if ((CYCLE_RANK[cycleOf(r)] ?? 0) >= 2) e.bookings++;
      map.set(key, e);
    }
    return [...map.entries()]
      .sort((a, b) => (a[0] < b[0] ? -1 : 1))
      .slice(-45)
      .map(([day, v]) => ({ date: format(new Date(day), "d MMM"), ...v }));
  }, [inRange]);


  const teamChart = useMemo(() => {
    const map = new Map<string, { name: string; leads: number; bookings: number }>();
    for (const r of inRange) {
      const name = r.sales_team?.trim() || "Unassigned";
      const e = map.get(name) ?? { name, leads: 0, bookings: 0 };
      e.leads++;
      if ((CYCLE_RANK[cycleOf(r)] ?? 0) >= 2) e.bookings++;
      map.set(name, e);
    }
    return [...map.values()].sort((a, b) => b.leads - a.leads).slice(0, 8);
  }, [inRange]);

  const topBy = (rows: EnquiryRow[], get: (r: EnquiryRow) => string | null, limit = 8) => {
    const map = new Map<string, number>();
    for (const r of rows) {
      const k = (get(r) ?? "").trim() || "Unspecified";
      map.set(k, (map.get(k) ?? 0) + 1);
    }
    return [...map.entries()]
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, limit);
  };

  const sourceMix = useMemo(() => topBy(inRange, (r) => r.enquiry_source), [inRange]);
  const modelMix = useMemo(() => topBy(inRange, (r) => r.model_name), [inRange]);
  const financierMix = useMemo(() => topBy(inRange, (r) => r.financier), [inRange]);
  const classificationMix = useMemo(() => topBy(inRange, (r) => r.classification), [inRange]);
  const purchaseTypeMix = useMemo(() => topBy(inRange, (r) => r.purchase_type), [inRange]);
  const lostReasons = useMemo(
    () => topBy(inRange.filter((r) => cycleOf(r) === "lost"), (r) => r.reason_for_closure),
    [inRange],
  );

  const followUpStats = useMemo(() => {
    const todayDate = parseISO(businessDate);
    const open = inRange.filter((r) => cycleOf(r) === "enquiry");
    let totalCount = 0, overdue = 0, untouched7 = 0, zeroOne = 0;
    for (const r of open) {
      const count = Math.max(0, r.follow_up_count ?? 0);
      totalCount += count;
      if (count <= 1) zeroOne++;
      const nextYmd = r.next_follow_up_date?.slice(0, 10);
      if (nextYmd && nextYmd < businessDate) overdue++;
      if (!r.last_follow_up_date || differenceInDays(todayDate, parseISO(r.last_follow_up_date)) >= 7) untouched7++;
    }
    return { open: open.length, avg: open.length ? totalCount / open.length : 0, overdue, untouched7, zeroOne };
  }, [inRange, businessDate]);

  return (
    <div>
      <PageHeader title="Lead Dashboard" subtitle="Imported enquiries — funnel, conversion & executive performance" />

      <div className="px-4 pt-4 sm:px-6 space-y-2">
        <LeadFreshnessBar
          meta={enquiriesQ.meta}
          isRefreshing={enquiriesQ.isRefreshing}
          onRefresh={enquiriesQ.refreshNow}
        />
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          <LeadFilterSelect
            placeholder="All dealers"
            value={eff.dealerId}
            options={dealers.map((d) => ({ value: d.id, label: locationLabel(d) }))}
            onChange={(v) => setSearch({ dealer: v, branch: undefined })}
          />
          <LeadFilterSelect
            placeholder="All branches"
            value={eff.branchId}
            options={branches.map((b) => ({ value: b.id, label: locationLabel(b) }))}
            onChange={(v) => setSearch({ branch: v })}
          />
          <LeadFilterSelect
            placeholder="All executives"
            value={search.exec}
            options={execOptions}
            onChange={(v) => setSearch({ exec: v })}
          />
          <LeadFilterSelect
            placeholder="All teams"
            value={search.team}
            options={teamOptions}
            onChange={(v) => setSearch({ team: v })}
          />
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <DateRangeToolbar
            presets={LEAD_PRESETS}
            value={{ preset, from: search.from, to: search.to }}
            onChange={(v) => setSearch({ preset: v.preset, from: v.from, to: v.to })}
          />
          <span className="text-xs text-muted-foreground">
            Showing {inRange.length} of {all.length} imported enquiries
          </span>
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSearch({ stage: undefined })}
            className={cn(
              "rounded-full border px-3 py-1 text-xs transition-colors",
              !activeStage
                ? "border-primary bg-primary text-primary-foreground"
                : "border-glass-border/60 text-muted-foreground hover:text-foreground",
            )}
          >
            All <span className="font-semibold">{rangeRows.length}</span>
          </button>
          {VISIBLE_STAGES.map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setSearch({ stage: activeStage === k ? undefined : k })}
              className={cn(
                "rounded-full border px-3 py-1 text-xs transition-colors",
                activeStage === k
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-glass-border/60 text-muted-foreground hover:text-foreground",
              )}
            >
              {STAGE_LABELS[k]} <span className="font-semibold">{chipCounts[k]}</span>
            </button>
          ))}
        </div>
      </div>


      <div className="p-4 sm:p-6 space-y-4">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <KpiCard label="Total enquiries" value={String(cur.total)} icon={Target} tone="indigo" />
          <KpiCard label="At enquiry" value={String(stageCounts.enquiry)} icon={Target} tone="sky" />
          <KpiCard label="Booked" value={String(stageCounts.booking)} icon={CalendarCheck} tone="emerald" />
          <KpiCard label="Invoiced" value={String(stageCounts.invoiced)} icon={ReceiptText} tone="violet" />
          <KpiCard label="Lost" value={String(stageCounts.lost)} icon={XCircle} tone="rose" positiveIsGood={false} />
          <KpiCard label="Booking rate" value={fmtPct(bookingRate, 1)} icon={CalendarCheck} tone="emerald" />
          <KpiCard label="Invoice conversion" value={fmtPct(conv, 1)} icon={ReceiptText} tone="violet" />
          <KpiCard label="Loss rate" value={fmtPct(lossRate, 1)} icon={XCircle} tone="rose" positiveIsGood={false} />
        </div>

        <div className="text-xs text-muted-foreground">
          Ever reached: booking <span className="font-semibold text-foreground">{cur.booking}</span> · invoiced{" "}
          <span className="font-semibold text-foreground">{cur.invoiced}</span> — the cards above show where each
          enquiry stands today.
        </div>





        <div className="glass rounded-2xl p-4">
          <div className="mb-3 flex items-baseline justify-between">
            <div className="text-sm font-medium">Stage breakup</div>
            <div className="text-xs text-muted-foreground">
              {cur.total} enquiries · Enquiry → Invoice {fmtPct(conv, 1)}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {VISIBLE_STAGES.map((k, i) => (
              <div key={k} className="rounded-xl border border-glass-border/60 p-3">
                <div className="text-xs text-muted-foreground">{STAGE_LABELS[k]}</div>
                <div className="text-2xl font-bold">{stageCounts[k]}</div>
                <div className="mt-1 h-1.5 rounded-full bg-muted overflow-hidden">
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${cur.total ? Math.max(2, (stageCounts[k] / cur.total) * 100) : 0}%`,
                      background: chartColor(i),
                    }}
                  />
                </div>
                <div className="mt-1 text-xs text-muted-foreground">
                  {fmtPct(cur.total ? (stageCounts[k] / cur.total) * 100 : 0, 1)} of total
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <ChartCard title="Cumulative funnel" subtitle="How many enquiries ever reached each step">
            <div className="space-y-2 p-1">
              {funnel.map((f, i) => (
                <div key={f.label} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-muted-foreground">{f.label}</span>
                    <span className="font-medium">
                      {f.value}
                      {i > 0 && cur.total > 0 ? ` · ${fmtPct((f.value / cur.total) * 100, 0)}` : ""}
                    </span>
                  </div>
                  <div className="h-6 rounded-md bg-muted overflow-hidden">
                    <div
                      className="h-full rounded-md"
                      style={{
                        width: `${Math.max(2, (f.value / maxFunnel) * 100)}%`,
                        background: chartColor(i),
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </ChartCard>

          <ChartCard title="Daily enquiries" subtitle="Enquiries vs bookings per day">
            <ResponsiveContainer width="100%" height={cl.height}>
              <LineChart data={trend}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                <XAxis dataKey="date" tick={cl.tick} />
                <YAxis allowDecimals={false} tick={cl.tick} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Line type="monotone" dataKey="enquiries" stroke={chartColor(0)} strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="bookings" stroke={chartColor(1)} strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </ChartCard>

          <ChartCard title="Sales team comparison" subtitle="Enquiries & bookings by team">
            <ResponsiveContainer width="100%" height={cl.height}>
              <BarChart data={teamChart}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                <XAxis dataKey="name" tick={cl.tick} {...cl.xAxisCategory} tickFormatter={cl.truncate(8)} />
                <YAxis allowDecimals={false} tick={cl.tick} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Bar dataKey="leads" fill={chartColor(0)} radius={[4, 4, 0, 0]}>
                  <LabelList dataKey="leads" position="top" style={CHART_LABEL_STYLE} />
                </Bar>
                <Bar dataKey="bookings" fill={chartColor(1)} radius={[4, 4, 0, 0]}>
                  <LabelList dataKey="bookings" position="top" style={CHART_LABEL_STYLE} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>

          <ChartCard title="Enquiry sources" subtitle="Where enquiries come from">
            <ResponsiveContainer width="100%" height={cl.height}>
              <BarChart data={sourceMix} layout="vertical" margin={cl.verticalMargin}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                <XAxis type="number" allowDecimals={false} tick={cl.tick} />
                <YAxis type="category" dataKey="name" width={cl.catWidth} tick={cl.tick} tickFormatter={cl.truncate()} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Bar dataKey="value" radius={[0, 4, 4, 0]}>
                  {sourceMix.map((_, i) => <Cell key={i} fill={chartColor(i)} />)}
                  <LabelList dataKey="value" position="right" style={CHART_LABEL_STYLE} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>

          <ChartCard title="Follow-up discipline" subtitle={`${followUpStats.open} open enquiries`}>
            <div className="grid grid-cols-2 gap-3 p-1">
              <div className="glass rounded-xl p-3">
                <div className="text-xs text-muted-foreground">0–1 follow-ups</div>
                <div className="text-xl font-bold">{followUpStats.zeroOne}</div>
              </div>
              <div className="glass rounded-xl p-3">
                <div className="text-xs text-muted-foreground">Overdue next follow-up</div>
                <div className="text-xl font-bold">{followUpStats.overdue}</div>
              </div>
              <div className="glass rounded-xl p-3">
                <div className="text-xs text-muted-foreground">Untouched 7+ days</div>
                <div className="text-xl font-bold">{followUpStats.untouched7}</div>
              </div>
              <div className="glass rounded-xl p-3">
                <div className="text-xs text-muted-foreground">Avg follow-ups</div>
                <div className="text-xl font-bold">{followUpStats.avg.toFixed(1)}</div>
              </div>
            </div>
          </ChartCard>

          <ChartCard title="Model interest" subtitle="Most enquired models">
            <ResponsiveContainer width="100%" height={cl.height}>
              <BarChart data={modelMix} layout="vertical" margin={cl.verticalMargin}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                <XAxis type="number" allowDecimals={false} tick={cl.tick} />
                <YAxis type="category" dataKey="name" width={cl.catWidth} tick={cl.tick} tickFormatter={cl.truncate()} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Bar dataKey="value" radius={[0, 4, 4, 0]}>
                  {modelMix.map((_, i) => <Cell key={i} fill={chartColor(i + 2)} />)}
                  <LabelList dataKey="value" position="right" style={CHART_LABEL_STYLE} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>

          <ChartCard title="Demand mix" subtitle="Classification split">
            <ResponsiveContainer width="100%" height={cl.height}>
              <BarChart data={classificationMix} layout="vertical" margin={cl.verticalMargin}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                <XAxis type="number" allowDecimals={false} tick={cl.tick} />
                <YAxis type="category" dataKey="name" width={cl.catWidth} tick={cl.tick} tickFormatter={cl.truncate()} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Bar dataKey="value" radius={[0, 4, 4, 0]}>
                  {classificationMix.map((_, i) => <Cell key={i} fill={chartColor(i + 2)} />)}
                  <LabelList dataKey="value" position="right" style={CHART_LABEL_STYLE} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>

          <ChartCard title="Purchase type mix" subtitle="Cash vs finance vs others">
            <ResponsiveContainer width="100%" height={cl.height}>
              <BarChart data={purchaseTypeMix} layout="vertical" margin={cl.verticalMargin}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                <XAxis type="number" allowDecimals={false} tick={cl.tick} />
                <YAxis type="category" dataKey="name" width={cl.catWidth} tick={cl.tick} tickFormatter={cl.truncate()} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Bar dataKey="value" radius={[0, 4, 4, 0]}>
                  {purchaseTypeMix.map((_, i) => <Cell key={i} fill={chartColor(i + 5)} />)}
                  <LabelList dataKey="value" position="right" style={CHART_LABEL_STYLE} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>

          <ChartCard title="Financier mix" subtitle="Finance companies on enquiries">
            <ResponsiveContainer width="100%" height={cl.height}>
              <BarChart data={financierMix} layout="vertical" margin={cl.verticalMargin}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                <XAxis type="number" allowDecimals={false} tick={cl.tick} />
                <YAxis type="category" dataKey="name" width={cl.catWidth} tick={cl.tick} tickFormatter={cl.truncate()} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Bar dataKey="value" radius={[0, 4, 4, 0]}>
                  {financierMix.map((_, i) => <Cell key={i} fill={chartColor(i + 3)} />)}
                  <LabelList dataKey="value" position="right" style={CHART_LABEL_STYLE} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>

          <ChartCard title="Lost reasons" subtitle="Top closure reasons">
            <ResponsiveContainer width="100%" height={cl.height}>
              <BarChart data={lostReasons} layout="vertical" margin={cl.verticalMargin}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                <XAxis type="number" allowDecimals={false} tick={cl.tick} />
                <YAxis type="category" dataKey="name" width={cl.catWidth} tick={cl.tick} tickFormatter={cl.truncate()} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Bar dataKey="value" radius={[0, 4, 4, 0]}>
                  {lostReasons.map((_, i) => <Cell key={i} fill={chartColor(i + 4)} />)}
                  <LabelList dataKey="value" position="right" style={CHART_LABEL_STYLE} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>
        </div>

        <RetailReconciliation
          wsId={wsId}
          enquiries={rangeRows}
          dealerId={eff.dealerId}
          branchId={eff.branchId}
          from={from}
          to={to}
          isAll={isAll}
        />

      </div>
    </div>
  );
}
