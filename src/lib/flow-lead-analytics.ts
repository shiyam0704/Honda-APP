import * as XLSX from "xlsx";
import { differenceInCalendarDays, parseISO } from "date-fns";
import { fmtPct, resolveRange, ymd, type DateRange } from "@/lib/dashboard";
import { FUP_BUCKETS, type FupBucket } from "@/components/sales/FollowUpBreakdown";
import { STAGE_LABELS, stageOf } from "@/lib/lead-report";
import { leadDealerBranchOf, leadEmployeeOf } from "@/lib/lead-branch";
import type { EnquiryRow } from "@/lib/lead-enquiries.types";
import { isOwnScope, type Scope } from "@/lib/scope";
import {
  cleanLabel,
  formatLocCode,
  matchesExecFilter,
  matchesPlaceFilters,
  matchesProductFilters,
  normText,
  safePct,
  type FlowFilters,
  type FlowLookups,
} from "@/lib/flow-dashboard";

/* ── Types ────────────────────────────────────────────────────────────────── */

export { FUP_BUCKETS, type FupBucket };

export const FUP_BUCKET_LABELS: Record<FupBucket, string> = {
  "0": "0 Follow-ups",
  "1": "1 Follow-up",
  "2": "2 Follow-ups",
  "3": "3 Follow-ups",
  "4": "4 Follow-ups",
  "5+": "5+ Follow-ups",
};

export interface LeadCountMatrixRow {
  bucket: FupBucket;
  label: string;
  count: number;
  open: number;
  closed: number;
  pct: number;
}

export interface LeadDisciplineMetrics {
  asOfDate: string;
  totalEnquiries: number;
  openEnquiries: number;
  closedEnquiries: number;
  overdue: number;
  dueToday: number;
  upcoming: number;
  notTouched7Plus: number;
  totalFollowUps: number;
  averageFollowUps: number;
  noNextFollowUp: number;
}

export interface LeadPivotRow {
  key: string;
  label: string;
  buckets: Record<FupBucket, number>;
  total: number;
  pct: number;
}

export interface LeadPivotMatrix {
  rows: LeadPivotRow[];
  columnTotals: Record<FupBucket, number>;
  grandTotal: number;
}

export interface LeadDrillRecord {
  id: string;
  enquiryNo: string;
  enquiryDate: string;
  customerName: string;
  mobile: string;
  model: string;
  variant: string;
  colour: string;
  source: string;
  status: string;
  salesCycle: string;
  isOpen: boolean;
  executive: string;
  dealer: string;
  branch: string;
  followUpCount: number;
  followUpBucket: FupBucket;
  lastFollowUpDate: string | null;
  nextFollowUpDate: string | null;
  overdueDays: number | null;
  remarks: string;
  isOverdue: boolean;
  isDueToday: boolean;
  isUpcoming: boolean;
  isNotTouched7Plus: boolean;
  hasNoNextFollowUp: boolean;
}

export type LeadDrillFilter =
  | { kind: "all"; label: string }
  | { kind: "open"; label: string }
  | { kind: "closed"; label: string }
  | { kind: "bucket"; bucket: FupBucket; state?: "open" | "closed"; label: string }
  | {
      kind: "discipline";
      metric: "overdue" | "dueToday" | "upcoming" | "notTouched7Plus" | "noNextFollowUp";
      label: string;
    }
  | { kind: "status"; status: string; bucket?: FupBucket; label: string }
  | { kind: "source"; source: string; bucket?: FupBucket; label: string };

export interface LeadAnalyticsResult {
  asOfDate: string;
  totalEnquiries: number;
  openEnquiries: number;
  closedEnquiries: number;
  bookedOrInvoiced: number;
  leadToBookingPct: number | null;
  countMatrix: LeadCountMatrixRow[];
  countMatrixTotal: { count: number; open: number; closed: number; pct: number };
  discipline: LeadDisciplineMetrics;
  byStatus: LeadPivotMatrix;
  bySource: LeadPivotMatrix;
  records: LeadDrillRecord[];
}

/* ── Shared Canonical Leads Rules (Identical to leads.dashboard.tsx) ──────── */

/** Open enquiry rule matching leads.dashboard.tsx line 223 & leads.executive.tsx line 129. */
export function isEnquiryOpen(r: Pick<EnquiryRow, "sales_cycle">): boolean {
  return (r.sales_cycle ?? "enquiry").trim().toLowerCase() === "enquiry";
}

/** Null follow_up_count treated as 0 (matching FollowUpBreakdown.tsx line 27 & leads.dashboard.tsx line 226). */
export function normalizedFollowUpCount(raw: number | null | undefined): number {
  if (raw == null || !Number.isFinite(raw)) return 0;
  return Math.max(0, Math.floor(raw));
}

export function followUpBucketOf(count: number): FupBucket {
  if (count >= 5) return "5+";
  if (count <= 0) return "0";
  return String(count) as FupBucket;
}

/** Dynamic status label from lead_enquiries (uses enquiry_status when populated, else Leads stage label). */
export function enquiryStatusLabel(r: Pick<EnquiryRow, "enquiry_status" | "sales_cycle">): string {
  const explicit = (r.enquiry_status ?? "").trim();
  if (explicit) return explicit;
  return STAGE_LABELS[stageOf(r as EnquiryRow)];
}

/** Matches leads.dashboard.tsx line 203 source normalization. */
export function enquirySourceLabel(r: Pick<EnquiryRow, "enquiry_source">): string {
  return (r.enquiry_source ?? "").trim() || "Unspecified";
}

function emptyBuckets(): Record<FupBucket, number> {
  return { "0": 0, "1": 0, "2": 0, "3": 0, "4": 0, "5+": 0 };
}

function calendarDaysBetween(fromYmd: string | null | undefined, toYmd: string): number | null {
  const d = (fromYmd ?? "").slice(0, 10);
  if (!d || d.length < 10) return null;
  try {
    return differenceInCalendarDays(parseISO(toYmd), parseISO(d));
  } catch {
    return null;
  }
}

export interface ScopedEnquiry {
  row: EnquiryRow;
  dealerId: string | null;
  branchId: string | null;
  employeeId: string | null;
}

/**
 * Filters `lead_enquiries` using the exact same rules as `leads.dashboard.tsx`:
 * - Date filter on `enquiry_date` (skipped when `preset === "all"`).
 * - Dealer / branch resolved via `leadDealerBranchOf(row, leadEmployees)` so executive's branch wins.
 * - Own-scope users see only enquiries assigned to their employee record.
 * - Deduplicates by `id` so no enquiry is ever double-counted.
 */
export function filterFlowEnquiries(
  enquiries: EnquiryRow[],
  lookups: FlowLookups,
  filters: FlowFilters,
  scope?: Scope | null,
  preResolvedRange?: DateRange,
): ScopedEnquiry[] {
  const isAll = filters.preset === "all";
  const range = preResolvedRange ?? resolveRange(filters.preset, filters.from, filters.to);
  const fromYmd = ymd(range.from);
  const toYmd = ymd(range.to);
  const ownScope = isOwnScope(scope);
  const ownEmpId = scope?.employeeId ?? null;

  const seen = new Set<string>();
  const out: ScopedEnquiry[] = [];

  for (const r of enquiries) {
    if (!r.id || seen.has(r.id)) continue;
    seen.add(r.id);

    const d = r.enquiry_date?.slice(0, 10);
    if (!isAll) {
      if (!d || d < fromYmd || d > toYmd) continue;
    }

    const emp = leadEmployeeOf(r, lookups.leadEmployees);
    const { dealerId, branchId } = leadDealerBranchOf(r, lookups.leadEmployees);
    const resolvedEmpId = emp?.id ?? r.dse_employee_id ?? null;

    if (ownScope && ownEmpId && resolvedEmpId !== ownEmpId) continue;
    if (!matchesPlaceFilters(dealerId, branchId, filters)) continue;

    if (
      !matchesProductFilters(
        { model: r.model_name, variant: r.model_variant, colour: r.colour_name },
        filters,
      )
    ) {
      continue;
    }

    if (!matchesExecFilter(resolvedEmpId, r.dse_name, filters, lookups.employeesById)) {
      continue;
    }

    out.push({ row: r, dealerId, branchId, employeeId: resolvedEmpId });
  }

  return out;
}

/* ── Main Lead Analytics Builder ──────────────────────────────────────────── */

export function computeLeadAnalytics(
  enquiries: EnquiryRow[],
  lookups: FlowLookups,
  filters: FlowFilters,
  opts?: { scope?: Scope | null; todayYmd?: string; range?: DateRange },
): LeadAnalyticsResult {
  const todayYmd = opts?.todayYmd ?? ymd(new Date());
  const scoped = filterFlowEnquiries(enquiries, lookups, filters, opts?.scope, opts?.range);

  const countMap = new Map<FupBucket, { count: number; open: number; closed: number }>(
    FUP_BUCKETS.map((b) => [b, { count: 0, open: 0, closed: 0 }]),
  );
  const statusMap = new Map<string, Record<FupBucket, number>>();
  const sourceMap = new Map<string, Record<FupBucket, number>>();

  let openEnquiries = 0;
  let closedEnquiries = 0;
  let bookedOrInvoiced = 0;
  let overdue = 0;
  let dueToday = 0;
  let upcoming = 0;
  let notTouched7Plus = 0;
  let noNextFollowUp = 0;
  let totalFollowUps = 0;

  const records: LeadDrillRecord[] = [];

  for (const { row: r, dealerId, branchId } of scoped) {
    const open = isEnquiryOpen(r);
    if (open) openEnquiries++;
    else closedEnquiries++;

    const st = stageOf(r);
    if (st === "booking" || st === "invoiced") bookedOrInvoiced++;

    const fupCount = normalizedFollowUpCount(r.follow_up_count);
    totalFollowUps += fupCount;
    const bucket = followUpBucketOf(fupCount);

    const bucketEntry = countMap.get(bucket)!;
    bucketEntry.count++;
    if (open) bucketEntry.open++;
    else bucketEntry.closed++;

    const status = enquiryStatusLabel(r);
    const stBuckets = statusMap.get(status) ?? emptyBuckets();
    stBuckets[bucket]++;
    statusMap.set(status, stBuckets);

    const source = enquirySourceLabel(r);
    const srcBuckets = sourceMap.get(source) ?? emptyBuckets();
    srcBuckets[bucket]++;
    sourceMap.set(source, srcBuckets);

    const nextDate = r.next_follow_up_date ? r.next_follow_up_date.slice(0, 10) : null;
    const lastDate = r.last_follow_up_date ? r.last_follow_up_date.slice(0, 10) : null;
    const enqDate = r.enquiry_date ? r.enquiry_date.slice(0, 10) : "";

    let isOverdue = false;
    let isDueToday = false;
    let isUpcoming = false;
    let isNotTouched7Plus = false;
    let hasNoNextFollowUp = false;
    let overdueDays: number | null = null;

    if (open) {
      if (!nextDate) {
        hasNoNextFollowUp = true;
        noNextFollowUp++;
      } else if (nextDate < todayYmd) {
        isOverdue = true;
        overdue++;
        const diff = calendarDaysBetween(nextDate, todayYmd);
        overdueDays = diff != null && diff > 0 ? diff : 1;
      } else if (nextDate === todayYmd) {
        isDueToday = true;
        dueToday++;
      } else {
        isUpcoming = true;
        upcoming++;
      }

      // 7+ calendar days untouched: last_follow_up_date, fallback to enquiry_date if never followed up
      const touchRef = lastDate || enqDate || null;
      const daysSinceTouch = calendarDaysBetween(touchRef, todayYmd);
      if (daysSinceTouch == null || daysSinceTouch >= 7) {
        isNotTouched7Plus = true;
        notTouched7Plus++;
      }
    }

    records.push({
      id: r.id,
      enquiryNo: cleanLabel(r.enquiry_no, r.id.slice(0, 8)),
      enquiryDate: enqDate || "—",
      customerName: cleanLabel(r.customer_name, "Unknown"),
      mobile: cleanLabel(r.mobile, "—"),
      model: cleanLabel(r.model_name, "Unspecified"),
      variant: cleanLabel(r.model_variant, "—"),
      colour: cleanLabel(r.colour_name, "—"),
      source,
      status,
      salesCycle: r.sales_cycle ?? "enquiry",
      isOpen: open,
      executive: cleanLabel(r.dse_name, "Unassigned"),
      dealer: formatLocCode(dealerId, lookups.locationsById, "Unassigned"),
      branch: formatLocCode(branchId, lookups.locationsById, "Unassigned"),
      followUpCount: fupCount,
      followUpBucket: bucket,
      lastFollowUpDate: lastDate,
      nextFollowUpDate: nextDate,
      overdueDays,
      remarks: cleanLabel(r.reason_for_closure, "—"),
      isOverdue,
      isDueToday,
      isUpcoming,
      isNotTouched7Plus,
      hasNoNextFollowUp,
    });
  }

  const totalEnquiries = scoped.length;
  const countMatrix: LeadCountMatrixRow[] = FUP_BUCKETS.map((bucket) => {
    const e = countMap.get(bucket)!;
    return {
      bucket,
      label: FUP_BUCKET_LABELS[bucket],
      count: e.count,
      open: e.open,
      closed: e.closed,
      pct: safePct(e.count, totalEnquiries) ?? 0,
    };
  });

  const buildPivot = (map: Map<string, Record<FupBucket, number>>): LeadPivotMatrix => {
    const columnTotals = emptyBuckets();
    const rows: LeadPivotRow[] = Array.from(map.entries())
      .map(([label, buckets]) => {
        const total = FUP_BUCKETS.reduce((s, b) => s + buckets[b], 0);
        for (const b of FUP_BUCKETS) columnTotals[b] += buckets[b];
        return {
          key: label,
          label,
          buckets,
          total,
          pct: safePct(total, totalEnquiries) ?? 0,
        };
      })
      .sort((a, b) => b.total - a.total || a.label.localeCompare(b.label));

    return {
      rows,
      columnTotals,
      grandTotal: totalEnquiries,
    };
  };

  return {
    asOfDate: todayYmd,
    totalEnquiries,
    openEnquiries,
    closedEnquiries,
    bookedOrInvoiced,
    leadToBookingPct: safePct(bookedOrInvoiced, totalEnquiries),
    countMatrix,
    countMatrixTotal: {
      count: totalEnquiries,
      open: openEnquiries,
      closed: closedEnquiries,
      pct: totalEnquiries > 0 ? 100 : 0,
    },
    discipline: {
      asOfDate: todayYmd,
      totalEnquiries,
      openEnquiries,
      closedEnquiries,
      overdue,
      dueToday,
      upcoming,
      notTouched7Plus,
      totalFollowUps,
      averageFollowUps: totalEnquiries > 0 ? totalFollowUps / totalEnquiries : 0,
      noNextFollowUp,
    },
    byStatus: buildPivot(statusMap),
    bySource: buildPivot(sourceMap),
    records,
  };
}

/* ── Drill-Down Record Filtering ──────────────────────────────────────────── */

export function filterLeadDrillRecords(
  records: LeadDrillRecord[],
  filter: LeadDrillFilter | null,
  searchTerm: string,
): LeadDrillRecord[] {
  const q = normText(searchTerm);
  return records.filter((r) => {
    if (filter) {
      switch (filter.kind) {
        case "open":
          if (!r.isOpen) return false;
          break;
        case "closed":
          if (r.isOpen) return false;
          break;
        case "bucket":
          if (r.followUpBucket !== filter.bucket) return false;
          if (filter.state === "open" && !r.isOpen) return false;
          if (filter.state === "closed" && r.isOpen) return false;
          break;
        case "discipline":
          if (filter.metric === "overdue" && !r.isOverdue) return false;
          if (filter.metric === "dueToday" && !r.isDueToday) return false;
          if (filter.metric === "upcoming" && !r.isUpcoming) return false;
          if (filter.metric === "notTouched7Plus" && !r.isNotTouched7Plus) return false;
          if (filter.metric === "noNextFollowUp" && !r.hasNoNextFollowUp) return false;
          break;
        case "status":
          if (r.status !== filter.status) return false;
          if (filter.bucket && r.followUpBucket !== filter.bucket) return false;
          break;
        case "source":
          if (r.source !== filter.source) return false;
          if (filter.bucket && r.followUpBucket !== filter.bucket) return false;
          break;
        case "all":
        default:
          break;
      }
    }

    if (!q) return true;
    const hay = [
      r.enquiryNo,
      r.customerName,
      r.mobile,
      r.model,
      r.source,
      r.status,
      r.executive,
      r.dealer,
      r.branch,
      r.remarks,
    ]
      .join(" ")
      .toLowerCase();
    return hay.includes(q);
  });
}

/* ── Excel Exports (Individual Matrices + Multi-Sheet Download All) ───────── */

function countMatrixSheetRows(analytics: LeadAnalyticsResult) {
  return [
    ...analytics.countMatrix.map((r) => ({
      "Follow-up Count": r.label,
      "Enquiry Count": r.count,
      Open: r.open,
      Closed: r.closed,
      Percentage: fmtPct(r.pct),
    })),
    {
      "Follow-up Count": "Total",
      "Enquiry Count": analytics.countMatrixTotal.count,
      Open: analytics.countMatrixTotal.open,
      Closed: analytics.countMatrixTotal.closed,
      Percentage: fmtPct(analytics.countMatrixTotal.pct),
    },
  ];
}

function disciplineSheetRows(analytics: LeadAnalyticsResult) {
  const d = analytics.discipline;
  return [
    {
      Metric: "Reference Date (Current Status)",
      Value: d.asOfDate,
      Basis: "Current app date for selected enquiry period",
    },
    {
      Metric: "Overdue Follow-ups",
      Value: d.overdue,
      Basis: "Open enquiries with next follow-up date before today",
    },
    {
      Metric: "Due Today",
      Value: d.dueToday,
      Basis: "Open enquiries with next follow-up date equal to today",
    },
    {
      Metric: "Upcoming Follow-ups",
      Value: d.upcoming,
      Basis: "Open enquiries with next follow-up date after today",
    },
    {
      Metric: "Not Touched in 7+ Days",
      Value: d.notTouched7Plus,
      Basis: "Open enquiries with last follow-up (or enquiry date) >= 7 calendar days ago",
    },
    {
      Metric: "Average Follow-ups",
      Value: Number(d.averageFollowUps.toFixed(2)),
      Basis: `${d.totalFollowUps} total follow-ups / ${d.totalEnquiries} filtered enquiries`,
    },
    {
      Metric: "No Next Follow-up Scheduled",
      Value: d.noNextFollowUp,
      Basis: "Open enquiries without next follow-up date",
    },
  ];
}

function pivotSheetRows(pivot: LeadPivotMatrix, primaryHeader: string) {
  const rows = pivot.rows.map((r) => ({
    [primaryHeader]: r.label,
    "0 Follow-ups": r.buckets["0"],
    "1 Follow-up": r.buckets["1"],
    "2 Follow-ups": r.buckets["2"],
    "3 Follow-ups": r.buckets["3"],
    "4 Follow-ups": r.buckets["4"],
    "5+ Follow-ups": r.buckets["5+"],
    Total: r.total,
    Percentage: fmtPct(r.pct),
  }));
  rows.push({
    [primaryHeader]: "Total",
    "0 Follow-ups": pivot.columnTotals["0"],
    "1 Follow-up": pivot.columnTotals["1"],
    "2 Follow-ups": pivot.columnTotals["2"],
    "3 Follow-ups": pivot.columnTotals["3"],
    "4 Follow-ups": pivot.columnTotals["4"],
    "5+ Follow-ups": pivot.columnTotals["5+"],
    Total: pivot.grandTotal,
    Percentage: pivot.grandTotal > 0 ? "100.0%" : "0.0%",
  });
  return rows;
}

function recordsSheetRows(records: LeadDrillRecord[]) {
  if (!records.length) return [{ Message: "No matching enquiry records" }];
  return records.map((r) => ({
    "Enquiry ID": r.enquiryNo,
    "Enquiry Date": r.enquiryDate,
    "Customer Name": r.customerName,
    "Mobile Number": r.mobile,
    Model: r.model,
    "Enquiry Source": r.source,
    "Enquiry Status": r.status,
    "Open / Closed": r.isOpen ? "Open" : "Closed",
    "Assigned Executive": r.executive,
    Dealer: r.dealer,
    Branch: r.branch,
    "Follow-up Count": r.followUpCount,
    "Last Follow-up Date": r.lastFollowUpDate ?? "",
    "Next Follow-up Date": r.nextFollowUpDate ?? "",
    "Overdue Days": r.overdueDays ?? "",
    Remarks: r.remarks === "—" ? "" : r.remarks,
  }));
}

export type LeadExportKind =
  "all" | "count_matrix" | "discipline" | "status_matrix" | "source_matrix" | "records";

export function exportLeadAnalyticsToExcel(
  kind: LeadExportKind,
  analytics: LeadAnalyticsResult,
  filteredRecords: LeadDrillRecord[],
  workspaceSlug?: string,
): void {
  const wb = XLSX.utils.book_new();
  const stamp = ymd(new Date());
  const prefix = workspaceSlug ? `${workspaceSlug}-` : "";

  if (kind === "all") {
    const summary = [
      { Metric: "Total Enquiries", Value: analytics.totalEnquiries },
      { Metric: "Open Enquiries", Value: analytics.openEnquiries },
      { Metric: "Closed Enquiries", Value: analytics.closedEnquiries },
      { Metric: "Overdue Follow-ups", Value: analytics.discipline.overdue },
      {
        Metric: "Average Follow-ups",
        Value: Number(analytics.discipline.averageFollowUps.toFixed(2)),
      },
      { Metric: "As Of Date", Value: analytics.asOfDate },
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summary), "Summary");
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(countMatrixSheetRows(analytics)),
      "Follow-up Count",
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(disciplineSheetRows(analytics)),
      "Follow-up Discipline",
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(pivotSheetRows(analytics.byStatus, "Enquiry Status")),
      "By Status",
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(pivotSheetRows(analytics.bySource, "Enquiry Source")),
      "By Source",
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(recordsSheetRows(filteredRecords)),
      "Enquiries",
    );
    XLSX.writeFile(wb, `${prefix}flow-lead-analytics-all-${stamp}.xlsx`);
    return;
  }

  switch (kind) {
    case "count_matrix":
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(countMatrixSheetRows(analytics)),
        "Follow-up Count",
      );
      XLSX.writeFile(wb, `${prefix}lead-followup-count-matrix-${stamp}.xlsx`);
      return;
    case "discipline":
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(disciplineSheetRows(analytics)),
        "Follow-up Discipline",
      );
      XLSX.writeFile(wb, `${prefix}lead-followup-discipline-${stamp}.xlsx`);
      return;
    case "status_matrix":
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(pivotSheetRows(analytics.byStatus, "Enquiry Status")),
        "By Status",
      );
      XLSX.writeFile(wb, `${prefix}lead-status-followup-matrix-${stamp}.xlsx`);
      return;
    case "source_matrix":
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(pivotSheetRows(analytics.bySource, "Enquiry Source")),
        "By Source",
      );
      XLSX.writeFile(wb, `${prefix}lead-source-followup-matrix-${stamp}.xlsx`);
      return;
    case "records":
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(recordsSheetRows(filteredRecords)),
        "Enquiries",
      );
      XLSX.writeFile(wb, `${prefix}lead-enquiry-records-${stamp}.xlsx`);
      return;
  }
}
