import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { locationLabel } from "@/components/app/DealerBranchFields";
import { useMemo } from "react";
import { zodValidator, fallback } from "@/lib/zod-search";
import { z } from "zod";
import { format, differenceInDays, parseISO } from "date-fns";
import { Users, Target, Phone, Clock, TrendingUp, AlertCircle } from "lucide-react";
import { useWorkspace } from "@/hooks/use-workspace";
import { scopedFilter } from "@/lib/scope";
import { PageHeader } from "@/components/app/PageHeader";
import { KpiCard } from "@/components/dashboard/KpiCard";
import { useLeadLocations, LeadFilterSelect } from "@/components/sales/lead-filters";
import { useLeadEmployees, leadDealerBranchOf, execOptionsFor, EMPTY_LEAD_EMPLOYEES } from "@/lib/lead-branch";
import { ExecScorecard } from "@/components/sales/ExecScorecard";
import { TopPerformers } from "@/components/sales/TopPerformers";
import { FollowUpBreakdown } from "@/components/sales/FollowUpBreakdown";
import { DateRangeToolbar } from "@/components/dashboard/DateRangeToolbar";
import { fmtPct, chartColor, resolveRange, type RangePreset } from "@/lib/dashboard";
import { LEAD_PRESETS, stageOf, STAGE_KEYS, STAGE_LABELS, type StageKey } from "@/lib/lead-report";

const VISIBLE_STAGES: StageKey[] = STAGE_KEYS.filter((k) => k !== "quotation");
import { CYCLE_RANK } from "@/lib/lead-enquiries";
import { useLeadEnquiries } from "@/lib/lead-enquiries.query";
import { LeadFreshnessBar } from "@/components/leads/LeadFreshnessBar";
import type { EnquiryRow } from "@/lib/lead-enquiries.types";


const searchSchema = z.object({
  dealer: fallback(z.string().optional(), undefined),
  branch: fallback(z.string().optional(), undefined),
  exec: fallback(z.string().optional(), undefined),
  preset: fallback(z.string().optional(), undefined),
  from: fallback(z.string().optional(), undefined),
  to: fallback(z.string().optional(), undefined),
});

export const Route = createFileRoute("/c/$slug/leads/executive")({
  head: () => ({
    meta: [
      { title: "Executive Performance — Smart Work Plus" },
      { name: "description", content: "Lead app executive performance, funnel, follow-up discipline and conversion speed." },
      { property: "og:title", content: "Executive Performance — Smart Work Plus" },
      {
        property: "og:description",
        content: "Lead app executive performance, funnel, follow-up discipline and conversion speed.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  validateSearch: zodValidator(searchSchema),
  component: ExecutivePerformancePage,
});

const cycleOf = (r: EnquiryRow) => r.sales_cycle ?? "enquiry";

function ExecutivePerformancePage() {
  const search = Route.useSearch();
  const { slug } = Route.useParams();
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

  const inRange = useMemo(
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
        return true;
      }),
    [all, isAll, from, to, eff.dealerId, eff.branchId, search.exec],
  );

  const totals = useMemo(() => {
    let booking = 0, invoiced = 0, lost = 0;
    for (const r of inRange) {
      const c = cycleOf(r);
      if (c === "lost") { lost++; continue; }
      const rank = CYCLE_RANK[c] ?? 0;
      if (rank >= 2) booking++;
      if (rank >= 3) invoiced++;
    }
    return { total: inRange.length, booking, invoiced, lost };
  }, [inRange]);

  const stageCounts = useMemo(() => {
    const c: Record<StageKey, number> = { enquiry: 0, quotation: 0, booking: 0, invoiced: 0, lost: 0 };
    for (const r of inRange) {
      const k = stageOf(r);
      // Quotation-stage enquiries are folded into Enquiry — Quotation is not shown.
      c[k === "quotation" ? "enquiry" : k]++;
    }
    return c;
  }, [inRange]);

  const openEnquiries = useMemo(() => inRange.filter((r) => cycleOf(r) === "enquiry"), [inRange]);

  const followUpStats = useMemo(() => {
    let totalCount = 0, covered = 0;
    for (const r of inRange) {
      const count = Math.max(0, r.follow_up_count ?? 0);
      totalCount += count;
      if (count > 0) covered++;
    }
    return {
      avg: inRange.length ? totalCount / inRange.length : 0,
      coverage: inRange.length ? (covered / inRange.length) * 100 : null,
    };
  }, [inRange]);

  const speedStats = useMemo(() => {
    let enquiryToBooking = 0, bookingToInvoice = 0, bookingCount = 0, invoiceCount = 0;
    for (const r of inRange) {
      const c = cycleOf(r);
      if ((c === "booking" || c === "invoiced") && r.enquiry_date && r.booking_date) {
        const days = differenceInDays(parseISO(r.booking_date), parseISO(r.enquiry_date));
        if (days >= 0) {
          enquiryToBooking += days;
          bookingCount++;
        }
      }
      if (c === "invoiced" && r.booking_date && r.invoiced_date) {
        const days = differenceInDays(parseISO(r.invoiced_date), parseISO(r.booking_date));
        if (days >= 0) {
          bookingToInvoice += days;
          invoiceCount++;
        }
      }
    }
    return {
      enquiryToBooking: bookingCount ? enquiryToBooking / bookingCount : null,
      bookingToInvoice: invoiceCount ? bookingToInvoice / invoiceCount : null,
    };
  }, [inRange]);

  return (
    <div>
      <PageHeader title="Executive Performance" subtitle="Lead app funnel, follow-up discipline and conversion speed" />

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
      </div>

      <div className="p-4 sm:p-6 space-y-4">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <KpiCard label="Enquiries" value={String(totals.total)} icon={Users} tone="indigo" />
          <KpiCard label="Invoiced" value={String(totals.invoiced)} icon={TrendingUp} tone="emerald" />
          <KpiCard label="Conversion" value={fmtPct(totals.total ? (totals.invoiced / totals.total) * 100 : 0, 1)} icon={Target} tone="amber" />
          <KpiCard label="Open enquiries" value={String(openEnquiries.length)} icon={AlertCircle} tone="sky" />
          <KpiCard label="Avg follow-ups" value={followUpStats.avg.toFixed(1)} icon={Phone} tone="violet" />
          <KpiCard
            label="Enquiry → Booking"
            value={speedStats.enquiryToBooking != null ? `${speedStats.enquiryToBooking.toFixed(0)}d` : "—"}
            icon={Clock}
            tone="rose"
          />
          <KpiCard
            label="Follow-up coverage"
            value={followUpStats.coverage != null ? fmtPct(followUpStats.coverage, 1) : "—"}
            icon={Phone}
            tone="sky"
          />
          <KpiCard
            label="Booking → Invoice"
            value={speedStats.bookingToInvoice != null ? `${speedStats.bookingToInvoice.toFixed(0)}d` : "—"}
            icon={Clock}
            tone="emerald"
          />
        </div>

        <div className="glass rounded-2xl p-4">
          <div className="mb-3 text-sm font-medium">Stage breakup</div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {VISIBLE_STAGES.map((k, i) => (
              <div key={k} className="rounded-xl border border-glass-border/60 p-3">
                <div className="text-xs text-muted-foreground">{STAGE_LABELS[k]}</div>
                <div className="text-2xl font-bold">{stageCounts[k]}</div>
                <div className="mt-1 h-1.5 rounded-full bg-muted overflow-hidden">
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${inRange.length ? Math.max(2, (stageCounts[k] / inRange.length) * 100) : 0}%`,
                      background: chartColor(i),
                    }}
                  />
                </div>
                <div className="mt-1 text-xs text-muted-foreground">
                  {fmtPct(inRange.length ? (stageCounts[k] / inRange.length) * 100 : 0, 1)} of total
                </div>
              </div>
            ))}
          </div>
        </div>

        <TopPerformers rows={inRange} />

        <ExecScorecard
          rows={inRange}
          title="Executive leaderboard"
          showQuotation={false}
          linkFor={(name) => (
            <Link
              to="/c/$slug/leads/executive/$exec"
              params={{ slug, exec: name }}
              search={{ dealer: search.dealer, branch: search.branch, preset: search.preset, from: search.from, to: search.to }}
              className="text-primary hover:underline"
            >
              {name}
            </Link>
          )}
        />

        <FollowUpBreakdown rows={inRange} />
      </div>

    </div>
  );
}
