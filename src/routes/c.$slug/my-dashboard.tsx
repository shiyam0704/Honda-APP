import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { zodValidator, fallback } from "@/lib/zod-search";
import { z } from "zod";
import { format, differenceInDays, parseISO } from "date-fns";
import {
  ResponsiveContainer, XAxis, YAxis, Tooltip, CartesianGrid, Legend, LineChart, Line,
} from "recharts";
import {
  Trophy, ReceiptText, Percent, Target, Layers, AlarmClock, Flame,
} from "lucide-react";
import { PageHeader } from "@/components/app/PageHeader";
import { useWorkspace } from "@/hooks/use-workspace";
import { useCurrentEmployee } from "@/hooks/use-current-employee";
import { ChartCard } from "@/components/dashboard/ChartCard";
import { useChartLayout } from "@/lib/chart-responsive";
import { DateRangeToolbar } from "@/components/dashboard/DateRangeToolbar";
import { ScoreboardStrip } from "@/components/dashboard/ScoreboardStrip";
import { ActionQueue } from "@/components/dashboard/ActionQueue";
import { PeerStanding, type PeerRow } from "@/components/dashboard/PeerStanding";
import { PeriodTable } from "@/components/dashboard/PeriodTable";
import {
  resolveRange, fmtNumber, fmtPct, bucketByDay,
  TOOLTIP_STYLE, chartColor, type RangePreset,
} from "@/lib/dashboard";
import {
  myDashboardQuery, myPendingQuery, peerInvoicesQuery, inRange,
} from "@/lib/my-dashboard.queries";
import { buildActionQueue } from "@/lib/my-dashboard.actions";
import { normMobile } from "@/lib/lead-enquiries";
import { useLeadEnquiries } from "@/lib/lead-enquiries.query";
import { useLeadEmployees, leadEmployeeOf } from "@/lib/lead-branch";

const searchSchema = z.object({
  preset: fallback(z.string(), "this_month").default("this_month"),
  from: fallback(z.string().optional(), undefined),
  to: fallback(z.string().optional(), undefined),
});

export const Route = createFileRoute("/c/$slug/my-dashboard")({
  head: () => ({
    meta: [
      { title: "My Dashboard — Smart Work Plus" },
      { name: "description", content: "Your own enquiries, bookings, invoices and pending actions at a glance." },
      { property: "og:title", content: "My Dashboard — Smart Work Plus" },
      { property: "og:description", content: "Personal sales scoreboard and action queue for the signed-in executive." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  validateSearch: zodValidator(searchSchema),
  component: MyDashboardPage,
});

const isCancelled = (s: string | null | undefined) => {
  const v = (s ?? "").toLowerCase();
  return v === "cancelled" || v === "canceled" || v === "void";
};

const dayDiff = (a: string | null | undefined, b: string | null | undefined): number | null => {
  if (!a || !b) return null;
  const d = differenceInDays(parseISO(b.slice(0, 10)), parseISO(a.slice(0, 10)));
  return Number.isFinite(d) ? d : null;
};

const avg = (xs: number[]): number | null =>
  xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null;

function MyDashboardPage() {
  const cl = useChartLayout();
  const { slug } = Route.useParams();
  const { currentWorkspace, role: workspaceRole } = useWorkspace();
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const { data: me, isLoading: meLoading } = useCurrentEmployee(currentWorkspace?.id);
  const wsId = currentWorkspace?.id;

  const range = useMemo(
    () => resolveRange(search.preset as RangePreset, search.from, search.to),
    [search.preset, search.from, search.to],
  );

  const { data, isLoading } = useQuery(
    myDashboardQuery({ wsId, employeeId: me?.id, from: range.from, to: range.to }),
  );
  const { data: pending } = useQuery(myPendingQuery({ wsId, employeeId: me?.id }));
  const { data: peerInvoices } = useQuery(peerInvoicesQuery({ wsId, from: range.from, to: range.to }));
  const { data: enquiries } = useLeadEnquiries(wsId, { includePii: true });
  const { data: emps } = useLeadEmployees(wsId);

  /** Imported lead-app enquiries credited to me (by staff link or fuzzy name). */
  const myEnquiries = useMemo(() => {
    if (!me || !emps) return [];
    return (enquiries ?? []).filter((e) => leadEmployeeOf(e, emps)?.id === me.id);
  }, [enquiries, emps, me]);

  const periodEnquiries = useMemo(
    () => myEnquiries.filter((e) => inRange(e.enquiry_date, range)),
    [myEnquiries, range],
  );

  const actions = useMemo(
    () => buildActionQueue({
      leads: pending?.leads ?? [],
      bookings: pending?.bookings ?? [],
      allocations: pending?.allocations ?? [],
      invoices: pending?.invoices ?? [],
      insurances: pending?.insurances ?? [],
      registrations: pending?.registrations ?? [],
      enquiries: myEnquiries,
    }),
    [pending, myEnquiries],
  );

  const totalActions = actions.reduce((s, b) => s + b.items.length, 0);
  const overdue = actions.reduce(
    (s, b) => s + b.items.filter((i) => (i.ageDays ?? 0) > 14).length,
    0,
  );

  // --- Period performance ------------------------------------------------
  const periodInvoices = useMemo(
    () => (data?.invoices ?? []).filter((x) => inRange(x.invoice_date, range) && !isCancelled(x.status)),
    [data, range],
  );
  const retails = periodInvoices.length;

  const appLeads = useMemo(
    () => (data?.leads ?? []).filter((x) => inRange(x.created_at, range)),
    [data, range],
  );

  /**
   * A captured lead that was matched during a lead-app import is the same
   * customer as the imported enquiry — count it once, not twice.
   */
  const uniqueAppLeads = useMemo(() => {
    const linkedIds = new Set<string>();
    const mobiles = new Set<string>();
    for (const e of periodEnquiries) {
      if (e.captured_lead_id) linkedIds.add(e.captured_lead_id);
      const m = normMobile(e.mobile_norm ?? e.mobile);
      if (m) mobiles.add(m);
    }
    return appLeads.filter((l) => {
      if (linkedIds.has(l.id)) return false;
      const m = normMobile(l.contact);
      return !(m && mobiles.has(m));
    });
  }, [appLeads, periodEnquiries]);

  const totalEnquiries = periodEnquiries.length + uniqueAppLeads.length;

  const conversion = totalEnquiries ? (retails / totalEnquiries) * 100 : 0;

  const openPipeline =
    (actions.find((b) => b.key === "booking")?.items.length ?? 0) +
    (actions.find((b) => b.key === "allocation")?.items.length ?? 0);

  // --- Peer standing (my branch) ----------------------------------------
  const peers = useMemo<PeerRow[]>(() => {
    if (!emps || !me) return [];
    const counts = new Map<string, number>();
    for (const inv of peerInvoices ?? []) {
      if (!inv.booked_by_employee_id || isCancelled(inv.status)) continue;
      const emp = emps.byId.get(inv.booked_by_employee_id);
      if (!emp) continue;
      // Same branch when I have one, otherwise the whole dealer.
      if (me.location_id ? emp.location_id !== me.location_id : emp.dealer_id !== me.dealer_id) continue;
      counts.set(emp.id, (counts.get(emp.id) ?? 0) + 1);
    }
    if (!counts.has(me.id)) counts.set(me.id, retails);
    return [...counts.entries()]
      .map(([id, n]) => ({
        employeeId: id,
        name: emps.byId.get(id)?.name || "Unknown",
        retails: n,
        isMe: id === me.id,
      }))
      .sort((a, b) => b.retails - a.retails || a.name.localeCompare(b.name));
  }, [peerInvoices, emps, me, retails]);

  const myRank = peers.findIndex((p) => p.isMe) + 1;
  const teamAvg = peers.length ? peers.reduce((s, p) => s + p.retails, 0) / peers.length : 0;

  // --- Funnel + speed ----------------------------------------------------
  const funnelRows = useMemo(() => {
    const bookings = (data?.bookings ?? []).filter((x) => inRange(x.booking_date, range) && !isCancelled(x.status)).length;
    const allocations = (data?.allocations ?? []).filter((x) => inRange(x.allocation_date, range) && !isCancelled(x.status)).length;
    const insurances = (data?.insurances ?? []).filter((x) => inRange(x.insurance_date, range)).length;
    const registrations = (data?.registrations ?? []).filter((x) => inRange(x.registration_date, range)).length;
    const pct = (n: number) => (totalEnquiries ? (n / totalEnquiries) * 100 : null);
    return [
      { label: "Enquiries (lead app + captured)", value: totalEnquiries, pct: totalEnquiries ? 100 : null },
      { label: "Bookings", value: bookings, pct: pct(bookings) },
      { label: "Allocations", value: allocations, pct: pct(allocations) },
      { label: "Retails (invoiced)", value: retails, pct: pct(retails) },
      { label: "Insurance done", value: insurances, pct: pct(insurances) },
      { label: "Registrations", value: registrations, pct: pct(registrations) },
    ];
  }, [data, range, totalEnquiries, retails]);

  const speedRows = useMemo(() => {
    const bookingById = new Map((data?.bookings ?? []).map((b) => [b.id, b]));
    const invoiceById = new Map((data?.invoices ?? []).map((i) => [i.id, i]));
    const bookToInv: number[] = [];
    for (const inv of periodInvoices) {
      const b = inv.booking_id ? bookingById.get(inv.booking_id) : null;
      const d = dayDiff(b?.booking_date, inv.invoice_date);
      if (d != null && d >= 0) bookToInv.push(d);
    }
    const invToIns: number[] = [];
    for (const ins of (data?.insurances ?? []).filter((x) => inRange(x.insurance_date, range))) {
      const inv = ins.invoice_id ? invoiceById.get(ins.invoice_id) : null;
      const d = dayDiff(inv?.invoice_date, ins.insurance_date);
      if (d != null && d >= 0) invToIns.push(d);
    }
    const invToReg: number[] = [];
    for (const reg of (data?.registrations ?? []).filter((x) => inRange(x.registration_date, range))) {
      const inv = reg.invoice_id ? invoiceById.get(reg.invoice_id) : null;
      const d = dayDiff(inv?.invoice_date, reg.registration_date);
      if (d != null && d >= 0) invToReg.push(d);
    }
    const show = (v: number | null) => (v == null ? "—" : `${v.toFixed(1)} d`);
    return [
      { label: "Booking → invoice", value: show(avg(bookToInv)) },
      { label: "Invoice → insurance", value: show(avg(invToIns)) },
      { label: "Invoice → registration", value: show(avg(invToReg)) },
      { label: "Retails vs team average", value: `${retails} / ${teamAvg.toFixed(1)}` },
    ];
  }, [data, range, periodInvoices, retails, teamAvg]);

  const topModels = useMemo(() => {
    const map = new Map<string, number>();
    for (const inv of periodInvoices) {
      const m = inv.vehicle_unit_id ? data?.unitModel[inv.vehicle_unit_id]?.model : null;
      map.set(m || "Unknown", (map.get(m || "Unknown") ?? 0) + 1);
    }
    return [...map.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([label, value]) => ({ label, value, pct: retails ? (value / retails) * 100 : null }));
  }, [periodInvoices, data, retails]);

  const trend = useMemo(() => {
    const enqDays = bucketByDay(periodEnquiries.filter((e) => e.enquiry_date), "enquiry_date", range);
    const bookDays = bucketByDay((data?.bookings ?? []).filter((x) => inRange(x.booking_date, range)), "booking_date", range);
    const invDays = bucketByDay(periodInvoices, "invoice_date", range);
    return enqDays.map((b, i) => ({
      date: format(new Date(b.date), "d MMM"),
      enquiries: b.items.length,
      bookings: bookDays[i]?.items.length ?? 0,
      retails: invDays[i]?.items.length ?? 0,
    }));
  }, [periodEnquiries, data, periodInvoices, range]);

  if (!meLoading && !me) {
    return (
      <div>
        <PageHeader title="My Dashboard" subtitle="Your own performance" />
        <div className="p-4 sm:p-6">
          <div className="glass max-w-lg rounded-2xl p-6 text-sm text-muted-foreground">
            <div className="mb-1 font-medium text-foreground">No employee profile linked</div>
            Your login is not linked to an employee record in this company, so there is no personal data to show.
            Ask an administrator to add your e-mail to the staff directory.
          </div>
        </div>
      </div>
    );
  }

  const dash = isLoading ? "…" : undefined;

  return (
    <div>
      <PageHeader
        title="My Dashboard"
        subtitle={me ? `${me.name} — my numbers and my pending work` : "Your own performance"}
        actions={
          <DateRangeToolbar
            value={{ preset: search.preset as RangePreset, from: search.from, to: search.to }}
            onChange={(v) => navigate({ search: { preset: v.preset, from: v.from, to: v.to } })}
          />
        }
      />

      <div className="space-y-3 p-4 sm:p-6">
        <ScoreboardStrip
          items={[
            { label: "Retails", value: dash ?? fmtNumber(retails), icon: ReceiptText, hint: "Invoiced in period", tone: "good" },
            { label: "Branch rank", value: myRank ? `#${myRank}` : "—", icon: Trophy, hint: `of ${peers.length || 1} executives` },
            { label: "Conversion", value: dash ?? fmtPct(conversion), icon: Percent, hint: "Retails ÷ enquiries" },
            { label: "Enquiries", value: dash ?? fmtNumber(totalEnquiries), icon: Target, hint: "Lead app + captured" },
            { label: "Open pipeline", value: fmtNumber(openPipeline), icon: Layers, hint: "Booked / allocated, not invoiced" },
            { label: "Actions due", value: fmtNumber(totalActions), icon: AlarmClock, hint: "All pending buckets", tone: totalActions ? "warn" : "default" },
            { label: "Ageing 14+ days", value: fmtNumber(overdue), icon: Flame, hint: "Oldest pending items", tone: overdue ? "warn" : "default" },
          ]}
        />

        <div className="grid grid-cols-1 gap-3 xl:grid-cols-3">
          <div className="xl:col-span-2">
            <ActionQueue buckets={actions} />
          </div>
          <PeerStanding
            rows={peers}
            scopeLabel={me?.location_id ? "my branch" : "my dealer"}
          />
        </div>

        <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
          <PeriodTable title="My funnel" subtitle="Share of my enquiries in the period" rows={funnelRows} />
          <PeriodTable title="Speed" subtitle="Average days between stages" rows={speedRows} />
          <PeriodTable title="Top models sold" subtitle="Invoiced units in period" rows={topModels} />
        </div>

        <ChartCard title="Daily trend" subtitle="My enquiries, bookings and retails">
          <div className="h-48 sm:h-56">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trend} margin={cl.margin}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="date" tick={cl.tick} minTickGap={12} />
                <YAxis allowDecimals={false} tick={cl.tick} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Legend wrapperStyle={cl.legend.wrapperStyle} />
                <Line type="monotone" dataKey="enquiries" stroke={chartColor(0)} strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="bookings" stroke={chartColor(1)} strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="retails" stroke={chartColor(2)} strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>

        {workspaceRole && workspaceRole !== "executive" && workspaceRole !== "staff" && (
          <div className="text-xs text-muted-foreground">
            These numbers are personal.{" "}
            <Link to="/c/$slug/dashboard" params={{ slug }} className="underline">
              Open the company dashboard
            </Link>{" "}
            for team-wide figures.
          </div>
        )}
      </div>
    </div>
  );
}
