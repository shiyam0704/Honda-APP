import * as XLSX from "xlsx";
import { addMonths, format, parseISO } from "date-fns";
import { insertOne, pagedSelect, selectMany, unwrap, updateById } from "@/services/database";
import { isCancelledStatus, isLiveInvoice } from "@/lib/record-status";
import { normalizeRegistrationStatus } from "@/lib/registration-status";
import { isSold } from "@/lib/stock-fields";
import { currentBusinessDateYmd, DEFAULT_BUSINESS_TZ } from "@/lib/smart-cache";

/* ── Types ────────────────────────────────────────────────────────────────── */

export type ArchiveModuleKey =
  | "sales_registrations"
  | "sales_insurances"
  | "sales_invoices"
  | "sales_allocations"
  | "sales_bookings"
  | "vehicle_units"
  | "lead_enquiries"
  | "tasks"
  | "lead_enquiry_imports"
  | "stock_transfers";

export interface ArchiveModuleDefinition {
  key: ArchiveModuleKey;
  label: string;
  table: ArchiveModuleKey;
  /** Whether the table already has an `archived_at` column in the current deployed schema. */
  hasArchivedAtColumn: boolean;
  eligibilityRule: string;
  neverArchiveRule: string;
}

export const ARCHIVE_MODULES: readonly ArchiveModuleDefinition[] = [
  {
    key: "sales_registrations",
    label: "Completed Registrations",
    table: "sales_registrations",
    hasArchivedAtColumn: true,
    eligibilityRule:
      "Status = Registered and registration_date < 1st of current month (linked to sold invoiced vehicle)",
    neverArchiveRule: "Pending / applied / in-progress RTO registrations",
  },
  {
    key: "sales_insurances",
    label: "Completed Insurance",
    table: "sales_insurances",
    hasArchivedAtColumn: true,
    eligibilityRule: "Active policy linked to an eligible archived completed sale",
    neverArchiveRule: "Invoices pending insurance policy or open active transactions",
  },
  {
    key: "sales_invoices",
    label: "Completed Invoices",
    table: "sales_invoices",
    hasArchivedAtColumn: true,
    eligibilityRule:
      "Live retail invoice with completed registration < 1st of current month & sold vehicle",
    neverArchiveRule: "Draft/pending invoices or invoices awaiting insurance/RTO registration",
  },
  {
    key: "sales_allocations",
    label: "Completed Allocations",
    table: "sales_allocations",
    hasArchivedAtColumn: true,
    eligibilityRule:
      "Invoiced/completed allocation linked to an archived sale, or cancelled allocation < cutoff",
    neverArchiveRule: "Pending allocations and allocated vehicles awaiting fitting or invoicing",
  },
  {
    key: "sales_bookings",
    label: "Completed / Cancelled Bookings",
    table: "sales_bookings",
    hasArchivedAtColumn: true,
    eligibilityRule:
      "Converted booking linked to an archived sale, or cancelled booking < 1st of current month",
    neverArchiveRule:
      "Active / open / pending bookings of any age (e.g., 90+ days pending in Booking Ageing)",
  },
  {
    key: "vehicle_units",
    label: "Sold Vehicle Units",
    table: "vehicle_units",
    hasArchivedAtColumn: true,
    eligibilityRule: "Sold vehicle linked to an eligible completed registered invoice < cutoff",
    neverArchiveRule:
      "Current physical stock, full-fitted unsold stock, unfitted stock, and In-Transit vehicles of any age",
  },
  {
    key: "lead_enquiries",
    label: "Closed Lead Enquiries",
    table: "lead_enquiries",
    hasArchivedAtColumn: false, // Enabled after approving & running 20261211120000_monthly_archive_and_perf_indexes.sql
    eligibilityRule: "Closed enquiries (Invoiced / Lost) with enquiry_date < 1st of current month",
    neverArchiveRule: "Open enquiries, pending follow-ups, and overdue follow-ups of any age",
  },
  {
    key: "tasks",
    label: "Completed Tasks",
    table: "tasks",
    hasArchivedAtColumn: false, // Enabled after approving & running 20261211120000_monthly_archive_and_perf_indexes.sql
    eligibilityRule: "Completed tasks with completed_at < 1st of current month",
    neverArchiveRule: "Pending, open, or in-progress tasks of any age",
  },
  {
    key: "lead_enquiry_imports",
    label: "Historical Upload Logs",
    table: "lead_enquiry_imports",
    hasArchivedAtColumn: false, // Enabled after approving & running 20261211120000_monthly_archive_and_perf_indexes.sql
    eligibilityRule:
      "Import logs created < 1st of current month (always retaining the newest log for freshness)",
    neverArchiveRule: "Current-month upload logs and the most recent successful upload log",
  },
  {
    key: "stock_transfers",
    label: "Historical Stock Movements",
    table: "stock_transfers",
    hasArchivedAtColumn: false, // Enabled after approving & running 20261211120000_monthly_archive_and_perf_indexes.sql
    eligibilityRule: "Completed/received stock transfers with received_at < 1st of current month",
    neverArchiveRule: "Draft, dispatched, or in-transit stock transfers of any age",
  },
] as const;

export interface ArchiveModuleSnapshot {
  key: ArchiveModuleKey;
  label: string;
  hasArchivedAtColumn: boolean;
  activeCount: number;
  protectedActiveCount: number;
  eligibleCount: number;
  archivedCount: number;
  eligibleIds: string[];
  eligibilityRule: string;
  neverArchiveRule: string;
}

export interface ArchiveMonthSummary {
  month: string; // YYYY-MM
  count: number;
  byModule: Partial<Record<ArchiveModuleKey, number>>;
}

export interface ArchiveJobLog {
  id: string;
  createdAt: string;
  action: string;
  status: "succeeded" | "failed" | "dry_run" | "restored";
  summary: string;
  actorEmail: string | null;
  totalAffected: number;
  details: Record<string, unknown> | null;
}

export interface ArchivedRecordView {
  id: string;
  module: ArchiveModuleKey;
  moduleLabel: string;
  reference: string;
  date: string;
  archivedAt: string;
  month: string;
  party: string;
  status: string;
}

export interface ArchiveOverview {
  cutoffDate: string;
  nextScheduledDate: string;
  timezone: string;
  lastSuccessfulArchiveAt: string | null;
  modules: ArchiveModuleSnapshot[];
  monthBreakdown: ArchiveMonthSummary[];
  logs: ArchiveJobLog[];
  archivedRecords: ArchivedRecordView[];
  totalActive: number;
  totalEligible: number;
  totalArchived: number;
}

/* ── Date Helpers (Timezone-Aware) ────────────────────────────────────────── */

/** Returns the 1st of the current month (`YYYY-MM-01`) in the workspace business timezone. */
export function getArchiveCutoffDate(
  timezone: string | null | undefined = DEFAULT_BUSINESS_TZ,
  now = new Date(),
): string {
  const today = currentBusinessDateYmd(timezone, now);
  return `${today.slice(0, 7)}-01`;
}

/** Returns the next scheduled 1st-of-month archive date (`YYYY-MM-01 00:05`) in business timezone. */
export function getNextScheduledArchiveDate(
  timezone: string | null | undefined = DEFAULT_BUSINESS_TZ,
  now = new Date(),
): string {
  const tz = timezone || DEFAULT_BUSINESS_TZ;
  const cutoff = getArchiveCutoffDate(tz, now);
  const nextMonth = format(addMonths(parseISO(cutoff), 1), "yyyy-MM-01");
  return `${nextMonth} 00:05 (${tz})`;
}

/* ── Pure Eligibility Engine (Zero Side Effects — Unit-Testable) ──────────── */

export interface ArchiveDatasetInput {
  cutoffDate: string;
  bookings: {
    id: string;
    number?: string | null;
    booking_date?: string | null;
    customer_name?: string | null;
    vehicle_unit_id?: string | null;
    status?: string | null;
    archived_at?: string | null;
  }[];
  allocations: {
    id: string;
    number?: string | null;
    allocation_date?: string | null;
    booking_id?: string | null;
    vehicle_unit_id?: string | null;
    customer_name?: string | null;
    status?: string | null;
    archived_at?: string | null;
  }[];
  invoices: {
    id: string;
    number?: string | null;
    invoice_date?: string | null;
    booking_id?: string | null;
    allocation_id?: string | null;
    vehicle_unit_id?: string | null;
    customer_name?: string | null;
    status?: string | null;
    archived_at?: string | null;
  }[];
  insurances: {
    id: string;
    number?: string | null;
    policy_number?: string | null;
    insurance_date?: string | null;
    invoice_id?: string | null;
    customer_name?: string | null;
    status?: string | null;
    archived_at?: string | null;
  }[];
  registrations: {
    id: string;
    number?: string | null;
    permanent_reg_no?: string | null;
    registration_date?: string | null;
    invoice_id?: string | null;
    customer_name?: string | null;
    status?: string | null;
    archived_at?: string | null;
  }[];
  units: {
    id: string;
    frame_number?: string | null;
    model_name?: string | null;
    vehicle_status?: string | null;
    received_date?: string | null;
    archived_at?: string | null;
  }[];
  enquiries: {
    id: string;
    enquiry_no?: string | null;
    enquiry_date?: string | null;
    sales_cycle?: string | null;
    archived_at?: string | null;
  }[];
  tasks: {
    id: string;
    title?: string | null;
    status?: string | null;
    completed_at?: string | null;
    archived_at?: string | null;
  }[];
  uploadLogs?: {
    id: string;
    file_name?: string | null;
    created_at?: string | null;
    archived_at?: string | null;
  }[];
  stockTransfers?: {
    id: string;
    number?: string | null;
    status?: string | null;
    received_at?: string | null;
    archived_at?: string | null;
  }[];
}

/**
 * Pure, deterministic eligibility evaluation enforcing EVERY Never-Archive guard:
 * - Never archives open enquiries, pending follow-ups, active/pending bookings,
 *   pending allocations, unsold/physical/in-transit stock, pending invoices/insurance/RTO, or pending tasks.
 * - Matches the exact completed-sale dependency chain in `archive_completed_sales` plus
 *   cancelled bookings/allocations < cutoff, closed lead enquiries < cutoff, and completed tasks < cutoff.
 */
export function evaluateArchiveEligibility(input: ArchiveDatasetInput): {
  modules: ArchiveModuleSnapshot[];
  monthBreakdown: ArchiveMonthSummary[];
  archivedRecords: ArchivedRecordView[];
} {
  const { cutoffDate } = input;
  const unitsById = new Map(input.units.map((u) => [u.id, u]));

  // 1. Identify completed, registered, sold invoices strictly before cutoff
  const eligibleInvoiceIds = new Set<string>();
  const eligibleRegIds = new Set<string>();
  const eligibleUnitIds = new Set<string>();
  const eligibleBookingIds = new Set<string>();
  const eligibleAllocIds = new Set<string>();
  const eligibleInsIds = new Set<string>();

  const regsByInvoice = new Map<string, ArchiveDatasetInput["registrations"]>();
  for (const r of input.registrations) {
    if (!r.invoice_id) continue;
    const list = regsByInvoice.get(r.invoice_id) ?? [];
    list.push(r);
    regsByInvoice.set(r.invoice_id, list);
  }

  for (const inv of input.invoices) {
    if (inv.archived_at) continue;
    if (!isLiveInvoice(inv.status)) continue;
    const unit = inv.vehicle_unit_id ? unitsById.get(inv.vehicle_unit_id) : undefined;
    // Strict guard: NEVER archive if vehicle is not sold
    if (!unit || !isSold(unit.vehicle_status)) continue;
    const linkedRegs = regsByInvoice.get(inv.id) ?? [];
    const completedReg = linkedRegs.find(
      (r) =>
        !r.archived_at &&
        normalizeRegistrationStatus(r.status) === "registered" &&
        !!r.registration_date &&
        r.registration_date.slice(0, 10) < cutoffDate,
    );
    if (!completedReg) continue;

    eligibleInvoiceIds.add(inv.id);
    for (const r of linkedRegs) {
      if (!r.archived_at) eligibleRegIds.add(r.id);
    }
    if (!unit.archived_at) eligibleUnitIds.add(unit.id);
    if (inv.allocation_id) eligibleAllocIds.add(inv.allocation_id);
    if (inv.booking_id) eligibleBookingIds.add(inv.booking_id);
  }

  // Cascade to linked insurances, allocations, and bookings for eligible completed sales
  const eligibleOrArchivedInvoiceIds = new Set<string>([
    ...eligibleInvoiceIds,
    ...input.invoices.filter((i) => !!i.archived_at).map((i) => i.id),
  ]);
  const eligibleOrArchivedUnitIds = new Set<string>([
    ...eligibleUnitIds,
    ...input.units.filter((u) => !!u.archived_at).map((u) => u.id),
  ]);

  for (const ins of input.insurances) {
    if (ins.archived_at) continue;
    if (
      ins.invoice_id &&
      eligibleOrArchivedInvoiceIds.has(ins.invoice_id) &&
      !isCancelledStatus(ins.status)
    ) {
      eligibleInsIds.add(ins.id);
    }
  }

  for (const al of input.allocations) {
    if (al.archived_at) continue;
    const d = (al.allocation_date ?? "").slice(0, 10);
    if (eligibleAllocIds.has(al.id)) {
      if (al.booking_id) eligibleBookingIds.add(al.booking_id);
      continue;
    }
    if (al.vehicle_unit_id && eligibleOrArchivedUnitIds.has(al.vehicle_unit_id)) {
      const s = (al.status ?? "").trim().toLowerCase();
      if (s === "invoiced" || s === "completed") {
        eligibleAllocIds.add(al.id);
        if (al.booking_id) eligibleBookingIds.add(al.booking_id);
        continue;
      }
    }
    // Cancelled allocations from previous months are also eligible
    if (isCancelledStatus(al.status) && d && d < cutoffDate) {
      eligibleAllocIds.add(al.id);
    }
  }

  const finalEligibleAllocIds = new Set(
    input.allocations.filter((a) => !a.archived_at && eligibleAllocIds.has(a.id)).map((a) => a.id),
  );

  for (const bk of input.bookings) {
    if (bk.archived_at) continue;
    const d = (bk.booking_date ?? "").slice(0, 10);
    // Cancelled bookings strictly before cutoff are eligible
    if (isCancelledStatus(bk.status) && d && d < cutoffDate) {
      eligibleBookingIds.add(bk.id);
      continue;
    }
    // Converted bookings linked to an eligible/archived sold vehicle
    if (
      bk.vehicle_unit_id &&
      eligibleOrArchivedUnitIds.has(bk.vehicle_unit_id) &&
      (bk.status ?? "").trim().toLowerCase() === "converted"
    ) {
      eligibleBookingIds.add(bk.id);
    }
  }

  const finalEligibleBookingIds = new Set(
    input.bookings.filter((b) => !b.archived_at && eligibleBookingIds.has(b.id)).map((b) => b.id),
  );

  // Closed Lead Enquiries < cutoff (NEVER open enquiries!)
  const eligibleEnquiryIds = input.enquiries
    .filter((e) => {
      if (e.archived_at) return false;
      const cycle = (e.sales_cycle ?? "enquiry").trim().toLowerCase();
      if (cycle !== "invoiced" && cycle !== "lost") return false;
      const d = (e.enquiry_date ?? "").slice(0, 10);
      return !!d && d < cutoffDate;
    })
    .map((e) => e.id);

  // Completed Tasks < cutoff (NEVER pending/open tasks!)
  const eligibleTaskIds = input.tasks
    .filter((t) => {
      if (t.archived_at) return false;
      const s = (t.status ?? "").trim().toLowerCase();
      if (s !== "done" && s !== "completed") return false;
      const d = (t.completed_at ?? "").slice(0, 10);
      return !!d && d < cutoffDate;
    })
    .map((t) => t.id);

  // Historical Upload Logs < cutoff (always keep the newest upload log active for freshness indicator!)
  const uploadLogs = input.uploadLogs ?? [];
  const newestUploadId =
    uploadLogs.slice().sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? ""))[0]
      ?.id ?? null;
  const eligibleUploadLogIds = uploadLogs
    .filter((u) => {
      if (u.archived_at || u.id === newestUploadId) return false;
      const d = (u.created_at ?? "").slice(0, 10);
      return !!d && d < cutoffDate;
    })
    .map((u) => u.id);

  // Historical Stock Movements (only received/completed transfers < cutoff; NEVER draft/dispatched/in-transit!)
  const stockTransfers = input.stockTransfers ?? [];
  const eligibleTransferIds = stockTransfers
    .filter((st) => {
      if (st.archived_at) return false;
      const s = (st.status ?? "").trim().toLowerCase();
      if (s !== "received" && s !== "completed") return false;
      const d = (st.received_at ?? "").slice(0, 10);
      return !!d && d < cutoffDate;
    })
    .map((st) => st.id);

  const makeSnap = (
    key: ArchiveModuleKey,
    totalRows: { archived_at?: string | null }[],
    eligibleIds: string[],
  ): ArchiveModuleSnapshot => {
    const def = ARCHIVE_MODULES.find((m) => m.key === key)!;
    const archivedCount = totalRows.filter((r) => !!r.archived_at).length;
    const activeCount = totalRows.length - archivedCount;
    return {
      key,
      label: def.label,
      hasArchivedAtColumn: def.hasArchivedAtColumn,
      activeCount,
      protectedActiveCount: Math.max(0, activeCount - eligibleIds.length),
      eligibleCount: eligibleIds.length,
      archivedCount,
      eligibleIds,
      eligibilityRule: def.eligibilityRule,
      neverArchiveRule: def.neverArchiveRule,
    };
  };

  const modules: ArchiveModuleSnapshot[] = [
    makeSnap("sales_registrations", input.registrations, Array.from(eligibleRegIds)),
    makeSnap("sales_insurances", input.insurances, Array.from(eligibleInsIds)),
    makeSnap("sales_invoices", input.invoices, Array.from(eligibleInvoiceIds)),
    makeSnap("sales_allocations", input.allocations, Array.from(finalEligibleAllocIds)),
    makeSnap("sales_bookings", input.bookings, Array.from(finalEligibleBookingIds)),
    makeSnap("vehicle_units", input.units, Array.from(eligibleUnitIds)),
    makeSnap("lead_enquiries", input.enquiries, eligibleEnquiryIds),
    makeSnap("tasks", input.tasks, eligibleTaskIds),
    makeSnap("lead_enquiry_imports", uploadLogs, eligibleUploadLogIds),
    makeSnap("stock_transfers", stockTransfers, eligibleTransferIds),
  ];

  // Collect all archived records + month-wise breakdown
  const archivedRecords: ArchivedRecordView[] = [];
  const monthMap = new Map<string, ArchiveMonthSummary>();

  const pushArchived = (rec: ArchivedRecordView) => {
    archivedRecords.push(rec);
    const cur = monthMap.get(rec.month) ?? { month: rec.month, count: 0, byModule: {} };
    cur.count += 1;
    cur.byModule[rec.module] = (cur.byModule[rec.module] ?? 0) + 1;
    monthMap.set(rec.month, cur);
  };

  for (const r of input.registrations) {
    if (!r.archived_at) continue;
    const d = (r.registration_date ?? r.archived_at).slice(0, 10);
    pushArchived({
      id: r.id,
      module: "sales_registrations",
      moduleLabel: "Completed Registrations",
      reference: r.permanent_reg_no ?? r.number ?? r.id.slice(0, 8),
      date: d,
      archivedAt: r.archived_at,
      month: d.slice(0, 7),
      party: r.customer_name ?? "—",
      status: r.status ?? "registered",
    });
  }
  for (const s of input.insurances) {
    if (!s.archived_at) continue;
    const d = (s.insurance_date ?? s.archived_at).slice(0, 10);
    pushArchived({
      id: s.id,
      module: "sales_insurances",
      moduleLabel: "Completed Insurance",
      reference: s.policy_number ?? s.number ?? s.id.slice(0, 8),
      date: d,
      archivedAt: s.archived_at,
      month: d.slice(0, 7),
      party: s.customer_name ?? "—",
      status: s.status ?? "active",
    });
  }
  for (const i of input.invoices) {
    if (!i.archived_at) continue;
    const d = (i.invoice_date ?? i.archived_at).slice(0, 10);
    pushArchived({
      id: i.id,
      module: "sales_invoices",
      moduleLabel: "Completed Invoices",
      reference: i.number ?? i.id.slice(0, 8),
      date: d,
      archivedAt: i.archived_at,
      month: d.slice(0, 7),
      party: i.customer_name ?? "—",
      status: i.status ?? "invoiced",
    });
  }
  for (const a of input.allocations) {
    if (!a.archived_at) continue;
    const d = (a.allocation_date ?? a.archived_at).slice(0, 10);
    pushArchived({
      id: a.id,
      module: "sales_allocations",
      moduleLabel: "Completed Allocations",
      reference: a.number ?? a.id.slice(0, 8),
      date: d,
      archivedAt: a.archived_at,
      month: d.slice(0, 7),
      party: a.customer_name ?? "—",
      status: a.status ?? "invoiced",
    });
  }
  for (const b of input.bookings) {
    if (!b.archived_at) continue;
    const d = (b.booking_date ?? b.archived_at).slice(0, 10);
    pushArchived({
      id: b.id,
      module: "sales_bookings",
      moduleLabel: "Completed / Cancelled Bookings",
      reference: b.number ?? b.id.slice(0, 8),
      date: d,
      archivedAt: b.archived_at,
      month: d.slice(0, 7),
      party: b.customer_name ?? "—",
      status: b.status ?? "converted",
    });
  }
  for (const u of input.units) {
    if (!u.archived_at) continue;
    const d = (u.received_date ?? u.archived_at).slice(0, 10);
    pushArchived({
      id: u.id,
      module: "vehicle_units",
      moduleLabel: "Sold Vehicle Units",
      reference: u.frame_number ?? u.id.slice(0, 8),
      date: d,
      archivedAt: u.archived_at,
      month: d.slice(0, 7),
      party: u.model_name ?? "—",
      status: u.vehicle_status ?? "sold",
    });
  }

  archivedRecords.sort((a, b) => b.archivedAt.localeCompare(a.archivedAt));
  const monthBreakdown = Array.from(monthMap.values()).sort((a, b) =>
    b.month.localeCompare(a.month),
  );

  return { modules, monthBreakdown, archivedRecords };
}

/* ── Live Supabase Queries & Safe Idempotent Execution ────────────────────── */

export async function fetchArchiveOverview(
  wsId: string,
  timezone: string | null | undefined = DEFAULT_BUSINESS_TZ,
): Promise<ArchiveOverview> {
  const tz = timezone || DEFAULT_BUSINESS_TZ;
  const cutoffDate = getArchiveCutoffDate(tz);
  const nextScheduledDate = getNextScheduledArchiveDate(tz);

  const [
    bookings,
    allocations,
    invoices,
    insurances,
    registrations,
    units,
    enquiries,
    tasks,
    uploadLogs,
    stockTransfers,
    logsRes,
  ] = await Promise.all([
    pagedSelect<ArchiveDatasetInput["bookings"][number]>({
      table: "sales_bookings",
      columns: "id, number, booking_date, customer_name, vehicle_unit_id, status, archived_at",
      filters: [{ op: "eq", column: "workspace_id", value: wsId }],
      orderBy: { column: "id", ascending: true },
      label: "archive:bookings",
    }).then(unwrap),
    pagedSelect<ArchiveDatasetInput["allocations"][number]>({
      table: "sales_allocations",
      columns:
        "id, number, allocation_date, booking_id, vehicle_unit_id, customer_name, status, archived_at",
      filters: [{ op: "eq", column: "workspace_id", value: wsId }],
      orderBy: { column: "id", ascending: true },
      label: "archive:allocations",
    }).then(unwrap),
    pagedSelect<ArchiveDatasetInput["invoices"][number]>({
      table: "sales_invoices",
      columns:
        "id, number, invoice_date, booking_id, allocation_id, vehicle_unit_id, customer_name, status, archived_at",
      filters: [{ op: "eq", column: "workspace_id", value: wsId }],
      orderBy: { column: "id", ascending: true },
      label: "archive:invoices",
    }).then(unwrap),
    pagedSelect<ArchiveDatasetInput["insurances"][number]>({
      table: "sales_insurances",
      columns:
        "id, number, policy_number, insurance_date, invoice_id, customer_name, status, archived_at",
      filters: [{ op: "eq", column: "workspace_id", value: wsId }],
      orderBy: { column: "id", ascending: true },
      label: "archive:insurances",
    }).then(unwrap),
    pagedSelect<ArchiveDatasetInput["registrations"][number]>({
      table: "sales_registrations",
      columns:
        "id, number, permanent_reg_no, registration_date, invoice_id, customer_name, status, archived_at",
      filters: [{ op: "eq", column: "workspace_id", value: wsId }],
      orderBy: { column: "id", ascending: true },
      label: "archive:registrations",
    }).then(unwrap),
    pagedSelect<ArchiveDatasetInput["units"][number]>({
      table: "vehicle_units",
      columns: "id, frame_number, model_name, vehicle_status, received_date, archived_at",
      filters: [{ op: "eq", column: "workspace_id", value: wsId }],
      orderBy: { column: "id", ascending: true },
      label: "archive:units",
    }).then(unwrap),
    pagedSelect<ArchiveDatasetInput["enquiries"][number]>({
      table: "lead_enquiries",
      columns: "id, enquiry_no, enquiry_date, sales_cycle",
      filters: [{ op: "eq", column: "workspace_id", value: wsId }],
      orderBy: { column: "id", ascending: true },
      label: "archive:enquiries",
    }).then(unwrap),
    pagedSelect<ArchiveDatasetInput["tasks"][number]>({
      table: "tasks",
      columns: "id, title, status, completed_at",
      filters: [{ op: "eq", column: "workspace_id", value: wsId }],
      orderBy: { column: "id", ascending: true },
      label: "archive:tasks",
    }).then(unwrap),
    pagedSelect<NonNullable<ArchiveDatasetInput["uploadLogs"]>[number]>({
      table: "lead_enquiry_imports",
      columns: "id, file_name, created_at",
      filters: [{ op: "eq", column: "workspace_id", value: wsId }],
      orderBy: { column: "id", ascending: true },
      label: "archive:upload-logs",
    }).then(unwrap),
    pagedSelect<NonNullable<ArchiveDatasetInput["stockTransfers"]>[number]>({
      table: "stock_transfers",
      columns: "id, number, status, received_at",
      filters: [{ op: "eq", column: "workspace_id", value: wsId }],
      orderBy: { column: "id", ascending: true },
      label: "archive:stock-transfers",
    }).then(unwrap),
    selectMany<{
      id: string;
      action: string;
      actor_email: string | null;
      summary: string | null;
      after_data: Record<string, unknown> | null;
      created_at: string;
    }>({
      table: "audit_events",
      columns: "id, action, actor_email, summary, after_data, created_at",
      filters: [
        { op: "eq", column: "workspace_id", value: wsId },
        { op: "eq", column: "entity_type", value: "monthly_archive" },
      ],
      orderBy: { column: "created_at", ascending: false },
      limit: 30,
    }),
  ]);

  const { modules, monthBreakdown, archivedRecords } = evaluateArchiveEligibility({
    cutoffDate,
    bookings,
    allocations,
    invoices,
    insurances,
    registrations,
    units,
    enquiries,
    tasks,
    uploadLogs,
    stockTransfers,
  });

  const logs: ArchiveJobLog[] = (logsRes.data ?? []).map((ev) => {
    const statusRaw = String(ev.after_data?.status ?? "");
    const status: ArchiveJobLog["status"] =
      statusRaw === "failed"
        ? "failed"
        : statusRaw === "dry_run"
          ? "dry_run"
          : ev.action === "archive_restore"
            ? "restored"
            : "succeeded";
    return {
      id: ev.id,
      createdAt: ev.created_at,
      action: ev.action,
      status,
      summary: ev.summary ?? ev.action,
      actorEmail: ev.actor_email,
      totalAffected: Number(ev.after_data?.totalAffected ?? 0),
      details: ev.after_data,
    };
  });

  const latestFromLogs = logs.find((l) => l.status === "succeeded")?.createdAt ?? null;
  const latestFromRows = archivedRecords[0]?.archivedAt ?? null;
  const lastSuccessfulArchiveAt =
    latestFromLogs && latestFromRows
      ? latestFromLogs > latestFromRows
        ? latestFromLogs
        : latestFromRows
      : (latestFromLogs ?? latestFromRows);

  return {
    cutoffDate,
    nextScheduledDate,
    timezone: tz,
    lastSuccessfulArchiveAt,
    modules,
    monthBreakdown,
    logs,
    archivedRecords,
    totalActive: modules.reduce((s, m) => s + m.activeCount, 0),
    totalEligible: modules.reduce((s, m) => s + (m.hasArchivedAtColumn ? m.eligibleCount : 0), 0),
    totalArchived: modules.reduce((s, m) => s + m.archivedCount, 0),
  };
}

export interface ArchiveExecutionResult {
  dryRun: boolean;
  status: "succeeded" | "failed" | "dry_run";
  totalAffected: number;
  byModule: Record<string, number>;
  failures: { module: string; id: string; reason: string }[];
}

/**
 * Executes a dry-run validation OR live idempotent in-place archive (`archived_at = now()`)
 * across eligible completed records from previous months, logging the job in `audit_events`.
 */
export async function executeMonthlyArchive(opts: {
  workspaceId: string;
  actorId?: string | null;
  actorEmail?: string | null;
  overview: ArchiveOverview;
  dryRun: boolean;
  onProgress?: (p: { done: number; total: number; moduleLabel: string }) => void;
}): Promise<ArchiveExecutionResult> {
  const { workspaceId, actorId, actorEmail, overview, dryRun, onProgress } = opts;
  const archivedAt = new Date().toISOString();
  const byModule: Record<string, number> = {};
  const failures: { module: string; id: string; reason: string }[] = [];
  let totalAffected = 0;

  // Dependency order: registrations -> insurances -> invoices -> allocations -> bookings -> vehicle_units
  const actionableModules = overview.modules.filter(
    (m) => m.hasArchivedAtColumn && m.eligibleIds.length > 0,
  );
  const grandTotal = actionableModules.reduce((s, m) => s + m.eligibleIds.length, 0);

  if (dryRun) {
    for (const m of actionableModules) {
      byModule[m.key] = m.eligibleIds.length;
      totalAffected += m.eligibleIds.length;
    }
    await insertOne({
      table: "audit_events",
      values: {
        workspace_id: workspaceId,
        entity_type: "monthly_archive",
        entity_id: workspaceId,
        action: "archive_dry_run",
        actor_id: actorId ?? null,
        actor_email: actorEmail ?? null,
        summary: `Dry-run validated ${totalAffected} eligible completed record(s) before ${overview.cutoffDate}`,
        after_data: { status: "dry_run", cutoffDate: overview.cutoffDate, totalAffected, byModule },
      },
    });
    return { dryRun: true, status: "dry_run", totalAffected, byModule, failures };
  }

  let processed = 0;
  for (const mod of actionableModules) {
    let modUpdated = 0;
    for (let i = 0; i < mod.eligibleIds.length; i += 20) {
      const batch = mod.eligibleIds.slice(i, i + 20);
      const results = await Promise.all(
        batch.map(async (id) => {
          const res = await updateById({
            table: mod.key,
            id,
            workspaceId,
            patch: { archived_at: archivedAt },
          });
          return res.ok
            ? null
            : { module: mod.label, id, reason: res.error?.message ?? "Update failed" };
        }),
      );
      for (const fail of results) {
        if (fail) failures.push(fail);
        else modUpdated += 1;
      }
      processed += batch.length;
      onProgress?.({ done: processed, total: grandTotal, moduleLabel: mod.label });
    }
    byModule[mod.key] = modUpdated;
    totalAffected += modUpdated;
  }

  const status: "succeeded" | "failed" = failures.length > 0 ? "failed" : "succeeded";
  await insertOne({
    table: "audit_events",
    values: {
      workspace_id: workspaceId,
      entity_type: "monthly_archive",
      entity_id: workspaceId,
      action: status === "succeeded" ? "archive_run" : "archive_failed",
      actor_id: actorId ?? null,
      actor_email: actorEmail ?? null,
      summary:
        status === "succeeded"
          ? `Archived ${totalAffected} completed record(s) prior to ${overview.cutoffDate}`
          : `Archived ${totalAffected} record(s) with ${failures.length} failure(s) — safe to retry`,
      after_data: {
        status,
        cutoffDate: overview.cutoffDate,
        totalAffected,
        byModule,
        failureCount: failures.length,
        firstFailure: failures[0] ?? null,
      },
    },
  });

  return { dryRun: false, status, totalAffected, byModule, failures };
}

/** Restores archived records back to active status (`archived_at = null`) and logs an audit event. */
export async function restoreArchivedRecords(opts: {
  workspaceId: string;
  actorId?: string | null;
  actorEmail?: string | null;
  moduleKey: ArchiveModuleKey;
  ids: string[];
}): Promise<{ restored: number; failed: number }> {
  const { workspaceId, actorId, actorEmail, moduleKey, ids } = opts;
  let restored = 0;
  let failed = 0;
  for (let i = 0; i < ids.length; i += 20) {
    const chunk = ids.slice(i, i + 20);
    const results = await Promise.all(
      chunk.map((id) =>
        updateById({
          table: moduleKey,
          id,
          workspaceId,
          patch: { archived_at: null },
        }),
      ),
    );
    for (const r of results) {
      if (r.ok) restored++;
      else failed++;
    }
  }
  await insertOne({
    table: "audit_events",
    values: {
      workspace_id: workspaceId,
      entity_type: "monthly_archive",
      entity_id: workspaceId,
      action: "archive_restore",
      actor_id: actorId ?? null,
      actor_email: actorEmail ?? null,
      summary: `Restored ${restored} archived record(s) in ${moduleKey}`,
      after_data: { status: "restored", moduleKey, totalAffected: restored, failed },
    },
  });
  return { restored, failed };
}

export function exportArchivedRecordsToExcel(
  records: ArchivedRecordView[],
  workspaceSlug?: string,
): void {
  const wb = XLSX.utils.book_new();
  const rows = records.map((r) => ({
    Module: r.moduleLabel,
    Reference: r.reference,
    "Record Date": r.date,
    Month: r.month,
    "Customer / Model": r.party,
    Status: r.status,
    "Archived At": r.archivedAt.slice(0, 19).replace("T", " "),
    "Record ID": r.id,
  }));
  const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ Message: "No archived records" }]);
  XLSX.utils.book_append_sheet(wb, ws, "Archived Records");
  const stamp = format(new Date(), "yyyy-MM-dd");
  const prefix = workspaceSlug ? `${workspaceSlug}-` : "";
  XLSX.writeFile(wb, `${prefix}archived-records-${stamp}.xlsx`);
}
