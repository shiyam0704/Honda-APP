import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { zodValidator, fallback } from "@/lib/zod-search";
import { z } from "zod";
import { format } from "date-fns";
import { ArrowLeft, ArrowDown, ArrowUp } from "lucide-react";
import { listVehicleModels, pagedSelect, selectByIds, unwrap } from "@/services/database";
import { useWorkspace } from "@/hooks/use-workspace";
import { scopedFilter } from "@/lib/scope";
import { PageHeader } from "@/components/app/PageHeader";
import { Button } from "@/components/ui/button";
import { DateRangeToolbar } from "@/components/dashboard/DateRangeToolbar";
import { fmtPct, resolveRange, type RangePreset } from "@/lib/dashboard";
import { LEAD_PRESETS, stageOf, STAGE_LABELS, type StageKey } from "@/lib/lead-report";
import { useLeadEnquiries } from "@/lib/lead-enquiries.query";
import { useLeadEmployees, leadDealerBranchOf, leadEmployeeOf, EMPTY_LEAD_EMPLOYEES } from "@/lib/lead-branch";
import { useLeadLocations } from "@/components/sales/lead-filters";
import { locationLabel } from "@/components/app/DealerBranchFields";
import { previousRange, leadMetrics, isCancelled, type LeadMetrics } from "@/lib/exec-compare";
import { FUP_BUCKETS, type FupBucket } from "@/components/sales/FollowUpBreakdown";
import type { EnquiryRow } from "@/lib/lead-enquiries.types";
import { cn } from "@/lib/utils";

const searchSchema = z.object({
  dealer: fallback(z.string().optional(), undefined),
  branch: fallback(z.string().optional(), undefined),
  preset: fallback(z.string().optional(), undefined),
  from: fallback(z.string().optional(), undefined),
  to: fallback(z.string().optional(), undefined),
});

export const Route = createFileRoute("/c/$slug/leads/executive_/$exec")({
  head: ({ params }) => ({
    meta: [
      { title: `${params.exec} — Executive Detail — Smart Work Plus` },
      { name: "description", content: "One executive's lead and retail performance compared with last period and the team." },
      { property: "og:title", content: "Executive Detail — Smart Work Plus" },
      { property: "og:description", content: "One executive's lead and retail performance compared with last period and the team." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  validateSearch: zodValidator(searchSchema),
  component: ExecutiveDetailPage,
});

type RetailRec = {
  kind: "invoice" | "booking" | "allocation" | "insurance" | "registration";
  date: string;
  emp: string | null;
  dealer: string | null;
  branch: string | null;
  model: string | null;
};

const TABLES = [
  { kind: "invoice", table: "sales_invoices", date: "invoice_date", extra: ", vehicle_unit_id" },
  { kind: "booking", table: "sales_bookings", date: "booking_date", extra: "" },
  { kind: "allocation", table: "sales_allocations", date: "allocation_date", extra: "" },
  { kind: "insurance", table: "sales_insurances", date: "insurance_date", extra: "" },
  { kind: "registration", table: "sales_registrations", date: "registration_date", extra: "" },
] as const;

function useRetailRecords(wsId: string | undefined, from: string, to: string) {
  return useQuery({
    queryKey: ["exec-detail-retail", wsId, from, to],
    enabled: !!wsId,
    queryFn: async (): Promise<RetailRec[]> => {
      const out: RetailRec[] = [];
      await Promise.all(
        TABLES.map(async (t) => {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const rows = unwrap(
            await pagedSelect<Record<string, any>>({
              table: t.table,
              columns: `id, status, ${t.date}, booked_by_employee_id, dealer_id, location_id${t.extra}`,
              filters: [
                { op: "eq", column: "workspace_id", value: wsId! },
                { op: "gte", column: t.date, value: from },
                { op: "lte", column: t.date, value: to },
              ],
              orderBy: { column: "id", ascending: true },
              label: t.table,
            }),
          );
          for (const r of rows) {
            if (isCancelled(r.status)) continue;
            out.push({
              kind: t.kind,
              date: String(r[t.date]).slice(0, 10),
              emp: r.booked_by_employee_id ?? null,
              dealer: r.dealer_id ?? null,
              branch: r.location_id ?? null,
              model: r.vehicle_unit_id ?? null,
            });
          }
        }),
      );
      // Resolve invoice units to their model ids.
      const unitIds = [...new Set(out.filter((r) => r.model).map((r) => r.model!))];
      const unitModel = new Map<string, string | null>();
      if (unitIds.length) {
        const res = await selectByIds<{ id: string; vehicle_model_id: string | null }>({
          table: "vehicle_units",
          columns: "id, vehicle_model_id",
          column: "id",
          ids: unitIds,
        });
        for (const u of res.data ?? []) unitModel.set(u.id, u.vehicle_model_id ?? null);
      }
      for (const r of out) if (r.model) r.model = unitModel.get(r.model) ?? null;
      return out;
    },
  });
}

function useModelNames(wsId: string | undefined) {
  return useQuery({
    queryKey: ["exec-detail-models", wsId],
    enabled: !!wsId,
    queryFn: async () => {
      const res = await listVehicleModels<{ id: string; name: string }>(wsId!, { columns: "id, name" });
      return new Map((res.data ?? []).map((m) => [m.id, m.name]));
    },
  });
}

type Fmt = "n" | "pct" | "dec" | "days";
const show = (v: number | null | undefined, f: Fmt) =>
  v == null ? "—" : f === "pct" ? fmtPct(v, 1) : f === "dec" ? v.toFixed(1) : f === "days" ? `${v.toFixed(0)}d` : String(Math.round(v * 10) / 10);

function Delta({ cur, base, lowerBetter, f }: { cur: number | null; base: number | null; lowerBetter?: boolean; f: Fmt }) {
  if (cur == null || base == null) return <span className="text-muted-foreground">—</span>;
  const d = cur - base;
  if (Math.abs(d) < 0.05) return <span className="text-muted-foreground">0</span>;
  const good = lowerBetter ? d < 0 : d > 0;
  const Icon = d > 0 ? ArrowUp : ArrowDown;
  return (
    <span className={cn("inline-flex items-center gap-0.5 font-medium", good ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400")}>
      <Icon className="h-3 w-3" />
      {f === "pct" ? `${Math.abs(d).toFixed(1)} pts` : show(Math.abs(d), f)}
    </span>
  );
}

type Row = { label: string; cur: number | null; prev: number | null; team: number | null; f: Fmt; lowerBetter?: boolean; count?: boolean };

function CompareTable({ title, rows, teamNote }: { title: string; rows: Row[]; teamNote: string }) {
  return (
    <div className="glass rounded-2xl p-4">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <div className="text-sm font-medium">{title}</div>
        <div className="text-xs text-muted-foreground">{teamNote}</div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-glass-border text-left text-xs text-muted-foreground">
              <th className="px-3 py-2 font-medium">Parameter</th>
              <th className="px-3 py-2 font-medium">This period</th>
              <th className="px-3 py-2 font-medium">Last period</th>
              <th className="px-3 py-2 font-medium">Change</th>
              <th className="px-3 py-2 font-medium">Team this period</th>
              <th className="px-3 py-2 font-medium">vs Team</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label} className="border-b border-glass-border/60 last:border-0">
                <td className="px-3 py-2">{r.label}</td>
                <td className="px-3 py-2 font-semibold">{show(r.cur, r.f)}</td>
                <td className="px-3 py-2">{show(r.prev, r.f)}</td>
                <td className="px-3 py-2"><Delta cur={r.cur} base={r.prev} lowerBetter={r.lowerBetter} f={r.f} /></td>
                <td className="px-3 py-2">
                  {show(r.team, r.f)}
                  {r.count && <span className="ml-1 text-xs text-muted-foreground">avg/exec</span>}
                </td>
                <td className="px-3 py-2"><Delta cur={r.cur} base={r.team} lowerBetter={r.lowerBetter} f={r.f} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const bucketOf = (n: number): FupBucket => (n >= 5 ? "5+" : (String(n) as FupBucket));
function fupDist(rows: EnquiryRow[]) {
  const b: Record<FupBucket, number> = { "0": 0, "1": 0, "2": 0, "3": 0, "4": 0, "5+": 0 };
  let total = 0;
  for (const r of rows) {
    const n = Math.max(0, r.follow_up_count ?? 0);
    b[bucketOf(n)]++;
    total += n;
  }
  return { b, n: rows.length, avg: rows.length ? total / rows.length : null };
}

function ExecutiveDetailPage() {
  const { slug, exec } = Route.useParams();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { currentWorkspace, scope: userScope } = useWorkspace();
  const eff = scopedFilter(userScope, search.dealer, search.branch);
  const wsId = currentWorkspace?.id;

  const preset = (search.preset ?? "this_month") as RangePreset;
  const range = resolveRange(preset === "all" ? "this_month" : preset, search.from, search.to);
  const from = format(range.from, "yyyy-MM-dd");
  const to = format(range.to, "yyyy-MM-dd");
  const prev = previousRange(from, to);

  const { dealers, branches } = useLeadLocations(wsId, eff.dealerId);
  const emps = useLeadEmployees(wsId).data ?? EMPTY_LEAD_EMPLOYEES;
  const enquiriesQ = useLeadEnquiries(wsId, { includePii: true });
  const retailQ = useRetailRecords(wsId, prev.from, to);
  const models = useModelNames(wsId).data;
  const [fupOpenOnly, setFupOpenOnly] = useState(false);

  const me = useMemo(() => leadEmployeeOf({ dse_name: exec }, emps), [exec, emps]);

  const scoped = useMemo(
    () =>
      (enquiriesQ.data ?? [])
        .map((r) => ({ ...r, ...leadDealerBranchOf(r, emps) }))
        .filter((r) => (!eff.dealerId || r.dealerId === eff.dealerId) && (!eff.branchId || r.branchId === eff.branchId)),
    [enquiriesQ.data, emps, eff.dealerId, eff.branchId],
  );
  const inWin = (d: string | null | undefined, f: string, t: string) => !!d && d.slice(0, 10) >= f && d.slice(0, 10) <= t;
  const teamCur = useMemo(() => scoped.filter((r) => inWin(r.enquiry_date, from, to)), [scoped, from, to]);
  const teamPrev = useMemo(() => scoped.filter((r) => inWin(r.enquiry_date, prev.from, prev.to)), [scoped, prev.from, prev.to]);
  const mine = (r: EnquiryRow) => (r.dse_name?.trim() ?? "") === exec.trim();
  const myCur = useMemo(() => teamCur.filter(mine), [teamCur, exec]); // eslint-disable-line react-hooks/exhaustive-deps
  const myPrev = useMemo(() => teamPrev.filter(mine), [teamPrev, exec]); // eslint-disable-line react-hooks/exhaustive-deps
  const execCount = useMemo(() => Math.max(1, new Set(teamCur.map((r) => r.dse_name?.trim()).filter(Boolean)).size), [teamCur]);

  const mC = leadMetrics(myCur), mP = leadMetrics(myPrev), mT = leadMetrics(teamCur);
  const avgC = (k: keyof LeadMetrics) => ((mT[k] as number) ?? 0) / execCount;

  const leadRows: Row[] = [
    { label: "Enquiries", cur: mC.enquiries, prev: mP.enquiries, team: avgC("enquiries"), f: "n", count: true },
    { label: "Open", cur: mC.open, prev: mP.open, team: avgC("open"), f: "n", count: true },
    { label: "Booked", cur: mC.booked, prev: mP.booked, team: avgC("booked"), f: "n", count: true },
    { label: "Invoiced", cur: mC.invoiced, prev: mP.invoiced, team: avgC("invoiced"), f: "n", count: true },
    { label: "Lost", cur: mC.lost, prev: mP.lost, team: avgC("lost"), f: "n", count: true, lowerBetter: true },
    { label: "Booking rate", cur: mC.bookingRate, prev: mP.bookingRate, team: mT.bookingRate, f: "pct" },
    { label: "Conversion", cur: mC.conversion, prev: mP.conversion, team: mT.conversion, f: "pct" },
    { label: "Loss rate", cur: mC.lossRate, prev: mP.lossRate, team: mT.lossRate, f: "pct", lowerBetter: true },
    { label: "Avg follow-ups", cur: mC.avgFup, prev: mP.avgFup, team: mT.avgFup, f: "dec" },
    { label: "Follow-up coverage", cur: mC.coverage, prev: mP.coverage, team: mT.coverage, f: "pct" },
    { label: "Overdue follow-ups", cur: mC.overdue, prev: mP.overdue, team: avgC("overdue"), f: "n", count: true, lowerBetter: true },
    { label: "Enquiry → Booking", cur: mC.enqToBooking, prev: mP.enqToBooking, team: mT.enqToBooking, f: "days", lowerBetter: true },
    { label: "Booking → Invoice", cur: mC.bookingToInvoice, prev: mP.bookingToInvoice, team: mT.bookingToInvoice, f: "days", lowerBetter: true },
  ];

  // Retail (app sales on document date)
  const retail = useMemo(() => {
    const recs = (retailQ.data ?? []).filter(
      (r) => (!eff.dealerId || r.dealer === eff.dealerId) && (!eff.branchId || r.branch === eff.branchId),
    );
    const win = (r: RetailRec, f: string, t: string) => r.date >= f && r.date <= t;
    const count = (kind: RetailRec["kind"], f: string, t: string, empId?: string | null) =>
      recs.filter((r) => r.kind === kind && win(r, f, t) && (empId === undefined || r.emp === empId)).length;
    const myId = me?.id ?? "__none__";
    const invCur = recs.filter((r) => r.kind === "invoice" && win(r, from, to));
    const perExec = new Map<string, number>();
    for (const r of invCur) if (r.emp) perExec.set(r.emp, (perExec.get(r.emp) ?? 0) + 1);
    const sellers = Math.max(1, perExec.size);
    const myRetail = perExec.get(myId) ?? 0;
    const rank = myRetail ? [...perExec.values()].filter((v) => v > myRetail).length + 1 : null;
    const kinds: Array<[RetailRec["kind"], string]> = [
      ["invoice", "Retails (invoices)"], ["booking", "Bookings"], ["allocation", "Allocations"],
      ["insurance", "Insurance done"], ["registration", "Registration done"],
    ];
    const rows: Row[] = kinds.map(([k, label]) => ({
      label,
      cur: count(k, from, to, myId),
      prev: count(k, prev.from, prev.to, myId),
      team: count(k, from, to) / sellers,
      f: "n",
      count: true,
    }));
    const teamPrevInv = count("invoice", prev.from, prev.to);
    rows.push({
      label: "Retail share of team",
      cur: invCur.length ? (myRetail / invCur.length) * 100 : null,
      prev: teamPrevInv ? (count("invoice", prev.from, prev.to, myId) / teamPrevInv) * 100 : null,
      team: 100 / sellers,
      f: "pct",
    });
    const byModel = new Map<string, { cur: number; prev: number }>();
    for (const r of recs) {
      if (r.kind !== "invoice" || r.emp !== myId) continue;
      const name = (r.model && models?.get(r.model)) || "Unknown";
      const e = byModel.get(name) ?? { cur: 0, prev: 0 };
      if (win(r, from, to)) e.cur++;
      else if (win(r, prev.from, prev.to)) e.prev++;
      byModel.set(name, e);
    }
    return { rows, rank, sellers: perExec.size, byModel: [...byModel.entries()].sort((a, b) => b[1].cur - a[1].cur || b[1].prev - a[1].prev) };
  }, [retailQ.data, eff.dealerId, eff.branchId, me, from, to, prev.from, prev.to, models]);

  const fupFilter = (rows: EnquiryRow[]) => (fupOpenOnly ? rows.filter((r) => stageOf(r) === "enquiry") : rows);
  const fC = fupDist(fupFilter(myCur)), fP = fupDist(fupFilter(myPrev)), fT = fupDist(fupFilter(teamCur));
  const pctOf = (n: number, d: number) => (d ? (n / d) * 100 : 0);

  const stages: StageKey[] = ["enquiry", "booking", "invoiced", "lost"];
  const stageCount = (rows: EnquiryRow[], k: StageKey) =>
    rows.filter((r) => (k === "enquiry" ? ["enquiry", "quotation"].includes(stageOf(r)) : stageOf(r) === k)).length;

  const scopeText = [
    dealers.find((d) => d.id === eff.dealerId),
    branches.find((b) => b.id === eff.branchId),
  ].filter(Boolean).map((l) => locationLabel(l!)).join(" · ") || "All dealers";

  const backSearch = { dealer: search.dealer, branch: search.branch, preset: search.preset, from: search.from, to: search.to };

  return (
    <div>
      <PageHeader
        title={exec}
        subtitle={`Executive detail · ${scopeText}${retail.rank ? ` · Retail rank #${retail.rank} of ${retail.sellers}` : ""}`}
        actions={
          <Button asChild variant="outline" size="sm">
            <Link to="/c/$slug/leads/executive" params={{ slug }} search={backSearch}>
              <ArrowLeft className="h-4 w-4" /> Back
            </Link>
          </Button>
        }
      />
      <div className="px-4 pt-4 sm:px-6 flex flex-wrap items-center justify-between gap-2">
        <DateRangeToolbar
          presets={LEAD_PRESETS.filter((p) => p !== "all")}
          value={{ preset: preset === "all" ? "this_month" : preset, from: search.from, to: search.to }}
          onChange={(v) => navigate({ search: (p) => ({ ...p, preset: v.preset, from: v.from, to: v.to }) })}
        />
        <span className="text-xs text-muted-foreground">
          {format(range.from, "dd-MM-yyyy")} – {format(range.to, "dd-MM-yyyy")} vs {prev.from.split("-").reverse().join("-")} – {prev.to.split("-").reverse().join("-")}
        </span>
      </div>

      <div className="p-4 sm:p-6 space-y-4">
        <CompareTable title="Lead performance" rows={leadRows} teamNote={`Team = ${execCount} executives in scope; counts shown as average per executive`} />
        <CompareTable
          title="Retail performance"
          rows={retail.rows}
          teamNote={retailQ.isLoading ? "Loading…" : !me ? "No matching employee record — retail figures unavailable" : `Counted on document date · ${retail.sellers} selling executives`}
        />

        <div className="glass rounded-2xl p-4">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="text-sm font-medium">Follow-up breakup — {exec}</div>
            <div className="flex gap-1">
              <Button size="sm" variant={fupOpenOnly ? "outline" : "default"} onClick={() => setFupOpenOnly(false)}>All</Button>
              <Button size="sm" variant={fupOpenOnly ? "default" : "outline"} onClick={() => setFupOpenOnly(true)}>Open enquiries</Button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-glass-border text-left text-xs text-muted-foreground">
                  <th className="px-3 py-2 font-medium">Follow-ups</th>
                  <th className="px-3 py-2 font-medium">This period</th>
                  <th className="px-3 py-2 font-medium">Last period</th>
                  <th className="px-3 py-2 font-medium">Team this period</th>
                </tr>
              </thead>
              <tbody>
                {FUP_BUCKETS.map((b) => (
                  <tr key={b} className="border-b border-glass-border/60">
                    <td className="px-3 py-2">{b === "0" ? "0 follow-ups" : b}</td>
                    <td className="px-3 py-2 font-semibold">{fC.b[b]} <span className="text-xs font-normal text-muted-foreground">{fmtPct(pctOf(fC.b[b], fC.n), 1)}</span></td>
                    <td className="px-3 py-2">{fP.b[b]} <span className="text-xs text-muted-foreground">{fmtPct(pctOf(fP.b[b], fP.n), 1)}</span></td>
                    <td className="px-3 py-2">{fT.b[b]} <span className="text-xs text-muted-foreground">{fmtPct(pctOf(fT.b[b], fT.n), 1)}</span></td>
                  </tr>
                ))}
                <tr className="bg-muted/30 font-medium">
                  <td className="px-3 py-2">Enquiries · Avg</td>
                  <td className="px-3 py-2">{fC.n} · {show(fC.avg, "dec")}</td>
                  <td className="px-3 py-2">{fP.n} · {show(fP.avg, "dec")}</td>
                  <td className="px-3 py-2">{fT.n} · {show(fT.avg, "dec")}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <div className="glass rounded-2xl p-4">
            <div className="mb-2 text-sm font-medium">Retails by model</div>
            {retail.byModel.length === 0 ? (
              <div className="py-6 text-center text-sm text-muted-foreground">No retails in either period.</div>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-glass-border text-left text-xs text-muted-foreground">
                    <th className="px-3 py-2 font-medium">Model</th>
                    <th className="px-3 py-2 font-medium">This period</th>
                    <th className="px-3 py-2 font-medium">Last period</th>
                    <th className="px-3 py-2 font-medium">Change</th>
                  </tr>
                </thead>
                <tbody>
                  {retail.byModel.map(([name, v]) => (
                    <tr key={name} className="border-b border-glass-border/60 last:border-0">
                      <td className="px-3 py-2">{name}</td>
                      <td className="px-3 py-2 font-semibold">{v.cur}</td>
                      <td className="px-3 py-2">{v.prev}</td>
                      <td className="px-3 py-2"><Delta cur={v.cur} base={v.prev} f="n" /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          <div className="glass rounded-2xl p-4">
            <div className="mb-3 text-sm font-medium">Stage breakup</div>
            <div className="space-y-3">
              {stages.map((k) => {
                const c = stageCount(myCur, k), p = stageCount(myPrev, k);
                return (
                  <div key={k}>
                    <div className="flex justify-between text-xs">
                      <span>{STAGE_LABELS[k]}</span>
                      <span className="text-muted-foreground">{c} this · {p} last</span>
                    </div>
                    <div className="mt-1 h-1.5 rounded-full bg-muted overflow-hidden">
                      <div className="h-full rounded-full bg-[var(--chart-1)]" style={{ width: `${pctOf(c, myCur.length)}%` }} />
                    </div>
                    <div className="mt-0.5 h-1.5 rounded-full bg-muted overflow-hidden">
                      <div className="h-full rounded-full bg-[var(--chart-3)]" style={{ width: `${pctOf(p, myPrev.length)}%` }} />
                    </div>
                  </div>
                );
              })}
              <div className="flex gap-3 text-xs text-muted-foreground">
                <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[var(--chart-1)]" />This period</span>
                <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[var(--chart-3)]" />Last period</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
