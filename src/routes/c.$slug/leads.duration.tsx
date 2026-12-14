import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { zodValidator, fallback } from "@/lib/zod-search";
import { z } from "zod";
import { format } from "date-fns";
import { CalendarClock, Clock, Download, Gauge, Link2, Timer, TrendingUp } from "lucide-react";
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Cell, LabelList,
} from "recharts";
import { useWorkspace } from "@/hooks/use-workspace";
import { scopedFilter } from "@/lib/scope";
import { PageHeader } from "@/components/app/PageHeader";
import { KpiCard } from "@/components/dashboard/KpiCard";
import { ChartCard } from "@/components/dashboard/ChartCard";
import { DateRangeToolbar } from "@/components/dashboard/DateRangeToolbar";
import { useChartLayout } from "@/lib/chart-responsive";
import { shortLocationLabel, locationLabel } from "@/components/app/DealerBranchFields";
import { useLeadLocations, LeadFilterSelect } from "@/components/sales/lead-filters";
import { useLeadEnquiries } from "@/lib/lead-enquiries.query";
import { LeadFreshnessBar } from "@/components/leads/LeadFreshnessBar";
import { LEAD_PRESETS } from "@/lib/lead-report";
import {
  CHART_LABEL_STYLE, TOOLTIP_STYLE, chartColor, fmtPct, resolveRange, type RangePreset,
} from "@/lib/dashboard";
import {
  buildDurationRows, durationBuckets, durationCsv, durationStats, useDurationInvoices,
} from "@/lib/enquiry-to-invoice";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/format";

const searchSchema = z.object({
  dealer: fallback(z.string().optional(), undefined),
  branch: fallback(z.string().optional(), undefined),
  exec: fallback(z.string().optional(), undefined),
  preset: fallback(z.string().optional(), undefined),
  from: fallback(z.string().optional(), undefined),
  to: fallback(z.string().optional(), undefined),
});

const TITLE = "Enquiry to Invoice — Smart Work Plus";
const DESC = "How many days customers take from their first app enquiry to the actual invoice date.";

export const Route = createFileRoute("/c/$slug/leads/duration")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESC },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESC },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  validateSearch: zodValidator(searchSchema),
  component: EnquiryToInvoicePage,
});

const days = (v: number | null) => (v == null ? "—" : `${v % 1 ? v.toFixed(1) : v} d`);

function EnquiryToInvoicePage() {
  const cl = useChartLayout();
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const { currentWorkspace, scope: userScope } = useWorkspace();
  const wsId = currentWorkspace?.id;
  const eff = scopedFilter(userScope, search.dealer, search.branch);

  const preset = (search.preset ?? "this_month") as RangePreset;
  const isAll = preset === "all";
  const range = resolveRange(preset, search.from, search.to);
  const from = format(range.from, "yyyy-MM-dd");
  const to = format(range.to, "yyyy-MM-dd");

  const { byId, dealers, branches } = useLeadLocations(wsId, eff.dealerId);
  const invoicesQ = useDurationInvoices(wsId);
  const enquiriesQ = useLeadEnquiries(wsId, { includePii: true });

  const [q, setQ] = useState("");
  const [showUnmatched, setShowUnmatched] = useState(false);

  const setSearch = (patch: Record<string, unknown>) =>
    navigate({ search: (p: Record<string, unknown>) => ({ ...p, ...patch }) });

  const allRows = useMemo(
    () => buildDurationRows(invoicesQ.data ?? [], enquiriesQ.data ?? []),
    [invoicesQ.data, enquiriesQ.data],
  );

  const scoped = useMemo(
    () =>
      allRows.filter((r) => {
        if (!isAll) {
          const d = r.invoiceDate;
          if (!d || d < from || d > to) return false;
        }
        if (eff.dealerId && r.dealerId !== eff.dealerId) return false;
        if (eff.branchId && r.branchId !== eff.branchId) return false;
        if (search.exec && (r.exec ?? "") !== search.exec) return false;
        return true;
      }),
    [allRows, isAll, from, to, eff.dealerId, eff.branchId, search.exec],
  );

  const execOptions = useMemo(() => {
    const set = new Set<string>();
    for (const r of allRows) {
      if (eff.dealerId && r.dealerId !== eff.dealerId) continue;
      if (eff.branchId && r.branchId !== eff.branchId) continue;
      if (r.exec) set.add(r.exec);
    }
    return [...set].sort().map((v) => ({ value: v, label: v }));
  }, [allRows, eff.dealerId, eff.branchId]);

  const stats = useMemo(() => durationStats(scoped), [scoped]);
  const buckets = useMemo(() => durationBuckets(scoped), [scoped]);

  const branchName = (id: string | null) => (id ? shortLocationLabel(id, byId, "") : "");

  const table = useMemo(() => {
    const term = q.trim().toLowerCase();
    return scoped
      .filter((r) => (showUnmatched ? r.days == null : r.days != null))
      .filter((r) =>
        !term ||
        r.customerName.toLowerCase().includes(term) ||
        (r.mobile ?? "").includes(term) ||
        (r.number ?? "").toLowerCase().includes(term) ||
        (r.exec ?? "").toLowerCase().includes(term) ||
        (r.model ?? "").toLowerCase().includes(term),
      )
      .sort((a, b) =>
        showUnmatched
          ? (b.invoiceDate ?? "").localeCompare(a.invoiceDate ?? "")
          : (b.days ?? 0) - (a.days ?? 0),
      );
  }, [scoped, q, showUnmatched]);

  const exportCsv = () => {
    const blob = new Blob([durationCsv(table, branchName)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `enquiry-to-invoice-${isAll ? "all" : `${from}_${to}`}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const loading = invoicesQ.isLoading || enquiriesQ.isLoading;

  return (
    <div>
      <PageHeader
        title="Enquiry to Invoice"
        subtitle="Days from the customer's first app enquiry to the actual invoice"
      />

      <div className="px-4 pt-4 sm:px-6 space-y-2">
        <LeadFreshnessBar
          meta={enquiriesQ.meta}
          isRefreshing={enquiriesQ.isRefreshing}
          onRefresh={enquiriesQ.refreshNow}
        />
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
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
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <DateRangeToolbar
            presets={LEAD_PRESETS}
            value={{ preset, from: search.from, to: search.to }}
            onChange={(v) => setSearch({ preset: v.preset, from: v.from, to: v.to })}
          />
          <span className="text-xs text-muted-foreground">
            {loading ? "Loading…" : `${stats.matched} of ${stats.total} invoices matched to an app enquiry`}
          </span>
        </div>
      </div>

      <div className="space-y-4 p-4 sm:p-6">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
          <KpiCard label="Invoices" value={String(stats.total)} icon={TrendingUp} tone="indigo" />
          <KpiCard
            label="Matched to enquiry"
            value={String(stats.matched)}
            icon={Link2}
            tone="emerald"
            footer={{ label: "Coverage", value: fmtPct(stats.coverage, 1), tone: stats.coverage < 50 ? "warn" : "good" }}
          />
          <KpiCard label="Avg days" value={days(stats.avg == null ? null : Number(stats.avg.toFixed(1)))} icon={Clock} tone="amber" />
          <KpiCard label="Median days" value={days(stats.median)} icon={Gauge} tone="sky" />
          <KpiCard label="Fastest / slowest" value={`${stats.min ?? "—"} / ${stats.max ?? "—"}`} icon={Timer} tone="violet" hint="days" />
          <KpiCard
            label="Same-day enquiries"
            value={String(stats.sameDay)}
            icon={CalendarClock}
            tone="rose"
            footer={{
              label: "Of matched",
              value: fmtPct(stats.matched ? (stats.sameDay / stats.matched) * 100 : 0, 1),
              tone: "muted",
            }}
          />
        </div>

        {stats.loggedAfter > 0 && (
          <div className="text-xs text-muted-foreground">
            {stats.loggedAfter} enquiries were keyed into the app after the invoice date — counted as 0 days.
          </div>
        )}

        <ChartCard
          title="Enquiry to invoice duration"
          subtitle="Matched invoices grouped by days taken"
        >
          <ResponsiveContainer width="100%" height={cl.height}>
            <BarChart data={buckets} margin={cl.margin}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
              <XAxis dataKey="name" tick={cl.tick} {...cl.xAxisCategory} tickFormatter={cl.truncate()} />
              <YAxis tick={cl.tick} allowDecimals={false} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Bar dataKey="value" radius={[6, 6, 0, 0]}>
                {buckets.map((_, i) => (
                  <Cell key={i} fill={chartColor(i)} />
                ))}
                <LabelList dataKey="value" position="top" style={CHART_LABEL_STYLE} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <div className="glass rounded-2xl p-3 sm:p-4 shadow-card">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search customer, mobile, invoice, executive…"
              className="h-9 w-full sm:max-w-xs"
            />
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant={showUnmatched ? "outline" : "default"}
                onClick={() => setShowUnmatched(false)}
              >
                Matched ({stats.matched})
              </Button>
              <Button
                size="sm"
                variant={showUnmatched ? "default" : "outline"}
                onClick={() => setShowUnmatched(true)}
              >
                No enquiry ({stats.total - stats.matched})
              </Button>
              <Button size="sm" variant="outline" onClick={exportCsv} disabled={!table.length}>
                <Download className="mr-1 h-4 w-4" /> CSV
              </Button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="px-3 py-2">First enquiry</th>
                  <th className="px-3 py-2">Invoice date</th>
                  <th className="px-3 py-2">Days</th>
                  <th className="px-3 py-2">Invoice</th>
                  <th className="px-3 py-2">Customer</th>
                  <th className="px-3 py-2">Mobile</th>
                  <th className="px-3 py-2">Vehicle</th>
                  <th className="px-3 py-2">Executive</th>
                  <th className="px-3 py-2">Branch</th>
                </tr>
              </thead>
              <tbody>
                {table.map((r) => (
                  <tr key={r.id} className="border-t border-glass-border/60">
                    <td className="whitespace-nowrap px-3 py-2">{r.enquiryDate ? formatDate(r.enquiryDate) : "—"}</td>
                    <td className="whitespace-nowrap px-3 py-2">{r.invoiceDate ? formatDate(r.invoiceDate) : "—"}</td>
                    <td className="px-3 py-2 font-medium">{r.days == null ? "—" : r.days}</td>
                    <td className="whitespace-nowrap px-3 py-2">{r.number ?? "—"}</td>
                    <td className="px-3 py-2">{r.customerName}</td>
                    <td className="whitespace-nowrap px-3 py-2">{r.mobile ?? "—"}</td>
                    <td className="px-3 py-2">
                      {r.model ?? "—"}
                      {r.variant ? <span className="text-xs text-muted-foreground"> · {r.variant}</span> : null}
                    </td>
                    <td className="px-3 py-2">{r.exec ?? "—"}</td>
                    <td className="px-3 py-2">{branchName(r.branchId) || "—"}</td>
                  </tr>
                ))}
                {!table.length && (
                  <tr>
                    <td colSpan={9} className="px-3 py-6 text-center text-xs text-muted-foreground">
                      {loading ? "Loading…" : "Nothing to show for these filters."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
