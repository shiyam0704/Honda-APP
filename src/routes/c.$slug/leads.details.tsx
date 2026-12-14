import { formatDate, formatTime } from "@/lib/format";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMemo } from "react";

import { zodValidator, fallback } from "@/lib/zod-search";
import { z } from "zod";
import { format } from "date-fns";
import { Target } from "lucide-react";
import { DataTable } from "@/components/app/DataTable";
import { useTableSort } from "@/hooks/use-table-sort";
import { EmptyState } from "@/components/app/EmptyState";
import { PageHeader } from "@/components/app/PageHeader";
import { Input } from "@/components/ui/input";
import { useWorkspace } from "@/hooks/use-workspace";
import { scopedFilter } from "@/lib/scope";
import { formatDealerBranch, locationLabel } from "@/components/app/DealerBranchFields";
import { useLeadLocations, LeadFilterSelect } from "@/components/sales/lead-filters";
import { useLeadEmployees, leadDealerBranchOf, execOptionsFor, EMPTY_LEAD_EMPLOYEES } from "@/lib/lead-branch";
import { CYCLE_OPTIONS, cycleLabel } from "@/lib/lead-enquiries";
import { useLeadEnquiries } from "@/lib/lead-enquiries.query";

const searchSchema = z.object({
  dealer: fallback(z.string().optional(), undefined),
  branch: fallback(z.string().optional(), undefined),
  exec: fallback(z.string().optional(), undefined),
  team: fallback(z.string().optional(), undefined),
  cycle: fallback(z.string().optional(), undefined),
  source: fallback(z.string().optional(), undefined),
  q: fallback(z.string().optional(), undefined),
});

export const Route = createFileRoute("/c/$slug/leads/details")({
  head: () => ({
    meta: [
      { title: "Lead Data — Smart Work Plus" },
      { name: "description", content: "Enquiries imported from the external lead app, filtered by executive and branch." },
      { property: "og:title", content: "Lead Data — Smart Work Plus" },
      {
        property: "og:description",
        content: "Enquiries imported from the external lead app, filtered by executive and branch.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  validateSearch: zodValidator(searchSchema),
  component: LeadDataPage,
});


function LeadDataPage() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const { currentWorkspace, scope: userScope } = useWorkspace();
  const eff = scopedFilter(userScope, search.dealer, search.branch);
  const wsId = currentWorkspace?.id;

  const { byId, dealers, branches } = useLeadLocations(wsId, eff.dealerId);
  const enquiriesQ = useLeadEnquiries(wsId, { includePii: true });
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

  const execOptions = useMemo(
    () => execOptionsFor(all, eff.dealerId, eff.branchId),
    [all, eff.dealerId, eff.branchId],
  );
  const teamOptions = useMemo(() => {
    const s = new Set<string>();
    for (const r of all) if (r.sales_team) s.add(r.sales_team);
    return [...s].sort().map((n) => ({ value: n, label: n }));
  }, [all]);
  const sourceOptions = useMemo(() => {
    const s = new Set<string>();
    for (const r of all) if (r.enquiry_source) s.add(r.enquiry_source);
    return [...s].sort().map((n) => ({ value: n, label: n }));
  }, [all]);

  const rows = useMemo(() => {
    const q = (search.q ?? "").trim().toLowerCase();
    return all.filter((r) => {
      if (eff.dealerId && r.dealerId !== eff.dealerId) return false;
      if (eff.branchId && r.branchId !== eff.branchId) return false;
      if (search.exec && r.dse_name !== search.exec) return false;
      if (search.team && r.sales_team !== search.team) return false;
      if (search.source && r.enquiry_source !== search.source) return false;
      if (search.cycle && (r.sales_cycle ?? "enquiry") !== search.cycle) return false;
      if (q) {
        const hay = `${r.customer_name ?? ""} ${r.mobile ?? ""} ${r.enquiry_no}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [all, eff.dealerId, eff.branchId, search.exec, search.team, search.source, search.cycle, search.q]);

  const setSearch = (patch: Record<string, unknown>) =>
    navigate({ search: (p: Record<string, unknown>) => ({ ...p, ...patch }) });

  const sorter = useTableSort<(typeof rows)[number]>({
    customer: (r) => r.customer_name,
    vehicle: (r) => [r.model_name, r.model_variant, r.colour_name].filter(Boolean).join(" "),
    executive: (r) => r.dse_name,
    team: (r) => r.sales_team,
    branch: (r) => (r.dealerId || r.branchId ? formatDealerBranch(r.dealerId, r.branchId, byId) : r.division_name ?? ""),
    stage: (r) => cycleLabel(r.sales_cycle),
    source: (r) => r.enquiry_source,
    date: (r) => r.enquiry_date,
  });

  return (
    <div>
      <PageHeader title="Lead Data" subtitle="Enquiries imported from the lead app — read only" />

      <div className="px-4 pt-4 sm:px-6">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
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
          <LeadFilterSelect
            placeholder="All stages"
            value={search.cycle}
            options={CYCLE_OPTIONS}
            onChange={(v) => setSearch({ cycle: v })}
          />
          <LeadFilterSelect
            placeholder="All sources"
            value={search.source}
            options={sourceOptions}
            onChange={(v) => setSearch({ source: v })}
          />
          <Input
            className="h-9 w-full min-w-0"
            placeholder="Search name / mobile / enquiry"
            value={search.q ?? ""}
            onChange={(e) => setSearch({ q: e.target.value || undefined })}
          />
        </div>
      </div>

      <div className="p-4 sm:p-6 space-y-3">
        <div className="text-xs text-muted-foreground">{rows.length} enquiries</div>
        {enquiriesQ.isLoading ? (
          <div className="text-sm text-muted-foreground">Loading…</div>
        ) : rows.length === 0 ? (
          <EmptyState
            icon={Target}
            title="No enquiries"
            description="Upload the daily Excel from the lead app to see enquiries here."
          />
        ) : (
          <div className="w-full overflow-x-auto">
            <DataTable
              columns={[
                { label: "Customer", sortKey: "customer" },
                { label: "Vehicle", sortKey: "vehicle" },
                { label: "Executive", sortKey: "executive" },
                { label: "Sales Team", sortKey: "team" },
                { label: "Dealer / Branch", sortKey: "branch" },
                { label: "Stage", sortKey: "stage" },
                { label: "Source", sortKey: "source" },
                { label: "Enquiry date", sortKey: "date" },
              ]}
              sort={sorter.sort}
              onSortChange={sorter.toggleSort}
            >
              {sorter.sortRows(rows).slice(0, 1000).map((r) => (
                <tr key={r.id} className="border-b border-glass-border/60 last:border-0">
                  <td className="px-4 py-2">
                    <div className="font-medium">{r.customer_name ?? "—"}</div>
                    <div className="text-xs text-muted-foreground">
                      {r.mobile ?? "—"} · {r.enquiry_no}
                      {r.captured_lead_id ? " · also captured in app" : ""}
                    </div>
                  </td>
                  <td className="px-4 py-2 text-xs">
                    {[r.model_name, r.model_variant, r.colour_name].filter(Boolean).join(" · ") || "—"}
                  </td>
                  <td className="px-4 py-2 text-xs">{r.dse_name ?? "—"}</td>
                  <td className="px-4 py-2 text-xs">{r.sales_team ?? "—"}</td>
                  <td className="px-4 py-2 text-xs">
                    {r.dealerId || r.branchId
                      ? formatDealerBranch(r.dealerId, r.branchId, byId)
                      : r.division_name ?? "—"}
                  </td>
                  <td className="px-4 py-2 text-xs uppercase font-medium text-primary">
                    {cycleLabel(r.sales_cycle)}
                  </td>
                  <td className="px-4 py-2 text-xs">{r.enquiry_source ?? "—"}</td>
                  <td className="px-4 py-2 text-xs whitespace-nowrap">
                    {r.enquiry_date ? formatDate(r.enquiry_date, "dd MMM yyyy") : "—"}
                  </td>
                </tr>
              ))}
            </DataTable>
            {rows.length > 1000 && (
              <div className="pt-2 text-xs text-muted-foreground">
                Showing the first 1,000 of {rows.length} — narrow the filters to see more.
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
