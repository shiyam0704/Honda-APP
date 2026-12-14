import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { differenceInCalendarDays, format, parseISO } from "date-fns";
import {
  ReceiptText,
  CalendarCheck,
  ClipboardCheck,
  AlertTriangle,
  Timer,
  Hourglass,
  Users,
  ShieldAlert,
} from "lucide-react";

import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Cell,
  LabelList,
  Legend,
} from "recharts";
import { pagedSelect, unwrap } from "@/services/database";
import { useWorkspace } from "@/hooks/use-workspace";
import { scopedFilter, scopeRows } from "@/lib/scope";
import {
  buildJourneys,
  stageCount,
  openAtStage,
  AGE_BUCKETS,
  ageBucket,
  
} from "@/lib/sales-dashboard";

import { salesBranchOf } from "@/lib/sales-branch";
import { isLiveInvoice, isLiveRecord } from "@/lib/record-status";
import { PageHeader } from "@/components/app/PageHeader";
import { KpiCard } from "@/components/dashboard/KpiCard";
import { ChartCard } from "@/components/dashboard/ChartCard";
import { useChartLayout } from "@/lib/chart-responsive";
import { DateRangeToolbar } from "@/components/dashboard/DateRangeToolbar";
import { useLocations, shortLocationLabel, locationLabel } from "@/components/app/DealerBranchFields";
import {
  resolveRange,
  previousPeriod,
  pctDelta,
  fmtPct,
  CHART_LABEL_STYLE,
  TOOLTIP_STYLE,
  chartColor,
  kpiTone,
  type RangePreset,
} from "@/lib/dashboard";

export const Route = createFileRoute("/c/$slug/sales/dashboard")({
  head: () => ({
    meta: [
      { title: "Sales Dashboard — Smart Work Plus" },
      {
        name: "description",
        content: "Sales KPIs, retail trends, executive performance and pending registrations.",
      },
      { property: "og:title", content: "Sales Dashboard — Smart Work Plus" },
      {
        property: "og:description",
        content: "Sales KPIs, retail trends, executive performance and pending registrations.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SalesDashboard,
});

interface Scoped {
  dealer_id: string | null;
  location_id: string | null;
}
interface BookingRow extends Scoped {
  id: string;
  booking_date: string | null;
  lead_id: string | null;
  customer_id: string | null;
  customer_phone: string | null;
  status: string | null;
}
interface AllocationRow extends Scoped {
  id: string;
  allocation_date: string | null;
  booking_id: string | null;
  customer_id: string | null;
  customer_phone: string | null;
  status: string | null;
}
interface InvoiceRow extends Scoped {
  id: string;
  number: string | null;
  invoice_date: string | null;
  booking_id: string | null;
  allocation_id: string | null;
  customer_id: string | null;
  customer_phone: string | null;
  status: string | null;
  customer_name: string;
  vehicle_unit_id: string | null;
  exe_name: string | null;
  booked_by_employee_id: string | null;
  purchase_type: string | null;
  financier: string | null;
  hypothecation: string | null;
  credit_status: boolean | null;

  /** branch credited with the sale (executive's branch), resolved client-side */
  sales_location_id?: string | null;
  /** branch that raised the invoice */
  invoice_location_id?: string | null;
}
interface RegistrationRow extends Scoped {
  id: string;
  registration_date: string | null;
  invoice_id: string | null;
  customer_id: string | null;
  status: string | null;
}
interface InsuranceRow extends Scoped {
  id: string;
  insurance_date: string | null;
  cover_end_date: string | null;
  invoice_id: string | null;
  customer_id: string | null;
  status: string | null;
}
interface LeadRow extends Scoped {
  id: string;
  created_at: string;
  customer_id: string | null;
  contact: string | null;
  stage: string | null;
  sales_cycle: string | null;
}
interface UnitRow {
  id: string;
  frame_number: string;
  model_name: string | null;
  model_variant: string | null;
  colour_name: string | null;
}

const hideZero = (v: unknown) => (Number(v) ? String(v) : "");
const day = (s: string | null | undefined) => (s ? s.slice(0, 10) : null);

function inRange(d: string | null | undefined, from: Date, to: Date) {
  const k = day(d);
  if (!k) return false;
  const t = parseISO(k).getTime();
  return (
    t >= new Date(from.getFullYear(), from.getMonth(), from.getDate()).getTime() &&
    t <= new Date(to.getFullYear(), to.getMonth(), to.getDate()).getTime()
  );
}

function gapDays(a: string | null | undefined, b: string | null | undefined) {
  const x = day(a),
    y = day(b);
  if (!x || !y) return null;
  const d = differenceInCalendarDays(parseISO(y), parseISO(x));
  return d >= 0 ? d : null;
}

function avg(list: (number | null)[]) {
  const v = list.filter((n): n is number => n != null);
  return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : 0;
}

function FunnelChart({ stages }: { stages: { name: string; count: number }[] }) {
  const scale = Math.max(1, ...stages.map((s) => s.count));
  const first = stages[0]?.count ?? 0;
  return (
    <div className="h-64 flex flex-col gap-1 justify-center">
      {stages.map((s, i) => {
        const width = s.count ? Math.max(14, (s.count / scale) * 100) : 14;
        const prevCount = i === 0 ? null : stages[i - 1].count;
        const step = prevCount ? (s.count / prevCount) * 100 : null;
        const overall = first ? (s.count / first) * 100 : null;
        return (
          <div key={s.name} className="flex items-center gap-2 min-w-0">
            <div className="w-24 shrink-0 text-[11px] text-muted-foreground truncate">{s.name}</div>
            <div className="flex-1 min-w-0 flex justify-center">
              <div
                className="h-9 flex items-center justify-center rounded-md text-[11px] font-semibold text-white transition-all"
                style={{
                  width: `${width}%`,
                  background: chartColor(i),
                  clipPath: "polygon(3% 0, 97% 0, 100% 100%, 0% 100%)",
                }}
                title={`${s.name}: ${s.count}`}
              >
                {s.count}
              </div>
            </div>
            <div className="w-20 shrink-0 text-right text-[11px] text-muted-foreground tabular-nums">
              {i === 0
                ? first
                  ? "100%"
                  : "—"
                : `${step == null ? "—" : `${step.toFixed(0)}%`} · ${overall == null ? "—" : `${overall.toFixed(0)}%`}`}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function SalesDashboard() {
  const cl = useChartLayout();
  const { currentWorkspace, loading: wsLoading, scope: userScope } = useWorkspace();
  const wsId = currentWorkspace?.id;
  const { byId, dealers, branchesByDealer } = useLocations(wsId);

  const [preset, setPreset] = useState<RangePreset>("this_month");
  const [from, setFrom] = useState<string | undefined>();
  const [to, setTo] = useState<string | undefined>();
  const [dealer, setDealer] = useState<string | undefined>();
  const [branch, setBranch] = useState<string | undefined>();

  const range = useMemo(() => resolveRange(preset, from, to), [preset, from, to]);
  const prev = useMemo(() => previousPeriod(range), [range]);

  const dataQ = useQuery({
    queryKey: ["sales-dash", wsId],
    enabled: !!wsId,
    queryFn: async () => {
      const ws = wsId!;
      const page = async (table: string, columns: string) =>
        unwrap(
          await pagedSelect<Record<string, unknown>>({
            table,
            columns,
            filters: [{ op: "eq", column: "workspace_id", value: ws }],
            orderBy: { column: "id", ascending: true },
            label: table,
          }),
        );
      const [bookings, allocations, invoices, registrations, insurances, leads, units, employees] =
        await Promise.all([
          page(
            "sales_bookings",
            "id, booking_date, lead_id, customer_id, customer_phone, status, dealer_id, location_id, booked_by_employee_id",
          ),
          page(
            "sales_allocations",
            "id, allocation_date, booking_id, customer_id, customer_phone, status, dealer_id, location_id, booked_by_employee_id",
          ),
          page(
            "sales_invoices",
            "id, number, invoice_date, booking_id, allocation_id, customer_id, customer_phone, status, customer_name, vehicle_unit_id, exe_name, booked_by_employee_id, purchase_type, financier, hypothecation, credit_status, dealer_id, location_id",
          ),
          page(
            "sales_registrations",
            "id, registration_date, invoice_id, customer_id, status, dealer_id, location_id, booked_by_employee_id",
          ),
          page(
            "sales_insurances",
            "id, insurance_date, cover_end_date, invoice_id, customer_id, status, dealer_id, location_id, booked_by_employee_id",
          ),
          page(
            "leads",
            "id, created_at, customer_id, contact, stage, sales_cycle, dealer_id, location_id, executive_employee_id, sales_team_employee_id",
          ),

          page("vehicle_units", "id, frame_number, model_name, model_variant, colour_name"),
          page("employees", "id, name, location_id"),
        ]);
      const emps = employees as unknown as {
        id: string;
        name: string;
        location_id: string | null;
      }[];
      const empBranchById = new Map(emps.map((e) => [e.id, e.location_id ?? null]));
      const invoiceRows = (invoices as unknown as InvoiceRow[]).map((i) => ({
        ...i,
        invoice_location_id: i.location_id,
        sales_location_id: salesBranchOf(i, empBranchById, i.location_id),
        // branch reporting follows the sales executive's branch
        location_id: salesBranchOf(i, empBranchById, i.location_id),
      }));
      return {
        bookings: bookings as unknown as BookingRow[],
        allocations: allocations as unknown as AllocationRow[],
        invoices: invoiceRows,
        registrations: registrations as unknown as RegistrationRow[],
        insurances: insurances as unknown as InsuranceRow[],
        leads: leads as unknown as LeadRow[],
        units: units as unknown as UnitRow[],
        employees: emps,
      };
    },
  });

  const eff = scopedFilter(userScope, dealer, branch);
  const effDealer = eff.dealerId;
  const effBranch = eff.branchId;
  const branchOptions = effDealer ? (branchesByDealer.get(effDealer) ?? []) : [];

  const scope = useMemo(() => {
    return <T extends Scoped>(rows: T[]) =>
      (scopeRows(rows as unknown as Record<string, unknown>[], userScope) as unknown as T[]).filter(
        (r) => {
          if (effDealer && r.dealer_id !== effDealer) return false;
          if (effBranch && r.location_id !== effBranch) return false;
          return true;
        },
      );
  }, [effDealer, effBranch, userScope]);

  const d = dataQ.data;

  // Cancelled records (and draft invoices) never count at any stage.
  const scoped = useMemo(
    () => ({
      bookings: scope(d?.bookings ?? []).filter((r) => isLiveRecord(r.status)),
      allocations: scope(d?.allocations ?? []).filter((r) => isLiveRecord(r.status)),
      invoices: scope(d?.invoices ?? []).filter((r) => isLiveInvoice(r.status)),
      registrations: scope(d?.registrations ?? []).filter((r) => isLiveRecord(r.status)),
      insurances: scope(d?.insurances ?? []).filter((r) => isLiveRecord(r.status)),
      leads: scope(d?.leads ?? []),
    }),
    [d, scope],
  );

  const unitById = useMemo(() => new Map((d?.units ?? []).map((u) => [u.id, u])), [d]);
  const empById = useMemo(() => new Map((d?.employees ?? []).map((e) => [e.id, e.name])), [d]);
  const bookingById = useMemo(() => new Map((d?.bookings ?? []).map((b) => [b.id, b])), [d]);
  const regByInvoice = useMemo(() => {
    const m = new Map<string, RegistrationRow>();
    for (const r of d?.registrations ?? [])
      if (r.invoice_id && isLiveRecord(r.status)) m.set(r.invoice_id, r);
    return m;
  }, [d]);

  const cur = useMemo(
    () => ({
      bookings: scoped.bookings.filter((r) => inRange(r.booking_date, range.from, range.to)),
      allocations: scoped.allocations.filter((r) =>
        inRange(r.allocation_date, range.from, range.to),
      ),
      invoices: scoped.invoices.filter((r) => inRange(r.invoice_date, range.from, range.to)),
      registrations: scoped.registrations.filter((r) =>
        inRange(r.registration_date, range.from, range.to),
      ),
      insurances: scoped.insurances.filter((r) => inRange(r.insurance_date, range.from, range.to)),
      leads: scoped.leads.filter((r) => inRange(r.created_at, range.from, range.to)),
    }),
    [scoped, range],
  );

  const past = useMemo(
    () => ({
      bookings: scoped.bookings.filter((r) => inRange(r.booking_date, prev.from, prev.to)).length,
      allocations: scoped.allocations.filter((r) => inRange(r.allocation_date, prev.from, prev.to))
        .length,
      invoices: scoped.invoices.filter((r) => inRange(r.invoice_date, prev.from, prev.to)).length,
      registrations: scoped.registrations.filter((r) =>
        inRange(r.registration_date, prev.from, prev.to),
      ).length,
      insurances: scoped.insurances.filter((r) => inRange(r.insurance_date, prev.from, prev.to))
        .length,
    }),
    [scoped, prev],
  );

  const pendingAll = useMemo(() => {
    return scoped.invoices
      .filter((i) => !regByInvoice.has(i.id))
      .map((i) => ({ inv: i, days: gapDays(i.invoice_date, new Date().toISOString()) ?? 0 }))
      .sort((a, b) => b.days - a.days);
  }, [scoped.invoices, regByInvoice]);

  // Invoices with no insurance record yet, and policies expiring soon.
  const insuranceStats = useMemo(() => {
    const withPolicy = new Set(
      scoped.insurances.map((n) => n.invoice_id).filter(Boolean) as string[],
    );
    const pending = scoped.invoices.filter((i) => !withPolicy.has(i.id)).length;
    const today = new Date();
    const soon = new Date(today.getTime() + 30 * 86_400_000);
    const expiring = scoped.insurances.filter((n) => {
      if (!n.cover_end_date) return false;
      const end = parseISO(n.cover_end_date);
      return end >= today && end <= soon;
    }).length;
    return { pending, expiring };
  }, [scoped.insurances, scoped.invoices]);

  const kpis = useMemo(() => {
    
    const bookToInv = avg(
      cur.invoices.map((i) => {
        const b = i.booking_id ? bookingById.get(i.booking_id) : null;
        return b ? gapDays(b.booking_date, i.invoice_date) : null;
      }),
    );
    const invToReg = avg(
      cur.registrations.map((r) => {
        const inv = r.invoice_id ? scoped.invoices.find((i) => i.id === r.invoice_id) : null;
        return inv ? gapDays(inv.invoice_date, r.registration_date) : null;
      }),
    );
    return { bookToInv, invToReg };
  }, [cur, bookingById, scoped.invoices]);

  const trend = useMemo(() => {
    const days = Math.max(1, differenceInCalendarDays(range.to, range.from) + 1);
    const keys: string[] = [];
    for (let i = 0; i < days; i++) {
      const dt = new Date(range.from);
      dt.setDate(dt.getDate() + i);
      keys.push(format(dt, "yyyy-MM-dd"));
    }
    const m = new Map(
      keys.map((k) => [
        k,
        {
          date: format(parseISO(k), "d MMM"),
          leads: 0,
          bookings: 0,
          invoices: 0,
          registrations: 0,
        },
      ]),
    );
    for (const l of cur.leads) {
      const k = day(l.created_at);
      if (k && m.has(k)) m.get(k)!.leads++;
    }
    for (const b of cur.bookings) {
      const k = day(b.booking_date);
      if (k && m.has(k)) m.get(k)!.bookings++;
    }
    for (const i of cur.invoices) {
      const k = day(i.invoice_date);
      if (k && m.has(k)) m.get(k)!.invoices++;
    }
    for (const r of cur.registrations) {
      const k = day(r.registration_date);
      if (k && m.has(k)) m.get(k)!.registrations++;
    }
    return Array.from(m.values());
  }, [cur, range]);

  // Journey counting: a deal counts at every stage it has passed, dated on
  // that stage (implied stages inherit the earliest later date).
  const journeys = useMemo(
    () =>
      buildJourneys({
        leads: scoped.leads,
        bookings: scoped.bookings,
        allocations: scoped.allocations,
        invoices: scoped.invoices,
        insurances: scoped.insurances,
        registrations: scoped.registrations,
      }),
    [scoped],
  );

  const inCur = useMemo(
    () => (dt: string | null | undefined) => inRange(dt, range.from, range.to),
    [range],
  );
  const inPrev = useMemo(
    () => (dt: string | null | undefined) => inRange(dt, prev.from, prev.to),
    [prev],
  );

  const jCur = useMemo(
    () => ({
      lead: stageCount(journeys.list, "lead", inCur),
      booking: stageCount(journeys.list, "booking", inCur),
      allocation: stageCount(journeys.list, "allocation", inCur),
      invoice: stageCount(journeys.list, "invoice", inCur),
      insurance: stageCount(journeys.list, "insurance", inCur),
      registration: stageCount(journeys.list, "registration", inCur),
    }),
    [journeys, inCur],
  );

  const jPrev = useMemo(
    () => ({
      lead: stageCount(journeys.list, "lead", inPrev),
      booking: stageCount(journeys.list, "booking", inPrev),
      allocation: stageCount(journeys.list, "allocation", inPrev),
      invoice: stageCount(journeys.list, "invoice", inPrev),
      insurance: stageCount(journeys.list, "insurance", inPrev),
      registration: stageCount(journeys.list, "registration", inPrev),
    }),
    [journeys, inPrev],
  );

  const funnel = useMemo(
    () => [
      { name: "Leads", count: jCur.lead },
      // Pending bookings — same shared definition as every other screen: bookings
      // still at the booking step, nothing allocated or invoiced behind them.
      { name: "Bookings", count: openAtStage(journeys.list, "booking").length },
      { name: "Allocations", count: jCur.allocation },
      { name: "Invoices", count: cur.invoices.length },
      { name: "Insurance", count: jCur.insurance },
      { name: "Registrations", count: jCur.registration },
    ],
    [jCur, cur.invoices, journeys],
  );

  // Backlog: journeys sitting at a stage with nothing later yet.
  const backlog = useMemo(
    () => ({
      leads: openAtStage(journeys.list, "lead").length,
      bookings: openAtStage(journeys.list, "booking").length,
      allocations: openAtStage(journeys.list, "allocation").length,
    }),
    [journeys],
  );

  // Ageing of invoices still waiting for insurance / registration.
  const pendingAgeing = useMemo(() => {
    const withPolicy = new Set(
      scoped.insurances.map((n) => n.invoice_id).filter(Boolean) as string[],
    );
    const today = new Date().toISOString();
    const rows = AGE_BUCKETS.map((name) => ({ name, insurance: 0, registration: 0 }));
    const byName = new Map(rows.map((r) => [r.name, r]));
    for (const i of scoped.invoices) {
      const days = gapDays(i.invoice_date, today) ?? 0;
      const b = byName.get(ageBucket(days))!;
      if (!withPolicy.has(i.id)) b.insurance++;
      if (!regByInvoice.has(i.id)) b.registration++;
    }
    return rows;
  }, [scoped.invoices, scoped.insurances, regByInvoice]);

  const convRates = useMemo(
    () => {
      const bookingsReached = jCur.booking;
      return {
        leadToBooking: jCur.lead ? (bookingsReached / jCur.lead) * 100 : 0,
        bookingToRetail: bookingsReached ? (jCur.invoice / bookingsReached) * 100 : 0,
        insDone: jCur.invoice ? (jCur.insurance / jCur.invoice) * 100 : 0,
        regDone: jCur.invoice ? (jCur.registration / jCur.invoice) * 100 : 0,
      };
    },
    [jCur],
  );


  const byModel = useMemo(() => {
    const m = new Map<string, number>();
    for (const i of cur.invoices) {
      const u = i.vehicle_unit_id ? unitById.get(i.vehicle_unit_id) : null;
      const name = u?.model_name ?? "—";
      m.set(name, (m.get(name) ?? 0) + 1);
    }
    return Array.from(m, ([name, units]) => ({ name, units }))
      .sort((a, b) => b.units - a.units)
      .slice(0, 15);
  }, [cur.invoices, unitById]);

  const byExec = useMemo(() => {
    const m = new Map<string, number>();
    for (const i of cur.invoices) {
      const name =
        i.exe_name ||
        (i.booked_by_employee_id ? empById.get(i.booked_by_employee_id) : null) ||
        "Unassigned";
      m.set(name, (m.get(name) ?? 0) + 1);
    }
    return Array.from(m, ([name, units]) => ({ name, units }))
      .sort((a, b) => b.units - a.units)
      .slice(0, 15);
  }, [cur.invoices, empById]);

  const byBranch = useMemo(() => {
    const m = new Map<string, number>();
    for (const i of cur.invoices) {
      const name = i.location_id ? shortLocationLabel(i.location_id, byId) : "Unassigned";
      m.set(name, (m.get(name) ?? 0) + 1);
    }
    return Array.from(m, ([name, units]) => ({ name, units })).sort((a, b) => b.units - a.units);
  }, [cur.invoices, byId]);

  const byPurchaseType = useMemo(() => {
    // "finance" and "Finance" are the same thing — group case-insensitively.
    const label = (v: string) => v.charAt(0).toUpperCase() + v.slice(1).toLowerCase();
    const m = new Map<string, number>();
    for (const i of cur.invoices) {
      const raw = (i.purchase_type ?? "").trim();
      const name = raw ? label(raw) : "Not set";
      m.set(name, (m.get(name) ?? 0) + 1);
    }
    return Array.from(m, ([name, units]) => ({ name, units }))
      .sort((a, b) => b.units - a.units)
      .slice(0, 8);
  }, [cur.invoices]);

  const byFinancier = useMemo(() => {
    const m = new Map<string, number>();
    for (const i of cur.invoices) {
      const raw = (i.financier ?? "").trim();
      if (!raw || raw.toLowerCase() === "cash") continue;
      // "Other" financiers are reported by their hypothecation name.
      const hyp = (i.hypothecation ?? "").trim();
      const name = /^other/i.test(raw) && hyp ? hyp : raw;
      m.set(name, (m.get(name) ?? 0) + 1);
    }
    return Array.from(m, ([name, units]) => ({ name, units }))
      .sort((a, b) => b.units - a.units)
      .slice(0, 10);
  }, [cur.invoices]);

  const byCredit = useMemo(() => {
    const counts = { Yes: 0, No: 0, "Not set": 0 };
    let any = false;
    for (const i of cur.invoices) {
      const pt = (i.purchase_type ?? "").trim().toLowerCase();
      if (pt !== "finance") continue;
      any = true;
      counts[i.credit_status === true ? "Yes" : i.credit_status === false ? "No" : "Not set"]++;
    }
    if (!any) return [] as { name: string; units: number }[];
    return (["Yes", "No", "Not set"] as const)
      .filter((k) => k !== "Not set" || counts["Not set"] > 0)
      .map((name) => ({ name, units: counts[name] }));
  }, [cur.invoices]);




  const pend = useMemo(() => {
    const invoiceTotal = scoped.invoices.length;
    // The open pipeline is exactly the deals still waiting somewhere before the
    // invoice, so the three pre-invoice shares always add up to 100%.
    const openPipeline = backlog.leads + backlog.bookings + backlog.allocations;
    const pct = (n: number, total: number) => (total ? (n / total) * 100 : 0);
    return {
      lead: backlog.leads,
      leadPct: pct(backlog.leads, openPipeline),
      booking: backlog.bookings,
      bookingPct: pct(backlog.bookings, openPipeline),
      allocation: backlog.allocations,
      allocationPct: pct(backlog.allocations, openPipeline),
      registration: pendingAll.length,
      registrationPct: pct(pendingAll.length, invoiceTotal),
      insurance: insuranceStats.pending,
      insurancePct: pct(insuranceStats.pending, invoiceTotal),
      openPipeline,
      invoiceTotal,
    };
  }, [backlog, pendingAll, insuranceStats, scoped.invoices]);


  // Conversion of booked demand into retails: retails over everything that has
  // been booked — retails plus the booking and allocation backlog still open.
  const convRate = useMemo(() => {
    const base = cur.invoices.length + pend.booking + pend.allocation;
    return base ? (cur.invoices.length / base) * 100 : 0;
  }, [cur.invoices, pend]);


  if (wsLoading) return <div className="p-6 text-sm text-muted-foreground">Loading…</div>;

  return (
    <div>
      <PageHeader
        title="Sales Dashboard"
        subtitle="Retails, conversions, executive performance & RTO backlog"
        actions={
          <DateRangeToolbar
            value={{ preset, from, to }}
            onChange={(v) => {
              setPreset(v.preset);
              setFrom(v.from);
              setTo(v.to);
            }}
            dealers={dealers.map((x) => ({ id: x.id, name: locationLabel(x) }))}
            dealerId={effDealer}
            onDealerChange={(id) => {
              setDealer(id);
              setBranch(undefined);
            }}
            branches={branchOptions.map((x) => ({ id: x.id, name: locationLabel(x) }))}
            branchId={effBranch}
            onBranchChange={setBranch}
          />
        }
      />

      <div className="p-3 sm:p-6 space-y-4 min-w-0 overflow-x-hidden">
        {dataQ.isLoading ? (
          <div className="text-sm text-muted-foreground">Loading…</div>
        ) : (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
              <KpiCard
                label="Retails (invoices)"
                value={String(cur.invoices.length)}
                icon={ReceiptText}
                delta={convRate}
                hint="Retails / (retails + booking + allocation pending)"
                tone={kpiTone(0)}
              />
              <KpiCard
                label="Allocation pending"
                value={String(pend.allocation)}
                icon={ClipboardCheck}
                positiveIsGood={false}
                hint={`${fmtPct(pend.allocationPct, 0)} of open pipeline (${pend.openPipeline})`}
                tone={kpiTone(1)}
              />
              <KpiCard
                label="Booking pending"
                value={String(pend.booking)}
                icon={CalendarCheck}
                positiveIsGood={false}
                hint={`${fmtPct(pend.bookingPct, 0)} of open pipeline (${pend.openPipeline})`}
                tone={kpiTone(2)}
              />
              <KpiCard
                label="Leads pending"
                value={String(pend.lead)}
                icon={Users}
                positiveIsGood={false}
                hint={`${fmtPct(pend.leadPct, 0)} of open pipeline (${pend.openPipeline})`}
                tone={kpiTone(3)}
              />

              <KpiCard
                label="Registration pending"
                value={String(pend.registration)}
                icon={AlertTriangle}
                positiveIsGood={false}
                hint={`${fmtPct(pend.registrationPct, 0)} of ${pend.invoiceTotal} retails`}
                tone={kpiTone(4)}
              />
              <KpiCard
                label="Insurance pending"
                value={String(pend.insurance)}
                icon={ShieldAlert}
                positiveIsGood={false}
                hint={`${fmtPct(pend.insurancePct, 0)} of ${pend.invoiceTotal} retails`}
                tone={kpiTone(5)}
              />

              <KpiCard
                label="Avg booking → invoice"
                value={`${kpis.bookToInv}d`}
                icon={Timer}
                positiveIsGood={false}
                tone={kpiTone(0)}
              />
              <KpiCard
                label="Avg invoice → registration"
                value={`${kpis.invToReg}d`}
                icon={Hourglass}
                positiveIsGood={false}
                tone={kpiTone(1)}
              />
            </div>

            <div className="grid gap-3 lg:grid-cols-2">
              <ChartCard
                title="Sales funnel"
                subtitle="Leads → Bookings → Allocations → Invoices → Insurance → Registrations · each journey counts at every stage it passed"
              >
                <FunnelChart stages={funnel} />
              </ChartCard>

              <ChartCard
                title="Daily trend"
                subtitle="Leads, bookings, invoices and registrations per day"
              >
                <div className="h-52 sm:h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={trend} margin={cl.margin}>
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke="var(--border)"
                        vertical={false}
                      />
                      <XAxis
                        dataKey="date"
                        tick={cl.tick}
                        minTickGap={12}
                      />
                      <YAxis
                        tick={cl.tick}
                        allowDecimals={false}
                      />
                      <Tooltip contentStyle={TOOLTIP_STYLE} />
                      <Legend wrapperStyle={cl.legend.wrapperStyle} />
                      <Line
                        type="monotone"
                        dataKey="leads"
                        stroke={chartColor(3)}
                        strokeWidth={2}
                        dot={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="bookings"
                        stroke={chartColor(0)}
                        strokeWidth={2}
                        dot={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="invoices"
                        stroke={chartColor(1)}
                        strokeWidth={2}
                        dot={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="registrations"
                        stroke={chartColor(2)}
                        strokeWidth={2}
                        dot={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </ChartCard>

              <ChartCard
                title="Executive-wise retail"
                subtitle="Top 15 executives by units invoiced"
              >
                <div className="h-52 sm:h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={byExec}
                      layout="vertical"
                      margin={cl.verticalMargin}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke="var(--border)"
                        horizontal={false}
                      />
                      <XAxis
                        type="number"
                        tick={cl.tick}
                        allowDecimals={false}
                      />
                      <YAxis
                        type="category"
                        dataKey="name"
                        tick={cl.tick}
                        width={cl.catWidth}
                        tickFormatter={cl.truncate()}
                      />
                      <Tooltip
                        cursor={{ fill: "var(--muted)", opacity: 0.35 }}
                        contentStyle={TOOLTIP_STYLE}
                      />
                      <Bar dataKey="units" radius={[0, 6, 6, 0]}>
                        {byExec.map((_, i) => (
                          <Cell key={i} fill={chartColor(i + 1)} />
                        ))}
                        <LabelList
                          dataKey="units"
                          position="right"
                          style={CHART_LABEL_STYLE}
                          formatter={hideZero}
                        />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </ChartCard>

              <ChartCard title="Model-wise retail" subtitle="Top 15 models invoiced">
                <div className="h-52 sm:h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={byModel}
                      layout="vertical"
                      margin={cl.verticalMargin}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke="var(--border)"
                        horizontal={false}
                      />
                      <XAxis
                        type="number"
                        tick={cl.tick}
                        allowDecimals={false}
                      />
                      <YAxis
                        type="category"
                        dataKey="name"
                        tick={cl.tick}
                        width={cl.catWidth}
                        tickFormatter={cl.truncate()}
                      />
                      <Tooltip
                        cursor={{ fill: "var(--muted)", opacity: 0.35 }}
                        contentStyle={TOOLTIP_STYLE}
                      />
                      <Bar dataKey="units" radius={[0, 6, 6, 0]}>
                        {byModel.map((_, i) => (
                          <Cell key={i} fill={chartColor(i + 4)} />
                        ))}
                        <LabelList
                          dataKey="units"
                          position="right"
                          style={CHART_LABEL_STYLE}
                          formatter={hideZero}
                        />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </ChartCard>

              {!branch && (
                <ChartCard
                  title="Branch-wise retail"
                  subtitle="Units credited to the sales executive's branch"
                >
                  <div className="h-52 sm:h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={byBranch}
                        margin={cl.margin}
                      >
                        <CartesianGrid
                          strokeDasharray="3 3"
                          stroke="var(--border)"
                          vertical={false}
                        />
                        <XAxis
                          dataKey="name"
                          tick={cl.tick}
                          {...cl.xAxisCategory}
                          tickFormatter={cl.truncate(8)}
                        />
                        <YAxis
                          tick={cl.tick}
                          allowDecimals={false}
                        />
                        <Tooltip
                          cursor={{ fill: "var(--muted)", opacity: 0.35 }}
                          contentStyle={TOOLTIP_STYLE}
                        />
                        <Bar dataKey="units" radius={[6, 6, 0, 0]}>
                          {byBranch.map((_, i) => (
                            <Cell key={i} fill={chartColor(i + 2)} />
                          ))}
                          <LabelList
                            dataKey="units"
                            position="top"
                            style={CHART_LABEL_STYLE}
                            formatter={hideZero}
                          />
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </ChartCard>
              )}

              <ChartCard
                title="Pending ageing"
                subtitle="Invoices still waiting for insurance / registration, by days since invoice"
              >
                <div className="h-52 sm:h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={pendingAgeing}
                      margin={cl.margin}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke="var(--border)"
                        vertical={false}
                      />
                      <XAxis
                        dataKey="name"
                        tick={cl.tick}
                        interval={0}
                      />
                      <YAxis
                        tick={cl.tick}
                        allowDecimals={false}
                      />
                      <Tooltip
                        cursor={{ fill: "var(--muted)", opacity: 0.35 }}
                        contentStyle={TOOLTIP_STYLE}
                      />
                      <Legend wrapperStyle={cl.legend.wrapperStyle} />
                      <Bar
                        dataKey="insurance"
                        name="Insurance pending"
                        radius={[6, 6, 0, 0]}
                        fill={chartColor(2)}
                      >
                        <LabelList
                          dataKey="insurance"
                          position="top"
                          style={CHART_LABEL_STYLE}
                          formatter={hideZero}
                        />
                      </Bar>
                      <Bar
                        dataKey="registration"
                        name="Registration pending"
                        radius={[6, 6, 0, 0]}
                        fill={chartColor(0)}
                      >
                        <LabelList
                          dataKey="registration"
                          position="top"
                          style={CHART_LABEL_STYLE}
                          formatter={hideZero}
                        />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </ChartCard>

              <ChartCard title="Purchase type mix" subtitle="Cash vs finance split of retails">
                <div className="h-52 sm:h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={byPurchaseType}
                      margin={cl.margin}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke="var(--border)"
                        vertical={false}
                      />
                      <XAxis
                        dataKey="name"
                        tick={cl.tick}
                        interval={0}
                        height={40}
                        angle={-15}
                        textAnchor="end"
                      />
                      <YAxis
                        tick={cl.tick}
                        allowDecimals={false}
                      />
                      <Tooltip
                        cursor={{ fill: "var(--muted)", opacity: 0.35 }}
                        contentStyle={TOOLTIP_STYLE}
                      />
                      <Bar dataKey="units" radius={[6, 6, 0, 0]}>
                        {byPurchaseType.map((_, i) => (
                          <Cell key={i} fill={chartColor(i + 3)} />
                        ))}
                        <LabelList
                          dataKey="units"
                          position="top"
                          style={CHART_LABEL_STYLE}
                          formatter={hideZero}
                        />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </ChartCard>

              <ChartCard
                title="Finance company split"
                subtitle="Retails per financier · finance retails only"
              >
                {byFinancier.length === 0 ? (
                  <div className="h-64 flex items-center justify-center text-sm text-muted-foreground">
                    No financed retails in this selection.
                  </div>
                ) : (
                  <div className="h-52 sm:h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={byFinancier}
                        layout="vertical"
                        margin={cl.verticalMargin}
                      >
                        <CartesianGrid
                          strokeDasharray="3 3"
                          stroke="var(--border)"
                          horizontal={false}
                        />
                        <XAxis
                          type="number"
                          tick={cl.tick}
                          allowDecimals={false}
                        />
                        <YAxis
                          type="category"
                          dataKey="name"
                          tick={cl.tick}
                          width={cl.catWidth}
                          tickFormatter={cl.truncate()}
                        />
                        <Tooltip
                          cursor={{ fill: "var(--muted)", opacity: 0.35 }}
                          contentStyle={TOOLTIP_STYLE}
                        />
                        <Bar dataKey="units" radius={[0, 6, 6, 0]}>
                          {byFinancier.map((_, i) => (
                            <Cell key={i} fill={chartColor(i + 5)} />
                          ))}
                          <LabelList
                            dataKey="units"
                            position="right"
                            style={CHART_LABEL_STYLE}
                            formatter={hideZero}
                          />
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </ChartCard>

              <ChartCard
                title="Credit status"
                subtitle="Financed retails with credit confirmed vs not"
              >
                {byCredit.length === 0 ? (
                  <div className="h-64 flex items-center justify-center text-sm text-muted-foreground">
                    No financed retails in this selection.
                  </div>
                ) : (
                  <div className="h-52 sm:h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={byCredit}
                        margin={cl.margin}
                      >
                        <CartesianGrid
                          strokeDasharray="3 3"
                          stroke="var(--border)"
                          vertical={false}
                        />
                        <XAxis
                          dataKey="name"
                          tick={cl.tick}
                          interval={0}
                        />
                        <YAxis
                          tick={cl.tick}
                          allowDecimals={false}
                        />
                        <Tooltip
                          cursor={{ fill: "var(--muted)", opacity: 0.35 }}
                          contentStyle={TOOLTIP_STYLE}
                        />
                        <Bar dataKey="units" radius={[6, 6, 0, 0]}>
                          {byCredit.map((_, i) => (
                            <Cell key={i} fill={chartColor(i + 1)} />
                          ))}
                          <LabelList
                            dataKey="units"
                            position="top"
                            style={CHART_LABEL_STYLE}
                            formatter={hideZero}
                          />
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </ChartCard>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
