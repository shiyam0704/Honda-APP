import * as XLSX from "xlsx";
import { differenceInCalendarDays, format, parseISO } from "date-fns";
import {
  bucketByDay,
  fmtNumber,
  fmtPct,
  resolveRange,
  ymd,
  type DateRange,
  type RangePreset,
} from "@/lib/dashboard";
import {
  AGE_BUCKETS,
  daysSince,
  isAllocated,
  isFloorStock,
  isSold,
  isUnitInTransit,
  unitBucket,
} from "@/lib/stock-fields";
import { isCancelledStatus, isLiveInvoice, isLiveRecord } from "@/lib/record-status";
import { computePipelineStages } from "@/lib/pipeline-stage";
import { normalizeRegistrationStatus, registrationStatusLabel } from "@/lib/registration-status";
import { stageOf } from "@/lib/lead-report";
import { salesBranchOf } from "@/lib/sales-branch";
import { leadDealerBranchOf, type LeadEmployeeLookup } from "@/lib/lead-branch";
import type { EnquiryRow } from "@/lib/lead-enquiries.types";

/* ── Types ────────────────────────────────────────────────────────────────── */

export type SalesStageKey =
  "lead" | "booking" | "allocation" | "invoice" | "insurance" | "registration";

export type StockStageKey = "full_fit" | "total_stock" | "in_transit" | "future_stock";

export type FlowStageKey = SalesStageKey | StockStageKey;

export const SALES_FLOW_ORDER: SalesStageKey[] = [
  "lead",
  "booking",
  "allocation",
  "invoice",
  "insurance",
  "registration",
];

export const STOCK_FLOW_ORDER: StockStageKey[] = [
  "full_fit",
  "total_stock",
  "in_transit",
  "future_stock",
];

export const FULL_FITTING_STATUS = "full fitting";
export const IN_TRANSIT_DELAY_SLA_DAYS = 7;

export interface FlowFilters {
  preset: RangePreset;
  from?: string;
  to?: string;
  dealerId?: string;
  branchId?: string;
  modelName?: string;
  variantName?: string;
  colourName?: string;
  executiveId?: string;
}

export const DEFAULT_FLOW_FILTERS: FlowFilters = {
  preset: "this_month",
};

export interface FlowStageSummary {
  key: FlowStageKey;
  label: string;
  flow: "sales" | "stock";
  count: number;
  completed?: number;
  pending?: number;
  overdue?: number;
  conversionPct?: number | null;
  conversionLabel?: string;
  subtitle: string;
  note?: string;
}

export interface FlowOverviewResult {
  stages: Record<FlowStageKey, FlowStageSummary>;
  conversions: {
    leadToBooking: number | null;
    bookingToAllocation: number | null;
    allocationToInvoice: number | null;
    invoiceToInsurance: number | null;
    invoiceToRegistration: number | null;
  };
  fetchedAt: string;
  leadSourceTable: "lead_enquiries";
}

export interface DrilldownFilterTag {
  key: string;
  value: string;
  label?: string;
  /** Optional alternate record set key (e.g. "pendingAgeing" for All-Date Pending Booking Ageing). */
  recordSet?: string;
}

export interface StageKpiCard {
  key: string;
  label: string;
  value: number | string;
  sub?: string;
  tone?: "good" | "warn" | "bad" | "neutral";
  filterTag?: DrilldownFilterTag;
}

export interface StageChartPoint {
  name: string;
  value: number;
  secondary?: number;
  pct?: number;
  color?: string;
  tone?: "good" | "warn" | "bad" | "neutral";
  filterTag?: DrilldownFilterTag;
}

export interface StageChartSpec {
  id: string;
  title: string;
  subtitle?: string;
  badge?: string;
  kind: "donut" | "bar" | "line";
  valueLabel?: string;
  secondaryLabel?: string;
  data: StageChartPoint[];
}

export interface StageMatrixRow {
  key: string;
  label: string;
  subLabel?: string;
  count: number;
  secondary?: number;
  tertiary?: number;
  pct?: number;
  tone?: "good" | "warn" | "bad" | "neutral";
  filterTag?: DrilldownFilterTag;
}

export interface StageMatrixSpec {
  id: string;
  title: string;
  subtitle?: string;
  badge?: string;
  primaryHeader: string;
  countHeader: string;
  secondaryHeader?: string;
  tertiaryHeader?: string;
  pctHeader?: string;
  rows: StageMatrixRow[];
}

export interface StagePivotCell {
  value: number | string;
  tone?: "good" | "warn" | "bad" | "neutral";
  filterTag?: DrilldownFilterTag;
}

export interface StagePivotRow {
  key: string;
  label: string;
  subLabel?: string;
  isTotal?: boolean;
  cells: StagePivotCell[];
}

export interface StagePivotTable {
  id: string;
  title: string;
  subtitle?: string;
  badge?: string;
  summaryStats?: {
    label: string;
    value: string | number;
    tone?: "good" | "warn" | "bad" | "neutral";
    filterTag?: DrilldownFilterTag;
  }[];
  rowHeader: string;
  columns: {
    key: string;
    label: string;
    tone?: "good" | "warn" | "bad" | "neutral";
  }[];
  rows: StagePivotRow[];
}

export interface StagePriorityTab {
  id: string;
  label: string;
  count: number;
  tone?: "good" | "warn" | "bad" | "neutral";
  filterTag: DrilldownFilterTag | null;
}

export interface StagePrioritySection {
  id: string;
  title: string;
  subtitle?: string;
  tabs: StagePriorityTab[];
  defaultTabId?: string;
  columns: DrilldownColumn[];
  records: DrilldownRecord[];
}

export interface StageRecordSet {
  title: string;
  subtitle?: string;
  columns: DrilldownColumn[];
  records: DrilldownRecord[];
}

export interface DrilldownColumn {
  key: string;
  label: string;
  align?: "left" | "right";
}

export interface DrilldownRecord {
  id: string;
  cells: Record<string, string | number>;
  statusTone?: "good" | "warn" | "bad" | "neutral";
  filterTags: Record<string, string | string[]>;
}

export interface StageDrilldownData {
  stage: FlowStageKey;
  flow: "sales" | "stock";
  title: string;
  subtitle: string;
  /** Optional override for the drawer header subtitle (e.g. "Upcoming Supply · Independent of Date Filter"). */
  headerScopeLabel?: string;
  totalCount: number;
  kpis: StageKpiCard[];
  charts: StageChartSpec[];
  matrices: StageMatrixSpec[];
  pivotTables?: StagePivotTable[];
  prioritySection?: StagePrioritySection;
  extraRecordSets?: Record<string, StageRecordSet>;
  columns: DrilldownColumn[];
  records: DrilldownRecord[];
  notes: string[];
}

/* ── Raw DB row shapes used by pure builders ──────────────────────────────── */

export interface FlowLocation {
  id: string;
  name: string;
  code: string | null;
  kind: string | null;
  parent_id: string | null;
}

export interface FlowEmployee {
  id: string;
  name: string;
  dealer_id: string | null;
  location_id: string | null;
}

export interface FlowModel {
  id: string;
  name: string;
}

export interface FlowVariant {
  id: string;
  vehicle_model_id: string | null;
  name: string;
}

export interface FlowColour {
  id: string;
  name: string;
}

export interface FlowFallbackLead {
  id: string;
  name: string | null;
  contact: string | null;
  source: string | null;
  stage: string | null;
  dealer_id: string | null;
  location_id: string | null;
  executive_employee_id: string | null;
  vehicle_model_id: string | null;
  vehicle_variant_id: string | null;
  colour_id: string | null;
  created_at: string;
}

export interface FlowBookingRow {
  id: string;
  number: string | null;
  booking_date: string | null;
  expected_delivery_date: string | null;
  customer_id: string | null;
  customer_name: string | null;
  customer_phone: string | null;
  lead_id: string | null;
  dealer_id: string | null;
  location_id: string | null;
  vehicle_variant_id: string | null;
  colour_id: string | null;
  vehicle_unit_id: string | null;
  status: string | null;
  notes?: string | null;
  booked_by?: string | null;
  booked_by_employee_id: string | null;
  created_at?: string | null;
}

export interface FlowAllocationRow {
  id: string;
  number: string | null;
  allocation_date: string | null;
  booking_id: string | null;
  vehicle_unit_id: string | null;
  customer_id: string | null;
  customer_name: string | null;
  customer_phone: string | null;
  dealer_id: string | null;
  location_id: string | null;
  vehicle_model_id: string | null;
  vehicle_variant_id: string | null;
  colour_id: string | null;
  frame_number: string | null;
  engine_number: string | null;
  status: string | null;
  booked_by_employee_id: string | null;
  created_at?: string | null;
}

export interface FlowInvoiceRow {
  id: string;
  number: string | null;
  invoice_date: string | null;
  booking_id: string | null;
  allocation_id: string | null;
  customer_id: string | null;
  customer_name: string | null;
  customer_phone: string | null;
  dealer_id: string | null;
  location_id: string | null;
  vehicle_unit_id: string | null;
  purchase_type: string | null;
  financier: string | null;
  hypothecation: string | null;
  insurance_name: string | null;
  exe_name: string | null;
  booked_by_employee_id: string | null;
  status: string | null;
  created_at?: string | null;
}

export interface FlowInsuranceRow {
  id: string;
  number: string | null;
  policy_number: string | null;
  insurance_date: string | null;
  cover_start_date: string | null;
  cover_end_date: string | null;
  agency_name: string | null;
  agent_name: string | null;
  premium_amount: number | null;
  policy_type: string | null;
  invoice_id: string | null;
  vehicle_unit_id: string | null;
  customer_id: string | null;
  customer_name: string | null;
  dealer_id: string | null;
  location_id: string | null;
  chassis_no: string | null;
  engine_no: string | null;
  booked_by_employee_id: string | null;
  status: string | null;
}

export interface FlowRegistrationRow {
  id: string;
  number: string | null;
  registration_date: string | null;
  invoice_id: string | null;
  customer_id: string | null;
  customer_name: string | null;
  dealer_id: string | null;
  location_id: string | null;
  vehicle_unit_id: string | null;
  chassis_no: string | null;
  engine_no: string | null;
  temp_reg_no: string | null;
  permanent_reg_no: string | null;
  rto_office: string | null;
  status: string | null;
  booked_by_employee_id: string | null;
}

export interface FlowVehicleUnitRow {
  id: string;
  dealer_id: string | null;
  location_id: string | null;
  vehicle_model_id: string | null;
  vehicle_variant_id: string | null;
  colour_id: string | null;
  frame_number: string | null;
  engine_number: string | null;
  model_name: string | null;
  model_variant: string | null;
  colour_name: string | null;
  vehicle_status: string | null;
  fitting_status: string | null;
  condition_status: string | null;
  manufacturing_date: string | null;
  mrn_date: string | null;
  dispatch_date: string | null;
  received_date: string | null;
  hmsi_load_ref: string | null;
  truck_number: string | null;
  transporter_name: string | null;
  customer_name: string | null;
  exe_employee_id: string | null;
  exe_name: string | null;
}

export interface FlowFuturePlanLine {
  id: string;
  planId: string;
  loadRef: string;
  status: string;
  dealerId: string | null;
  plannedDate: string | null;
  modelId: string | null;
  variantId: string | null;
  colourId: string | null;
  modelName: string;
  variantName: string;
  colourName: string;
  quantity: number;
}

export interface FlowLookups {
  locationsById: Map<string, FlowLocation>;
  employeesById: Map<string, FlowEmployee>;
  empBranchById: Map<string, string | null>;
  leadEmployees: LeadEmployeeLookup;
  modelsById: Map<string, FlowModel>;
  variantsById: Map<string, FlowVariant>;
  coloursById: Map<string, FlowColour>;
  unitsById: Map<string, FlowVehicleUnitRow>;
  agencyNames?: Set<string>;
}

/* ── Normalization & Helper Functions ─────────────────────────────────────── */

export function normText(v: string | null | undefined): string {
  return (v ?? "").trim().toLowerCase().replace(/\s+/g, " ");
}

export function cleanLabel(v: string | null | undefined, fallback = "Unspecified"): string {
  const t = (v ?? "").trim();
  return t || fallback;
}

export function formatLocCode(
  id: string | null | undefined,
  locationsById: Map<string, FlowLocation>,
  fallback = "Unassigned",
): string {
  if (!id) return fallback;
  const loc = locationsById.get(id);
  if (!loc) return fallback;
  if (!loc.code) return loc.name;
  if (loc.kind === "dealer") return loc.code;
  const parentCode = loc.parent_id ? locationsById.get(loc.parent_id)?.code : null;
  return parentCode ? `${loc.code} (${parentCode})` : loc.code;
}

export function inDateRange(
  dateStr: string | null | undefined,
  filters: FlowFilters,
  range?: DateRange,
): boolean {
  if (filters.preset === "all") return true;
  const d = (dateStr ?? "").slice(0, 10);
  if (!d) return false;
  const r = range ?? resolveRange(filters.preset, filters.from, filters.to);
  const from = ymd(r.from);
  const to = ymd(r.to);
  return d >= from && d <= to;
}

export function safePct(numerator: number, denominator: number): number | null {
  if (!denominator || denominator <= 0) return null;
  return Math.round((numerator / denominator) * 100 * 10) / 10;
}

export function matchesProductFilters(
  item: { model?: string | null; variant?: string | null; colour?: string | null },
  filters: FlowFilters,
): boolean {
  if (filters.modelName && normText(item.model) !== normText(filters.modelName)) return false;
  if (filters.variantName && normText(item.variant) !== normText(filters.variantName)) return false;
  if (filters.colourName && normText(item.colour) !== normText(filters.colourName)) return false;
  return true;
}

export function matchesExecFilter(
  execId: string | null | undefined,
  execName: string | null | undefined,
  filters: FlowFilters,
  employeesById: Map<string, FlowEmployee>,
): boolean {
  if (!filters.executiveId) return true;
  if (execId && execId === filters.executiveId) return true;
  const target = employeesById.get(filters.executiveId);
  if (target && execName && normText(execName) === normText(target.name)) return true;
  return false;
}

export function matchesPlaceFilters(
  dealerId: string | null | undefined,
  branchId: string | null | undefined,
  filters: FlowFilters,
): boolean {
  if (filters.dealerId && dealerId !== filters.dealerId) return false;
  if (filters.branchId && branchId !== filters.branchId) return false;
  return true;
}

export function isFullFitUnit(unit: FlowVehicleUnitRow, invoicedUnitIds: Set<string>): boolean {
  if (invoicedUnitIds.has(unit.id)) return false;
  if (!isFloorStock(unit)) return false;
  return normText(unit.fitting_status) === FULL_FITTING_STATUS;
}

export function isPhysicalStockUnit(
  unit: FlowVehicleUnitRow,
  invoicedUnitIds: Set<string>,
): boolean {
  if (invoicedUnitIds.has(unit.id)) return false;
  return isFloorStock(unit);
}

export function isActiveTransitUnit(
  unit: FlowVehicleUnitRow,
  invoicedUnitIds: Set<string>,
): boolean {
  if (invoicedUnitIds.has(unit.id)) return false;
  if (isSold(unit.vehicle_status)) return false;
  return isUnitInTransit(unit);
}

export function resolveVehicleNames(
  ids: {
    unitId?: string | null;
    modelId?: string | null;
    variantId?: string | null;
    colourId?: string | null;
    modelName?: string | null;
    variantName?: string | null;
    colourName?: string | null;
  },
  lookups: FlowLookups,
): { model: string; variant: string; colour: string } {
  const unit = ids.unitId ? lookups.unitsById.get(ids.unitId) : undefined;
  const variant =
    (ids.variantId ? lookups.variantsById.get(ids.variantId) : undefined) ??
    (unit?.vehicle_variant_id ? lookups.variantsById.get(unit.vehicle_variant_id) : undefined);
  const resolvedModelId =
    ids.modelId ?? unit?.vehicle_model_id ?? variant?.vehicle_model_id ?? null;
  const modelObj = resolvedModelId ? lookups.modelsById.get(resolvedModelId) : undefined;
  const colourObj =
    (ids.colourId ? lookups.coloursById.get(ids.colourId) : undefined) ??
    (unit?.colour_id ? lookups.coloursById.get(unit.colour_id) : undefined);

  return {
    model: cleanLabel(ids.modelName ?? unit?.model_name ?? modelObj?.name, "Unspecified"),
    variant: cleanLabel(ids.variantName ?? unit?.model_variant ?? variant?.name, "Unspecified"),
    colour: cleanLabel(ids.colourName ?? unit?.colour_name ?? colourObj?.name, "Unspecified"),
  };
}

/** Classifies an invoice as Cash, Finance, or Unspecified (matches Sales Dashboard). */
export function classifyPurchaseType(
  purchaseType: string | null | undefined,
  financier: string | null | undefined,
): "Cash" | "Finance" | "Unspecified" {
  const pt = normText(purchaseType);
  if (pt.includes("fin") || pt.includes("loan") || pt.includes("hp") || pt.includes("credit")) {
    return "Finance";
  }
  if (pt.includes("cash") || pt.includes("full")) {
    return "Cash";
  }
  const fin = normText(financier);
  if (fin && fin !== "cash" && fin !== "self") return "Finance";
  return "Unspecified";
}

export function resolveFinancierName(
  financier: string | null | undefined,
  hypothecation: string | null | undefined,
): string | null {
  const raw = (financier ?? "").trim();
  if (!raw || raw.toLowerCase() === "cash") return null;
  const hyp = (hypothecation ?? "").trim();
  return /^other/i.test(raw) && hyp ? hyp : raw;
}

/** Classifies Own vs Outside insurance using verified policy_type / agency_name signals. */
export function classifyInsuranceSource(
  policyType: string | null | undefined,
  agencyName: string | null | undefined,
  knownAgencies?: Set<string>,
): "Own Insurance" | "Outside Insurance" | "Uncategorized" {
  const pt = normText(policyType);
  const ag = normText(agencyName);
  if (
    pt.includes("outside") ||
    pt.includes("external") ||
    pt.includes("self") ||
    pt.includes("customer") ||
    ag.includes("outside") ||
    ag.includes("customer own")
  ) {
    return "Outside Insurance";
  }
  if (
    pt.includes("own") ||
    pt.includes("in-house") ||
    pt.includes("inhouse") ||
    pt.includes("dealer") ||
    pt.includes("honda")
  ) {
    return "Own Insurance";
  }
  if (ag && knownAgencies && knownAgencies.has(ag)) {
    return "Own Insurance";
  }
  return "Uncategorized";
}

export function ageBucketShort(days: number | null): string {
  if (days == null) return "No date";
  if (days <= 7) return "0-7d";
  if (days <= 15) return "8-15d";
  if (days <= 30) return "16-30d";
  return "31+d";
}

export const SHORT_AGE_ORDER = ["0-7d", "8-15d", "16-30d", "31+d", "No date"] as const;

export type BookingAgeBucketKey = "0-1d" | "2-7d" | "8-15d" | "16-30d" | "31+d";

export const BOOKING_AGEING_BUCKETS: readonly {
  key: BookingAgeBucketKey;
  label: string;
  duration: string;
  short: string;
  tone: "good" | "warn" | "bad" | "neutral";
}[] = [
  { key: "0-1d", label: "Today / 1 Day", duration: "0–1 days", short: "0–1d", tone: "good" },
  { key: "2-7d", label: "Within 1 Week", duration: "2–7 days", short: "2–7d", tone: "neutral" },
  { key: "8-15d", label: "Within 15 Days", duration: "8–15 days", short: "8–15d", tone: "warn" },
  { key: "16-30d", label: "Within 30 Days", duration: "16–30 days", short: "16–30d", tone: "warn" },
  { key: "31+d", label: "More Than 30 Days", duration: "31+ days", short: "31+d", tone: "bad" },
] as const;

/** Non-overlapping booking ageing bucket from (Current Date − Original Booking Date). */
export function bookingAgeBucket(days: number | null): BookingAgeBucketKey | "no_date" {
  if (days == null) return "no_date";
  if (days <= 1) return "0-1d";
  if (days <= 7) return "2-7d";
  if (days <= 15) return "8-15d";
  if (days <= 30) return "16-30d";
  return "31+d";
}

export function isCompletedOrClosedBookingStatus(status: string | null | undefined): boolean {
  const s = normText(status);
  return (
    s === "completed" ||
    s === "invoiced" ||
    s === "delivered" ||
    s === "closed" ||
    s === "fulfilled" ||
    s === "allocated"
  );
}

export function normChassis(value: string | null | undefined): string {
  return (value ?? "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

/** Explicit fitting status classification — never silently classifies missing/unknown as Full Fitted. */
export function classifyFittingStatus(unit: FlowVehicleUnitRow | undefined): {
  isFullFitted: boolean;
  label: string;
  isUnknown: boolean;
} {
  if (!unit) {
    return { isFullFitted: false, label: "Unit Not Linked", isUnknown: true };
  }
  const raw = (unit.fitting_status ?? "").trim();
  if (!raw) {
    return { isFullFitted: false, label: "Unknown / Not Set", isUnknown: true };
  }
  if (normText(raw) === FULL_FITTING_STATUS) {
    return { isFullFitted: true, label: "Full Fitting", isUnknown: false };
  }
  return { isFullFitted: false, label: raw, isUnknown: false };
}

export type FutureArrivalBucketKey =
  "overdue" | "within_7" | "within_8_15" | "within_16_30" | "after_30" | "no_date";

export const FUTURE_ARRIVAL_BUCKETS: readonly {
  key: FutureArrivalBucketKey;
  label: string;
  tone: "good" | "warn" | "bad" | "neutral";
}[] = [
  { key: "overdue", label: "Overdue Expected Arrivals", tone: "bad" },
  { key: "within_7", label: "Expected Within 7 Days", tone: "good" },
  { key: "within_8_15", label: "Expected Within 8–15 Days", tone: "neutral" },
  { key: "within_16_30", label: "Expected Within 16–30 Days", tone: "neutral" },
  { key: "after_30", label: "Expected After 30 Days", tone: "neutral" },
  { key: "no_date", label: "Arrival Date Not Available", tone: "warn" },
] as const;

export function daysUntilDate(dateStr: string | null | undefined, todayYmd: string): number | null {
  const d = (dateStr ?? "").slice(0, 10);
  if (!d) return null;
  try {
    return differenceInCalendarDays(parseISO(d), parseISO(todayYmd));
  } catch {
    return null;
  }
}

export function futureArrivalBucket(
  plannedDate: string | null | undefined,
  todayYmd: string,
): FutureArrivalBucketKey {
  const diff = daysUntilDate(plannedDate, todayYmd);
  if (diff == null) return "no_date";
  if (diff < 0) return "overdue";
  if (diff <= 7) return "within_7";
  if (diff <= 15) return "within_8_15";
  if (diff <= 30) return "within_16_30";
  return "after_30";
}

/** Future Stock filter: strictly independent of global date range and sales executive filters. */
export function matchesFutureStockFilters(
  fp: FlowFuturePlanLine,
  filters: FlowFilters,
  locationsById: Map<string, FlowLocation>,
): boolean {
  if (isCancelledStatus(fp.status)) return false;
  const effectiveDealerId =
    filters.dealerId ??
    (filters.branchId ? (locationsById.get(filters.branchId)?.parent_id ?? undefined) : undefined);
  if (effectiveDealerId && fp.dealerId !== effectiveDealerId) return false;
  return matchesProductFilters(
    { model: fp.modelName, variant: fp.variantName, colour: fp.colourName },
    filters,
  );
}

export function tallyMatrix(
  entries: {
    label: string;
    subLabel?: string;
    filterKey: string;
    filterValue: string;
    secondary?: number;
  }[],
  totalForPct?: number,
): StageMatrixRow[] {
  const map = new Map<string, StageMatrixRow>();
  for (const e of entries) {
    const k = `${e.filterKey}::${e.filterValue}`;
    const cur = map.get(k) ?? {
      key: k,
      label: e.label,
      subLabel: e.subLabel,
      count: 0,
      secondary: 0,
      filterTag: { key: e.filterKey, value: e.filterValue, label: e.label },
    };
    cur.count += 1;
    if (e.secondary != null) cur.secondary = (cur.secondary ?? 0) + e.secondary;
    map.set(k, cur);
  }
  const rows = Array.from(map.values()).sort(
    (a, b) => b.count - a.count || a.label.localeCompare(b.label),
  );
  if (totalForPct != null && totalForPct > 0) {
    for (const r of rows) {
      r.pct = safePct(r.count, totalForPct) ?? 0;
    }
  }
  return rows;
}

function daysBetweenToday(dateStr: string | null | undefined, todayYmd: string): number | null {
  const d = (dateStr ?? "").slice(0, 10);
  if (!d) return null;
  try {
    const diff = differenceInCalendarDays(parseISO(todayYmd), parseISO(d));
    return diff >= 0 ? diff : 0;
  } catch {
    return null;
  }
}

export function isConfirmedLoadPlanStatus(status: string | null | undefined): boolean {
  const s = normText(status);
  return (
    s === "approved" ||
    s === "confirmed" ||
    s === "dispatched" ||
    s === "active" ||
    s === "scheduled" ||
    s === "completed"
  );
}

/* ── Lead Normalization (lead_enquiries primary, leads fallback) ──────────── */

export interface NormalizedLead {
  id: string;
  enquiryNo: string;
  customerName: string;
  mobile: string;
  enquiryDate: string;
  stage: "enquiry" | "quotation" | "booking" | "invoiced" | "lost";
  classification: "Hot" | "Warm" | "Cold" | "Unspecified";
  source: string;
  executiveId: string | null;
  executiveName: string;
  dealerId: string | null;
  branchId: string | null;
  model: string;
  variant: string;
  colour: string;
  followUpCount: number;
  lastFollowUpDate: string | null;
  nextFollowUpDate: string | null;
  followUpState: "Today" | "Upcoming" | "Overdue" | "Completed" | "Pending";
}

export function normalizeEnquiriesToLeads(
  enquiries: EnquiryRow[],
  fallbackLeads: FlowFallbackLead[],
  lookups: FlowLookups,
  todayYmd: string,
): { rows: NormalizedLead[]; sourceTable: "lead_enquiries" | "leads" | "none" } {
  if (enquiries.length > 0) {
    const rows: NormalizedLead[] = enquiries.map((r) => {
      const { dealerId, branchId } = leadDealerBranchOf(r, lookups.leadEmployees);
      const st = stageOf(r);
      const clsRaw = normText(r.classification);
      const classification: NormalizedLead["classification"] = clsRaw.includes("hot")
        ? "Hot"
        : clsRaw.includes("warm")
          ? "Warm"
          : clsRaw.includes("cold")
            ? "Cold"
            : "Unspecified";
      const nextD = r.next_follow_up_date ? r.next_follow_up_date.slice(0, 10) : null;
      const lastD = r.last_follow_up_date ? r.last_follow_up_date.slice(0, 10) : null;
      const fupCount = r.follow_up_count ?? 0;

      let followUpState: NormalizedLead["followUpState"] = "Pending";
      if (st === "booking" || st === "invoiced" || st === "lost") {
        followUpState = "Completed";
      } else if (nextD && nextD < todayYmd) {
        followUpState = "Overdue";
      } else if (nextD && nextD === todayYmd) {
        followUpState = "Today";
      } else if (nextD && nextD > todayYmd) {
        followUpState = "Upcoming";
      } else if (fupCount > 0 || lastD) {
        followUpState = "Completed";
      }

      return {
        id: r.id,
        enquiryNo: cleanLabel(r.enquiry_no, r.id.slice(0, 8)),
        customerName: cleanLabel(r.customer_name, "Unknown"),
        mobile: cleanLabel(r.mobile, "—"),
        enquiryDate: (r.enquiry_date ?? "").slice(0, 10),
        stage: st,
        classification,
        source: cleanLabel(r.enquiry_source, "Unspecified"),
        executiveId: r.dse_employee_id ?? null,
        executiveName: cleanLabel(r.dse_name, "Unassigned"),
        dealerId,
        branchId,
        model: cleanLabel(r.model_name, "Unspecified"),
        variant: cleanLabel(r.model_variant, "Unspecified"),
        colour: cleanLabel(r.colour_name, "Unspecified"),
        followUpCount: fupCount,
        lastFollowUpDate: lastD,
        nextFollowUpDate: nextD,
        followUpState,
      };
    });
    return { rows, sourceTable: "lead_enquiries" };
  }

  if (fallbackLeads.length > 0) {
    const rows: NormalizedLead[] = fallbackLeads.map((l) => {
      const emp = l.executive_employee_id
        ? lookups.employeesById.get(l.executive_employee_id)
        : undefined;
      const names = resolveVehicleNames(
        { modelId: l.vehicle_model_id, variantId: l.vehicle_variant_id, colourId: l.colour_id },
        lookups,
      );
      const s = normText(l.stage);
      const stage: NormalizedLead["stage"] =
        s === "lost"
          ? "lost"
          : s === "invoiced" || s === "won" || s === "converted"
            ? "invoiced"
            : s === "booking" || s === "booked"
              ? "booking"
              : "enquiry";
      return {
        id: l.id,
        enquiryNo: l.id.slice(0, 8),
        customerName: cleanLabel(l.name, "Unknown"),
        mobile: cleanLabel(l.contact, "—"),
        enquiryDate: (l.created_at ?? "").slice(0, 10),
        stage,
        classification: "Unspecified",
        source: cleanLabel(l.source, "Unspecified"),
        executiveId: l.executive_employee_id ?? null,
        executiveName: cleanLabel(emp?.name, "Unassigned"),
        dealerId: emp?.dealer_id ?? l.dealer_id ?? null,
        branchId: emp?.location_id ?? l.location_id ?? null,
        model: names.model,
        variant: names.variant,
        colour: names.colour,
        followUpCount: 0,
        lastFollowUpDate: null,
        nextFollowUpDate: null,
        followUpState: stage === "enquiry" ? "Pending" : "Completed",
      };
    });
    return { rows, sourceTable: "leads" };
  }

  return { rows: [], sourceTable: "none" };
}

/* ── Overview Builder (Lightweight — All 10 KPI Boxes) ───────────────────── */

export interface OverviewDataset {
  enquiries: EnquiryRow[];
  bookings: FlowBookingRow[];
  allocations: FlowAllocationRow[];
  invoices: FlowInvoiceRow[];
  insurances: FlowInsuranceRow[];
  registrations: FlowRegistrationRow[];
  units: FlowVehicleUnitRow[];
  invoicedUnitIds: Set<string>;
  futurePlans: FlowFuturePlanLine[];
  lookups: FlowLookups;
  scope?: import("@/lib/scope").Scope | null;
  todayYmd?: string;
}

export function computeFlowOverview(
  data: OverviewDataset,
  filters: FlowFilters,
): FlowOverviewResult {
  const todayYmd = data.todayYmd ?? ymd(new Date());
  const range = resolveRange(filters.preset, filters.from, filters.to);
  const { lookups } = data;

  // Compute canonical pipeline stages once (identical to booking-counts.ts & allocation-counts.ts)
  const pipeline = computePipelineStages({
    leads: [],
    bookings: data.bookings.map((b) => ({
      id: b.id,
      lead_id: b.lead_id,
      customer_id: b.customer_id,
      customer_phone: b.customer_phone,
      status: b.status,
    })),
    allocations: data.allocations.map((a) => ({
      id: a.id,
      booking_id: a.booking_id,
      vehicle_unit_id: a.vehicle_unit_id,
      customer_id: a.customer_id,
      customer_phone: a.customer_phone,
      status: a.status,
    })),
    invoices: data.invoices.map((i) => ({
      id: i.id,
      booking_id: i.booking_id,
      allocation_id: i.allocation_id,
      vehicle_unit_id: i.vehicle_unit_id,
      customer_id: i.customer_id,
      customer_phone: i.customer_phone,
      status: i.status,
    })),
    insurances: data.insurances.map((n) => ({
      id: n.id,
      invoice_id: n.invoice_id,
      customer_id: n.customer_id,
      status: n.status,
    })),
    registrations: data.registrations.map((r) => ({
      id: r.id,
      invoice_id: r.invoice_id,
      customer_id: r.customer_id,
      status: r.status,
    })),
  });

  // 1. LEADS — strictly from Leads menu `lead_enquiries` (never Sales `leads` table!)
  // Uses exact Leads Dashboard rules: enquiry_date in range, leadDealerBranchOf (exec branch wins),
  // open = sales_cycle === "enquiry", overdue = open && next_follow_up_date < today.
  const isAllPreset = filters.preset === "all";
  const fromYmd = ymd(range.from);
  const toYmd = ymd(range.to);
  const seenEnqIds = new Set<string>();
  const ownScope = data.scope?.level === "own" && !!data.scope.employeeId;
  const ownEmpId = data.scope?.employeeId ?? null;

  let leadTotal = 0;
  let leadOpen = 0;
  let leadClosed = 0;
  let leadOverdue = 0;
  let leadBooked = 0;

  for (const r of data.enquiries) {
    if (!r.id || seenEnqIds.has(r.id)) continue;
    seenEnqIds.add(r.id);

    const d = r.enquiry_date?.slice(0, 10);
    if (!isAllPreset) {
      if (!d || d < fromYmd || d > toYmd) continue;
    }

    const { dealerId, branchId } = leadDealerBranchOf(r, lookups.leadEmployees);
    const empMatch =
      (r.dse_employee_id ? lookups.leadEmployees.byId.get(r.dse_employee_id) : undefined) ??
      (r.dse_name ? lookups.leadEmployees.byName.get(normText(r.dse_name)) : undefined);
    const resolvedEmpId = empMatch?.id ?? r.dse_employee_id ?? null;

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
    if (!matchesExecFilter(resolvedEmpId, r.dse_name, filters, lookups.employeesById)) continue;

    leadTotal++;
    const st = stageOf(r);
    if (st === "booking" || st === "invoiced") leadBooked++;

    const open = (r.sales_cycle ?? "enquiry").trim().toLowerCase() === "enquiry";
    if (open) {
      leadOpen++;
      const nextD = r.next_follow_up_date ? r.next_follow_up_date.slice(0, 10) : null;
      if (nextD && nextD < todayYmd) leadOverdue++;
    } else {
      leadClosed++;
    }
  }

  // 2. BOOKINGS (filtered by date range + global filters)
  // Gross Bookings = all bookings in range (including cancelled)
  // Cancelled Bookings = bookings in same filtered population with cancelled status
  // Net Bookings = Gross - Cancelled (primary KPI shown on Booking card)
  const filteredBookings = data.bookings.filter((b) => {
    if (!inDateRange(b.booking_date ?? b.created_at, filters, range)) return false;
    if (!matchesPlaceFilters(b.dealer_id, b.location_id, filters)) return false;
    const names = resolveVehicleNames(
      { unitId: b.vehicle_unit_id, variantId: b.vehicle_variant_id, colourId: b.colour_id },
      lookups,
    );
    if (!matchesProductFilters(names, filters)) return false;
    if (
      !matchesExecFilter(
        b.booked_by_employee_id,
        b.booked_by ?? null,
        filters,
        lookups.employeesById,
      )
    )
      return false;
    return true;
  });
  const cancelledBookingsCount = filteredBookings.filter((b) => isCancelledStatus(b.status)).length;
  const netBookings = filteredBookings.filter((b) => !isCancelledStatus(b.status));
  const pendingBookingsCount = netBookings.filter((b) => pipeline.isCurrent(b.id)).length;
  const overdueBookingsCount = netBookings.filter((b) => {
    if (!pipeline.isCurrent(b.id)) return false;
    if (b.expected_delivery_date && b.expected_delivery_date.slice(0, 10) < todayYmd) return true;
    const age = daysBetweenToday(b.booking_date ?? b.created_at, todayYmd);
    return age != null && age > 15;
  }).length;
  const allocatedBookingsCount = netBookings.length - pendingBookingsCount;

  // 3. ALLOCATIONS
  const filteredAllocations = data.allocations.filter((a) => {
    if (!inDateRange(a.allocation_date ?? a.created_at, filters, range)) return false;
    if (!matchesPlaceFilters(a.dealer_id, a.location_id, filters)) return false;
    const names = resolveVehicleNames(
      {
        unitId: a.vehicle_unit_id,
        modelId: a.vehicle_model_id,
        variantId: a.vehicle_variant_id,
        colourId: a.colour_id,
      },
      lookups,
    );
    if (!matchesProductFilters(names, filters)) return false;
    if (!matchesExecFilter(a.booked_by_employee_id, null, filters, lookups.employeesById))
      return false;
    return true;
  });
  const liveAllocations = filteredAllocations.filter((a) => !isCancelledStatus(a.status));
  const pendingAllocCount = liveAllocations.filter((a) => pipeline.isCurrent(a.id)).length;
  const overdueAllocCount = liveAllocations.filter((a) => {
    if (!pipeline.isCurrent(a.id)) return false;
    const age = daysBetweenToday(a.allocation_date, todayYmd);
    return age != null && age > 7;
  }).length;
  const completedAllocCount = liveAllocations.length - pendingAllocCount;

  // 4. INVOICES (sales branch follows executive's branch!)
  const invoiceScopeMatch = (i: FlowInvoiceRow) => {
    const creditedBranch = salesBranchOf(i, lookups.empBranchById);
    const emp = i.booked_by_employee_id
      ? lookups.employeesById.get(i.booked_by_employee_id)
      : undefined;
    const creditedDealer = emp?.dealer_id ?? i.dealer_id ?? null;
    if (!matchesPlaceFilters(creditedDealer, creditedBranch, filters)) return false;
    const names = resolveVehicleNames({ unitId: i.vehicle_unit_id }, lookups);
    if (!matchesProductFilters(names, filters)) return false;
    if (!matchesExecFilter(i.booked_by_employee_id, i.exe_name, filters, lookups.employeesById)) {
      return false;
    }
    return true;
  };
  const scopedAllLiveInvoices = data.invoices.filter(
    (i) => isLiveInvoice(i.status) && invoiceScopeMatch(i),
  );
  const rangeLiveInvoices = scopedAllLiveInvoices.filter((i) =>
    inDateRange(i.invoice_date ?? i.created_at, filters, range),
  );
  const pendingDraftInvoices = data.invoices.filter(
    (i) =>
      normText(i.status) === "draft" &&
      inDateRange(i.invoice_date ?? i.created_at, filters, range) &&
      invoiceScopeMatch(i),
  );

  // 5. INSURANCE
  const scopedLiveInsurances = data.insurances.filter((n) => {
    if (!isLiveRecord(n.status)) return false;
    if (!matchesPlaceFilters(n.dealer_id, n.location_id, filters)) return false;
    const names = resolveVehicleNames({ unitId: n.vehicle_unit_id }, lookups);
    if (!matchesProductFilters(names, filters)) return false;
    if (!matchesExecFilter(n.booked_by_employee_id, null, filters, lookups.employeesById))
      return false;
    return true;
  });
  const rangeInsurances = scopedLiveInsurances.filter((n) =>
    inDateRange(n.insurance_date, filters, range),
  );
  const insuredInvoiceIds = new Set(
    data.insurances
      .filter((n) => isLiveRecord(n.status))
      .map((n) => n.invoice_id)
      .filter(Boolean) as string[],
  );
  const pendingInsInvoices = scopedAllLiveInvoices.filter((i) => !insuredInvoiceIds.has(i.id));
  const overdueInsCount = pendingInsInvoices.filter((i) => {
    const age = daysBetweenToday(i.invoice_date, todayYmd);
    return age != null && age > 7;
  }).length;

  // 6. REGISTRATION
  const scopedLiveRegs = data.registrations.filter((r) => {
    if (!isLiveRecord(r.status)) return false;
    if (!matchesPlaceFilters(r.dealer_id, r.location_id, filters)) return false;
    const names = resolveVehicleNames({ unitId: r.vehicle_unit_id }, lookups);
    if (!matchesProductFilters(names, filters)) return false;
    if (!matchesExecFilter(r.booked_by_employee_id, null, filters, lookups.employeesById))
      return false;
    return true;
  });
  const rangeRegs = scopedLiveRegs.filter((r) => inDateRange(r.registration_date, filters, range));
  const regInvoiceIds = new Set(
    data.registrations
      .filter((r) => isLiveRecord(r.status))
      .map((r) => r.invoice_id)
      .filter(Boolean) as string[],
  );
  const pendingRegInvoices = scopedAllLiveInvoices.filter((i) => !regInvoiceIds.has(i.id));
  const overdueRegCount = pendingRegInvoices.filter((i) => {
    const age = daysBetweenToday(i.invoice_date, todayYmd);
    return age != null && age > 15;
  }).length;

  // 7–9. STOCK FLOW (Current physical inventory — NOT blindly filtered by sales date range!)
  const matchUnitGlobal = (u: FlowVehicleUnitRow) => {
    if (!matchesPlaceFilters(u.dealer_id, u.location_id, filters)) return false;
    const names = resolveVehicleNames(
      {
        unitId: u.id,
        modelId: u.vehicle_model_id,
        variantId: u.vehicle_variant_id,
        colourId: u.colour_id,
        modelName: u.model_name,
        variantName: u.model_variant,
        colourName: u.colour_name,
      },
      lookups,
    );
    if (!matchesProductFilters(names, filters)) return false;
    return true;
  };

  const physicalStock = data.units.filter(
    (u) => isPhysicalStockUnit(u, data.invoicedUnitIds) && matchUnitGlobal(u),
  );
  const fullFitUnits = physicalStock.filter((u) => isFullFitUnit(u, data.invoicedUnitIds));
  const inTransitUnits = data.units.filter(
    (u) =>
      isActiveTransitUnit(u, data.invoicedUnitIds) &&
      (!filters.dealerId || u.dealer_id === filters.dealerId) &&
      (!filters.branchId || !u.location_id || u.location_id === filters.branchId) &&
      matchesProductFilters(
        resolveVehicleNames(
          {
            unitId: u.id,
            modelId: u.vehicle_model_id,
            variantId: u.vehicle_variant_id,
            colourId: u.colour_id,
            modelName: u.model_name,
            variantName: u.model_variant,
            colourName: u.colour_name,
          },
          lookups,
        ),
        filters,
      ),
  );

  const stockAllocated = physicalStock.filter((u) => unitBucket(u) === "allocated").length;
  const stockUnallocated = physicalStock.length - stockAllocated;
  const stockAged90 = physicalStock.filter((u) => {
    const d = daysSince(u.manufacturing_date ?? u.mrn_date);
    return d != null && d > 90;
  }).length;

  const fullFitAllocated = fullFitUnits.filter((u) => unitBucket(u) === "allocated").length;
  const fullFitFree = fullFitUnits.length - fullFitAllocated;

  const transitDelayed = inTransitUnits.filter((u) => {
    const d = daysBetweenToday(u.dispatch_date, todayYmd);
    return d != null && d > IN_TRANSIT_DELAY_SLA_DAYS;
  }).length;
  const transitAllocated = inTransitUnits.filter((u) => isAllocated(u.vehicle_status)).length;

  // 10. FUTURE STOCK (Retained load plans >= 2026-09-21 not yet arrived; strictly independent of date range & sales executive!)
  const filteredFuture = data.futurePlans.filter((fp) =>
    matchesFutureStockFilters(fp, filters, lookups.locationsById),
  );
  const futureTotal = filteredFuture.reduce((s, r) => s + r.quantity, 0);
  const futureConfirmed = filteredFuture
    .filter((r) => isConfirmedLoadPlanStatus(r.status))
    .reduce((s, r) => s + r.quantity, 0);
  const futurePending = futureTotal - futureConfirmed;
  const futureOverdue = filteredFuture
    .filter((r) => futureArrivalBucket(r.plannedDate, todayYmd) === "overdue")
    .reduce((s, r) => s + r.quantity, 0);

  // Stage-to-stage conversions (Booking → Allocation uses consistent Net Bookings cohort!)
  const leadToBooking =
    leadTotal > 0 ? safePct(leadBooked > 0 ? leadBooked : netBookings.length, leadTotal) : null;
  const bookingToAllocation = safePct(allocatedBookingsCount, netBookings.length);
  const allocationToInvoice = safePct(rangeLiveInvoices.length, liveAllocations.length);
  const invoiceToInsurance = safePct(rangeInsurances.length, rangeLiveInvoices.length);
  const invoiceToRegistration = safePct(rangeRegs.length, rangeLiveInvoices.length);

  return {
    stages: {
      lead: {
        key: "lead",
        label: "Lead",
        flow: "sales",
        count: leadTotal,
        completed: leadClosed,
        pending: leadOpen,
        overdue: leadOverdue,
        conversionPct: leadToBooking,
        conversionLabel: "Lead → Booking",
        subtitle: "Uploaded lead enquiries (Leads menu)",
      },
      booking: {
        key: "booking",
        label: "Booking",
        flow: "sales",
        count: netBookings.length,
        completed: allocatedBookingsCount,
        pending: pendingBookingsCount,
        overdue: overdueBookingsCount,
        conversionPct: bookingToAllocation,
        conversionLabel: "Booking → Allocation",
        subtitle: `${fmtNumber(pendingBookingsCount)} pending · ${fmtNumber(cancelledBookingsCount)} cancelled`,
      },
      allocation: {
        key: "allocation",
        label: "Allocation",
        flow: "sales",
        count: liveAllocations.length,
        completed: completedAllocCount,
        pending: pendingAllocCount,
        overdue: overdueAllocCount,
        conversionPct: allocationToInvoice,
        conversionLabel: "Allocation → Invoice",
        subtitle: `${fmtNumber(pendingAllocCount)} awaiting invoice`,
      },
      invoice: {
        key: "invoice",
        label: "Invoice",
        flow: "sales",
        count: rangeLiveInvoices.length,
        completed: rangeLiveInvoices.length,
        pending: pendingDraftInvoices.length,
        conversionPct: invoiceToInsurance,
        conversionLabel: "Invoice → Insurance",
        subtitle: "Retail invoices in period",
      },
      insurance: {
        key: "insurance",
        label: "Insurance",
        flow: "sales",
        count: rangeInsurances.length,
        completed: rangeInsurances.filter((n) => normText(n.status) === "active").length,
        pending: pendingInsInvoices.length,
        overdue: overdueInsCount,
        conversionPct: invoiceToRegistration,
        conversionLabel: "Invoice → Registration",
        subtitle: `${fmtNumber(pendingInsInvoices.length)} invoices pending policy`,
      },
      registration: {
        key: "registration",
        label: "Registration",
        flow: "sales",
        count: rangeRegs.length,
        completed: rangeRegs.filter((r) => normalizeRegistrationStatus(r.status) === "registered")
          .length,
        pending: pendingRegInvoices.length,
        overdue: overdueRegCount,
        subtitle: `${fmtNumber(pendingRegInvoices.length)} invoices pending RTO`,
      },
      full_fit: {
        key: "full_fit",
        label: "Full Fit",
        flow: "stock",
        count: fullFitUnits.length,
        completed: fullFitFree,
        pending: fullFitAllocated,
        subtitle: `Subset of floor stock (${safePct(fullFitUnits.length, physicalStock.length) ?? 0}%)`,
        note: "Physical floor units with Fitting Status = Full Fitting (overlay of Total Stock).",
      },
      total_stock: {
        key: "total_stock",
        label: "Total Stock",
        flow: "stock",
        count: physicalStock.length,
        completed: stockUnallocated,
        pending: stockAllocated,
        overdue: stockAged90,
        subtitle: `${fmtNumber(stockUnallocated)} free · ${fmtNumber(stockAllocated)} allocated`,
        note: "Current physical floor stock (excludes sold & in-transit units).",
      },
      in_transit: {
        key: "in_transit",
        label: "In Transit",
        flow: "stock",
        count: inTransitUnits.length,
        completed: inTransitUnits.length - transitDelayed,
        pending: transitAllocated,
        overdue: transitDelayed,
        subtitle: `${fmtNumber(transitDelayed)} delayed (>${IN_TRANSIT_DELAY_SLA_DAYS}d dispatch)`,
      },
      future_stock: {
        key: "future_stock",
        label: "Future Stock",
        flow: "stock",
        count: futureTotal,
        completed: futureConfirmed,
        pending: futurePending,
        overdue: futureOverdue,
        subtitle: "Upcoming Supply · Independent of Date Filter",
      },
    },
    conversions: {
      leadToBooking,
      bookingToAllocation,
      allocationToInvoice,
      invoiceToInsurance,
      invoiceToRegistration,
    },
    fetchedAt: new Date().toISOString(),
    leadSourceTable: "lead_enquiries",
  };
}

/* ── Detailed Stage Drill-Down Builders (Lazy — Called Only On Click) ─────── */

export function buildStageDrilldown(
  stage: FlowStageKey,
  data: OverviewDataset,
  filters: FlowFilters,
): StageDrilldownData {
  const todayYmd = data.todayYmd ?? ymd(new Date());
  const range = resolveRange(filters.preset, filters.from, filters.to);
  const { lookups } = data;

  const pipeline = computePipelineStages({
    leads: [],
    bookings: data.bookings.map((b) => ({
      id: b.id,
      lead_id: b.lead_id,
      customer_id: b.customer_id,
      customer_phone: b.customer_phone,
      status: b.status,
    })),
    allocations: data.allocations.map((a) => ({
      id: a.id,
      booking_id: a.booking_id,
      vehicle_unit_id: a.vehicle_unit_id,
      customer_id: a.customer_id,
      customer_phone: a.customer_phone,
      status: a.status,
    })),
    invoices: data.invoices.map((i) => ({
      id: i.id,
      booking_id: i.booking_id,
      allocation_id: i.allocation_id,
      vehicle_unit_id: i.vehicle_unit_id,
      customer_id: i.customer_id,
      customer_phone: i.customer_phone,
      status: i.status,
    })),
    insurances: data.insurances.map((n) => ({
      id: n.id,
      invoice_id: n.invoice_id,
      customer_id: n.customer_id,
      status: n.status,
    })),
    registrations: data.registrations.map((r) => ({
      id: r.id,
      invoice_id: r.invoice_id,
      customer_id: r.customer_id,
      status: r.status,
    })),
  });

  switch (stage) {
    case "lead":
      return buildLeadDrilldown(data, filters, range, todayYmd);
    case "booking":
      return buildBookingDrilldown(data, filters, range, todayYmd, pipeline);
    case "allocation":
      return buildAllocationDrilldown(data, filters, range, todayYmd, pipeline);
    case "invoice":
      return buildInvoiceDrilldown(data, filters, range);
    case "insurance":
      return buildInsuranceDrilldown(data, filters, range, todayYmd);
    case "registration":
      return buildRegistrationDrilldown(data, filters, range, todayYmd);
    case "full_fit":
      return buildFullFitDrilldown(data, filters, todayYmd);
    case "total_stock":
      return buildTotalStockDrilldown(data, filters, range);
    case "in_transit":
      return buildInTransitDrilldown(data, filters, todayYmd);
    case "future_stock":
      return buildFutureStockDrilldown(data, filters, todayYmd, pipeline);
  }
}

/* ── 1. LEAD DRILLDOWN ────────────────────────────────────────────────────── */

function buildLeadDrilldown(
  data: OverviewDataset,
  filters: FlowFilters,
  range: DateRange,
  todayYmd: string,
): StageDrilldownData {
  const { lookups } = data;
  const { rows: normLeads } = normalizeEnquiriesToLeads(data.enquiries, [], lookups, todayYmd);
  const leads = normLeads.filter(
    (l) =>
      inDateRange(l.enquiryDate, filters, range) &&
      matchesPlaceFilters(l.dealerId, l.branchId, filters) &&
      matchesProductFilters(l, filters) &&
      matchesExecFilter(l.executiveId, l.executiveName, filters, lookups.employeesById),
  );

  const todayFup = leads.filter((l) => l.followUpState === "Today").length;
  const upcomingFup = leads.filter((l) => l.followUpState === "Upcoming").length;
  const completedFup = leads.filter((l) => l.followUpState === "Completed").length;
  const pendingFup = leads.filter((l) => l.followUpState === "Pending").length;
  const overdueFup = leads.filter((l) => l.followUpState === "Overdue").length;

  const hot = leads.filter((l) => l.classification === "Hot").length;
  const warm = leads.filter((l) => l.classification === "Warm").length;
  const cold = leads.filter((l) => l.classification === "Cold").length;
  const booked = leads.filter((l) => l.stage === "booking" || l.stage === "invoiced").length;
  const convPct = safePct(booked, leads.length) ?? 0;

  // Lead ageing
  const ageMap = new Map<string, number>(SHORT_AGE_ORDER.map((k) => [k, 0]));
  for (const l of leads) {
    const b = ageBucketShort(daysBetweenToday(l.enquiryDate, todayYmd));
    ageMap.set(b, (ageMap.get(b) ?? 0) + 1);
  }

  // Executive-wise analysis with conversion
  const execMap = new Map<string, { count: number; booked: number; overdue: number }>();
  for (const l of leads) {
    const cur = execMap.get(l.executiveName) ?? { count: 0, booked: 0, overdue: 0 };
    cur.count++;
    if (l.stage === "booking" || l.stage === "invoiced") cur.booked++;
    if (l.followUpState === "Overdue") cur.overdue++;
    execMap.set(l.executiveName, cur);
  }
  const execMatrix: StageMatrixRow[] = Array.from(execMap.entries())
    .map(([name, v]) => ({
      key: `exec::${name}`,
      label: name,
      count: v.count,
      secondary: v.booked,
      tertiary: v.overdue,
      pct: safePct(v.booked, v.count) ?? 0,
      tone: v.overdue > 0 ? ("warn" as const) : ("good" as const),
      filterTag: { key: "executive", value: name, label: name },
    }))
    .sort((a, b) => b.count - a.count);

  const sourceMatrix = tallyMatrix(
    leads.map((l) => ({
      label: l.source,
      filterKey: "source",
      filterValue: l.source,
    })),
    leads.length,
  );

  const followUpMatrix: StageMatrixRow[] = [
    {
      key: "fup::Today",
      label: "Today's Follow-ups",
      count: todayFup,
      pct: safePct(todayFup, leads.length) ?? 0,
      tone: "warn",
      filterTag: { key: "followup", value: "Today", label: "Today's Follow-ups" },
    },
    {
      key: "fup::Upcoming",
      label: "Upcoming Follow-ups",
      count: upcomingFup,
      pct: safePct(upcomingFup, leads.length) ?? 0,
      tone: "neutral",
      filterTag: { key: "followup", value: "Upcoming", label: "Upcoming Follow-ups" },
    },
    {
      key: "fup::Completed",
      label: "Completed Follow-ups",
      count: completedFup,
      pct: safePct(completedFup, leads.length) ?? 0,
      tone: "good",
      filterTag: { key: "followup", value: "Completed", label: "Completed Follow-ups" },
    },
    {
      key: "fup::Pending",
      label: "Pending Follow-ups",
      count: pendingFup,
      pct: safePct(pendingFup, leads.length) ?? 0,
      tone: "warn",
      filterTag: { key: "followup", value: "Pending", label: "Pending Follow-ups" },
    },
    {
      key: "fup::Overdue",
      label: "Overdue Follow-ups",
      count: overdueFup,
      pct: safePct(overdueFup, leads.length) ?? 0,
      tone: overdueFup ? "bad" : "good",
      filterTag: { key: "followup", value: "Overdue", label: "Overdue Follow-ups" },
    },
  ];

  const records: DrilldownRecord[] = leads.map((l) => {
    const age = daysBetweenToday(l.enquiryDate, todayYmd);
    const bucket = ageBucketShort(age);
    return {
      id: l.id,
      statusTone:
        l.followUpState === "Overdue" ? "bad" : l.followUpState === "Completed" ? "good" : "warn",
      cells: {
        enquiryNo: l.enquiryNo,
        customer: l.customerName,
        mobile: l.mobile,
        model: l.model,
        classification: l.classification,
        source: l.source,
        executive: l.executiveName,
        branch: formatLocCode(l.branchId ?? l.dealerId, lookups.locationsById),
        followUp: l.followUpState,
        nextFollowUp: l.nextFollowUpDate ?? "—",
        age: age != null ? `${age}d` : "—",
      },
      filterTags: {
        followup: l.followUpState,
        classification: l.classification,
        source: l.source,
        executive: l.executiveName,
        age: bucket,
        stage: l.stage,
      },
    };
  });

  const notes: string[] = [];

  return {
    stage: "lead",
    flow: "sales",
    title: "Lead Analytics & Follow-up Matrix",
    subtitle: `${fmtNumber(leads.length)} enquiries in range · ${fmtPct(convPct)} lead-to-booking conversion`,
    totalCount: leads.length,
    kpis: [
      {
        key: "today",
        label: "Today's Follow-ups",
        value: todayFup,
        tone: todayFup ? "warn" : "neutral",
        filterTag: { key: "followup", value: "Today", label: "Today's Follow-ups" },
      },
      {
        key: "overdue",
        label: "Overdue Follow-ups",
        value: overdueFup,
        tone: overdueFup ? "bad" : "good",
        filterTag: { key: "followup", value: "Overdue", label: "Overdue Follow-ups" },
      },
      {
        key: "completed",
        label: "Completed",
        value: completedFup,
        tone: "good",
        filterTag: { key: "followup", value: "Completed", label: "Completed Follow-ups" },
      },
      {
        key: "conv",
        label: "Lead → Booking",
        value: fmtPct(convPct),
        sub: `${booked} converted`,
        tone: convPct >= 20 ? "good" : "warn",
      },
      {
        key: "hot",
        label: "Hot Leads",
        value: hot,
        tone: "bad",
        filterTag: { key: "classification", value: "Hot", label: "Hot Leads" },
      },
      { key: "warm", label: "Warm / Cold", value: `${warm} / ${cold}`, tone: "neutral" },
    ],
    charts: [
      {
        id: "lead-temperature",
        title: "Hot / Warm / Cold Classification",
        kind: "donut",
        valueLabel: "Leads",
        data: [
          {
            name: "Hot",
            value: hot,
            color: "var(--chart-4)",
            filterTag: { key: "classification", value: "Hot", label: "Hot Leads" },
          },
          {
            name: "Warm",
            value: warm,
            color: "var(--chart-3)",
            filterTag: { key: "classification", value: "Warm", label: "Warm Leads" },
          },
          {
            name: "Cold",
            value: cold,
            color: "var(--chart-6)",
            filterTag: { key: "classification", value: "Cold", label: "Cold Leads" },
          },
          ...(leads.length - hot - warm - cold > 0
            ? [
                {
                  name: "Unspecified",
                  value: leads.length - hot - warm - cold,
                  color: "var(--muted-foreground)",
                  filterTag: { key: "classification", value: "Unspecified", label: "Unspecified" },
                },
              ]
            : []),
        ].filter((d) => d.value > 0),
      },
      {
        id: "lead-ageing",
        title: "Lead Ageing Distribution",
        subtitle: "Days since enquiry date",
        kind: "bar",
        valueLabel: "Leads",
        data: SHORT_AGE_ORDER.map((k) => ({
          name: k,
          value: ageMap.get(k) ?? 0,
          filterTag: { key: "age", value: k, label: `Age ${k}` },
        })).filter((d) => d.name !== "No date" || d.value > 0),
      },
    ],
    matrices: [
      {
        id: "lead-fup-matrix",
        title: "Lead Follow-up Matrix",
        subtitle: "Click any row to inspect matching customer leads",
        primaryHeader: "Follow-up Status",
        countHeader: "Leads",
        pctHeader: "Share",
        rows: followUpMatrix,
      },
      {
        id: "lead-source-matrix",
        title: "Lead Source-wise Analysis",
        primaryHeader: "Source",
        countHeader: "Leads",
        pctHeader: "Share",
        rows: sourceMatrix,
      },
      {
        id: "lead-exec-matrix",
        title: "Sales Executive-wise Analysis",
        primaryHeader: "Executive",
        countHeader: "Leads",
        secondaryHeader: "Booked",
        tertiaryHeader: "Overdue",
        pctHeader: "Conv %",
        rows: execMatrix,
      },
    ],
    columns: [
      { key: "enquiryNo", label: "Enquiry #" },
      { key: "customer", label: "Customer" },
      { key: "mobile", label: "Mobile" },
      { key: "model", label: "Model" },
      { key: "classification", label: "Temp" },
      { key: "source", label: "Source" },
      { key: "executive", label: "Executive" },
      { key: "branch", label: "Branch" },
      { key: "followUp", label: "Follow-up" },
      { key: "nextFollowUp", label: "Next Date" },
      { key: "age", label: "Age", align: "right" },
    ],
    records,
    notes,
  };
}

/* ── 2. BOOKING DRILLDOWN ─────────────────────────────────────────────────── */

function buildBookingDrilldown(
  data: OverviewDataset,
  filters: FlowFilters,
  range: DateRange,
  todayYmd: string,
  pipeline: ReturnType<typeof computePipelineStages>,
): StageDrilldownData {
  const { lookups } = data;
  const scoped = data.bookings.filter((b) => {
    if (!inDateRange(b.booking_date ?? b.created_at, filters, range)) return false;
    if (!matchesPlaceFilters(b.dealer_id, b.location_id, filters)) return false;
    const names = resolveVehicleNames(
      { unitId: b.vehicle_unit_id, variantId: b.vehicle_variant_id, colourId: b.colour_id },
      lookups,
    );
    if (!matchesProductFilters(names, filters)) return false;
    if (
      !matchesExecFilter(
        b.booked_by_employee_id,
        b.booked_by ?? null,
        filters,
        lookups.employeesById,
      )
    )
      return false;
    return true;
  });

  // Consistent booking population: Gross = all filtered, Cancelled = cancelled status, Net = Gross - Cancelled
  const grossCount = scoped.length;
  const cancelledBookings = scoped.filter((b) => isCancelledStatus(b.status));
  const netBookings = scoped.filter((b) => !isCancelledStatus(b.status));
  const pendingAllocation = netBookings.filter((b) => pipeline.isCurrent(b.id));
  const allocatedBookings = netBookings.filter((b) => !pipeline.isCurrent(b.id));
  const overdueBookings = pendingAllocation.filter((b) => {
    if (b.expected_delivery_date && b.expected_delivery_date.slice(0, 10) < todayYmd) return true;
    const age = daysBetweenToday(b.booking_date ?? b.created_at, todayYmd);
    return age != null && age > 15;
  });
  const overdueIdSet = new Set(overdueBookings.map((b) => b.id));

  const cancellationRate = safePct(cancelledBookings.length, grossCount) ?? 0;
  // Booking-to-Allocation conversion uses Net Bookings as denominator with consistent booking cohort
  const convPct = safePct(allocatedBookings.length, netBookings.length) ?? 0;

  const enriched = scoped.map((b) => {
    const names = resolveVehicleNames(
      { unitId: b.vehicle_unit_id, variantId: b.vehicle_variant_id, colourId: b.colour_id },
      lookups,
    );
    const isCancel = isCancelledStatus(b.status);
    const state = isCancel
      ? "Cancelled"
      : pipeline.isCurrent(b.id)
        ? "Pending Allocation"
        : "Allocated";
    const isOverdue = !isCancel && overdueIdSet.has(b.id);
    const age = daysBetweenToday(b.booking_date ?? b.created_at, todayYmd);
    const executive = cleanLabel(
      (b.booked_by_employee_id ? lookups.employeesById.get(b.booked_by_employee_id)?.name : null) ??
        b.booked_by,
      "Unassigned",
    );
    const cancelReason = isCancel ? cleanLabel(b.notes, "Not specified") : "—";
    return { row: b, ...names, isCancel, state, isOverdue, age, executive, cancelReason };
  });

  const netEnriched = enriched.filter((x) => !x.isCancel);
  const cancelledEnriched = enriched.filter((x) => x.isCancel);

  // Current Pending Booking Ageing – All Dates (ignores global date range; applies dealer, branch, model, variant, colour, executive filters)
  // Excludes cancelled AND completed/allocated/invoiced bookings.
  const allDatePendingBookings = data.bookings.filter((b) => {
    if (isCancelledStatus(b.status)) return false;
    if (isCompletedOrClosedBookingStatus(b.status)) return false;
    if (!pipeline.isCurrent(b.id)) return false;
    if (!matchesPlaceFilters(b.dealer_id, b.location_id, filters)) return false;
    const names = resolveVehicleNames(
      { unitId: b.vehicle_unit_id, variantId: b.vehicle_variant_id, colourId: b.colour_id },
      lookups,
    );
    if (!matchesProductFilters(names, filters)) return false;
    if (
      !matchesExecFilter(
        b.booked_by_employee_id,
        b.booked_by ?? null,
        filters,
        lookups.employeesById,
      )
    ) {
      return false;
    }
    return true;
  });

  const pendingAgeingEnriched = allDatePendingBookings.map((b) => {
    const names = resolveVehicleNames(
      { unitId: b.vehicle_unit_id, variantId: b.vehicle_variant_id, colourId: b.colour_id },
      lookups,
    );
    const bookingYmd = (b.booking_date ?? b.created_at ?? "").slice(0, 10);
    const age = daysBetweenToday(bookingYmd, todayYmd);
    const bucket = bookingAgeBucket(age);
    const branch = formatLocCode(b.location_id ?? b.dealer_id, lookups.locationsById);
    const executive = cleanLabel(
      (b.booked_by_employee_id ? lookups.employeesById.get(b.booked_by_employee_id)?.name : null) ??
        b.booked_by,
      "Unassigned",
    );
    const rawStatus = cleanLabel(b.status, "Pending Allocation");
    return { row: b, ...names, bookingYmd, age, bucket, branch, executive, rawStatus };
  });

  const pendingAgeBucketCounts = new Map<BookingAgeBucketKey, number>(
    BOOKING_AGEING_BUCKETS.map((bk) => [bk.key, 0]),
  );
  let ageSum = 0;
  let ageKnownCount = 0;
  let oldestAgeDays: number | null = null;
  let oldestBookingId: string | null = null;
  for (const p of pendingAgeingEnriched) {
    if (p.bucket !== "no_date") {
      pendingAgeBucketCounts.set(p.bucket, (pendingAgeBucketCounts.get(p.bucket) ?? 0) + 1);
    }
    if (p.age != null) {
      ageSum += p.age;
      ageKnownCount++;
      if (oldestAgeDays == null || p.age > oldestAgeDays) {
        oldestAgeDays = p.age;
        oldestBookingId = p.row.id;
      }
    }
  }
  const avgPendingAge = ageKnownCount > 0 ? ageSum / ageKnownCount : 0;
  const over30Count = pendingAgeBucketCounts.get("31+d") ?? 0;

  const ageingBucketMatrixRows: StageMatrixRow[] = BOOKING_AGEING_BUCKETS.map((bk) => {
    const count = pendingAgeBucketCounts.get(bk.key) ?? 0;
    return {
      key: `ageing-bucket::${bk.key}`,
      label: bk.label,
      subLabel: bk.duration,
      count,
      pct: safePct(count, pendingAgeingEnriched.length) ?? 0,
      tone: bk.key === "31+d" && count > 0 ? "bad" : bk.tone,
      filterTag: {
        key: "ageBucket",
        value: bk.key,
        label: `Pending Ageing: ${bk.label} (${bk.duration})`,
        recordSet: "pendingAgeing",
      },
    };
  });

  const buildBookingAgeingPivot = (
    id: string,
    title: string,
    rowHeader: string,
    dimKey: "model" | "branch" | "executive",
    includeSummaryStats: boolean,
  ): StagePivotTable => {
    const groupMap = new Map<
      string,
      { label: string; buckets: Record<BookingAgeBucketKey, number>; total: number }
    >();
    const totals: Record<BookingAgeBucketKey, number> = {
      "0-1d": 0,
      "2-7d": 0,
      "8-15d": 0,
      "16-30d": 0,
      "31+d": 0,
    };

    for (const p of pendingAgeingEnriched) {
      const dimVal = p[dimKey];
      const cur = groupMap.get(dimVal) ?? {
        label: dimVal,
        buckets: { "0-1d": 0, "2-7d": 0, "8-15d": 0, "16-30d": 0, "31+d": 0 },
        total: 0,
      };
      if (p.bucket !== "no_date") {
        cur.buckets[p.bucket] += 1;
        totals[p.bucket] += 1;
      }
      cur.total += 1;
      groupMap.set(dimVal, cur);
    }

    const sortedGroups = Array.from(groupMap.values()).sort(
      (a, b) =>
        b.buckets["31+d"] - a.buckets["31+d"] ||
        b.total - a.total ||
        a.label.localeCompare(b.label),
    );

    const rows: StagePivotRow[] = sortedGroups.map((g) => ({
      key: `${id}::${g.label}`,
      label: g.label,
      cells: [
        ...BOOKING_AGEING_BUCKETS.map((bk) => {
          const val = g.buckets[bk.key];
          return {
            value: val,
            tone: bk.key === "31+d" && val > 0 ? ("bad" as const) : ("neutral" as const),
            filterTag:
              val > 0
                ? {
                    key: `${dimKey}Age`,
                    value: `${g.label}::${bk.key}`,
                    label: `${g.label} · ${bk.duration}`,
                    recordSet: "pendingAgeing",
                  }
                : undefined,
          };
        }),
        {
          value: g.total,
          tone: g.buckets["31+d"] > 0 ? ("warn" as const) : ("neutral" as const),
          filterTag: {
            key: dimKey,
            value: g.label,
            label: `Pending (${g.label})`,
            recordSet: "pendingAgeing",
          },
        },
      ],
    }));

    if (pendingAgeingEnriched.length > 0) {
      rows.push({
        key: `${id}::__total__`,
        label: "Total Pending",
        isTotal: true,
        cells: [
          ...BOOKING_AGEING_BUCKETS.map((bk) => {
            const val = totals[bk.key];
            return {
              value: val,
              tone: bk.key === "31+d" && val > 0 ? ("bad" as const) : ("neutral" as const),
              filterTag:
                val > 0
                  ? {
                      key: "ageBucket",
                      value: bk.key,
                      label: `All Pending · ${bk.duration}`,
                      recordSet: "pendingAgeing",
                    }
                  : undefined,
            };
          }),
          {
            value: pendingAgeingEnriched.length,
            tone: over30Count > 0 ? ("bad" as const) : ("good" as const),
            filterTag: {
              key: "allPending",
              value: "all",
              label: "All Pending Bookings (All Dates)",
              recordSet: "pendingAgeing",
            },
          },
        ],
      });
    }

    return {
      id,
      title,
      subtitle: "Age = Current Date − Original Booking Date (excludes cancelled & completed)",
      badge: "All Dates",
      summaryStats: includeSummaryStats
        ? [
            {
              label: "Pending (All Dates)",
              value: pendingAgeingEnriched.length,
              tone: pendingAgeingEnriched.length > 0 ? "warn" : "good",
              filterTag: {
                key: "allPending",
                value: "all",
                label: "All Pending Bookings (All Dates)",
                recordSet: "pendingAgeing",
              },
            },
            {
              label: "Oldest Pending",
              value: oldestAgeDays != null ? `${oldestAgeDays}d` : "—",
              tone: oldestAgeDays != null && oldestAgeDays > 30 ? "bad" : "neutral",
              filterTag: oldestBookingId
                ? {
                    key: "bookingId",
                    value: oldestBookingId,
                    label: `Oldest Pending Booking (${oldestAgeDays}d)`,
                    recordSet: "pendingAgeing",
                  }
                : undefined,
            },
            {
              label: "Avg Pending Age",
              value: ageKnownCount > 0 ? `${avgPendingAge.toFixed(1)}d` : "—",
              tone: avgPendingAge > 30 ? "bad" : avgPendingAge > 15 ? "warn" : "neutral",
            },
            {
              label: "31+ Days",
              value: over30Count,
              tone: over30Count > 0 ? "bad" : "good",
              filterTag:
                over30Count > 0
                  ? {
                      key: "ageBucket",
                      value: "31+d",
                      label: "Pending Bookings 31+ Days",
                      recordSet: "pendingAgeing",
                    }
                  : undefined,
            },
          ]
        : undefined,
      rowHeader,
      columns: [
        ...BOOKING_AGEING_BUCKETS.map((bk) => ({
          key: bk.key,
          label: bk.short,
          tone: bk.key === "31+d" ? ("bad" as const) : undefined,
        })),
        { key: "total", label: "Total" },
      ],
      rows,
    };
  };

  const pendingAgeingRecords: DrilldownRecord[] = pendingAgeingEnriched
    .slice()
    .sort((a, b) => (b.age ?? -1) - (a.age ?? -1))
    .map((p) => ({
      id: p.row.id,
      statusTone:
        p.bucket === "31+d"
          ? "bad"
          : p.bucket === "16-30d" || p.bucket === "8-15d"
            ? "warn"
            : "good",
      cells: {
        number: cleanLabel(p.row.number, p.row.id.slice(0, 8)),
        date: p.bookingYmd || "—",
        customer: cleanLabel(p.row.customer_name, "Unknown"),
        model: p.model,
        variant: p.variant,
        colour: p.colour,
        branch: p.branch,
        executive: p.executive,
        status: p.rawStatus,
        age: p.age != null ? `${p.age}d` : "—",
      },
      filterTags: {
        allPending: "all",
        bookingId: p.row.id,
        ageBucket: p.bucket,
        model: p.model,
        branch: p.branch,
        executive: p.executive,
        modelAge: `${p.model}::${p.bucket}`,
        branchAge: `${p.branch}::${p.bucket}`,
        executiveAge: `${p.executive}::${p.bucket}`,
      },
    }));

  const pendingAgeingColumns: DrilldownColumn[] = [
    { key: "number", label: "Booking #" },
    { key: "customer", label: "Customer" },
    { key: "date", label: "Booking Date" },
    { key: "age", label: "Booking Age", align: "right" },
    { key: "model", label: "Model" },
    { key: "variant", label: "Variant" },
    { key: "colour", label: "Colour" },
    { key: "branch", label: "Branch" },
    { key: "executive", label: "Executive" },
    { key: "status", label: "Status" },
  ];

  // Active Net Booking matrices
  const modelMatrix = tallyMatrix(
    netEnriched.map((e) => ({ label: e.model, filterKey: "netModel", filterValue: e.model })),
    netEnriched.length,
  );
  const variantColourMatrix = tallyMatrix(
    netEnriched.map((e) => ({
      label: `${e.variant} · ${e.colour}`,
      subLabel: e.model,
      filterKey: "netVariantColour",
      filterValue: `${e.variant}::${e.colour}`,
    })),
    netEnriched.length,
  );

  // Cancellation breakdown matrices (cancelled bookings only)
  const cancelReasonMatrix = tallyMatrix(
    cancelledEnriched.map((e) => ({
      label: e.cancelReason,
      filterKey: "cancelReason",
      filterValue: e.cancelReason,
    })),
    cancelledEnriched.length,
  );
  const cancelModelMatrix = tallyMatrix(
    cancelledEnriched.map((e) => ({
      label: e.model,
      filterKey: "cancelModel",
      filterValue: e.model,
    })),
    cancelledEnriched.length,
  );
  const cancelExecMatrix = tallyMatrix(
    cancelledEnriched.map((e) => ({
      label: e.executive,
      filterKey: "cancelExec",
      filterValue: e.executive,
    })),
    cancelledEnriched.length,
  );

  const records: DrilldownRecord[] = enriched.map(
    ({
      row: b,
      model,
      variant,
      colour,
      isCancel,
      state,
      isOverdue,
      age,
      executive,
      cancelReason,
    }) => {
      const bucket = ageBucketShort(age);
      return {
        id: b.id,
        statusTone:
          isCancel || isOverdue ? "bad" : state === "Pending Allocation" ? "warn" : "good",
        cells: {
          number: cleanLabel(b.number, b.id.slice(0, 8)),
          date: (b.booking_date ?? "").slice(0, 10) || "—",
          customer: cleanLabel(b.customer_name, "Unknown"),
          phone: cleanLabel(b.customer_phone, "—"),
          model,
          variant,
          colour,
          branch: formatLocCode(b.location_id ?? b.dealer_id, lookups.locationsById),
          executive,
          state: isOverdue ? "Overdue" : state,
          reason: cancelReason,
          age: age != null ? `${age}d` : "—",
        },
        filterTags: {
          population: isCancel ? ["Gross", "Cancelled"] : ["Gross", "Net"],
          state,
          overdue: isOverdue ? "Overdue" : "Not Overdue",
          netModel: isCancel ? "" : model,
          netVariantColour: isCancel ? "" : `${variant}::${colour}`,
          cancelReason: isCancel ? cancelReason : "",
          cancelModel: isCancel ? model : "",
          cancelExec: isCancel ? executive : "",
          age: isCancel ? "" : bucket,
        },
      };
    },
  );

  const notes: string[] = [
    "Net Bookings = Gross Bookings minus Cancelled Bookings (selected date range). Cancelled bookings are excluded from Pending Allocation, Overdue Bookings, and the Booking → Allocation conversion denominator.",
    "Current Pending Booking Ageing – All Dates measures age as Current Date minus Original Booking Date across all active pending bookings regardless of the selected date range, excluding cancelled and completed/allocated bookings.",
  ];
  if (cancelledEnriched.some((c) => c.cancelReason === "Not specified")) {
    notes.push(
      'Cancellation Reason reads `sales_bookings.notes` (the schema has no separate cancellation_reason column); cancelled bookings without notes appear as "Not specified".',
    );
  }

  return {
    stage: "booking",
    flow: "sales",
    title: "Booking Analytics & Cancellations",
    subtitle: `${fmtNumber(netBookings.length)} net (${fmtNumber(grossCount)} gross · ${fmtNumber(cancelledBookings.length)} cancelled) · ${fmtPct(convPct)} converted`,
    totalCount: netBookings.length,
    kpis: [
      {
        key: "gross",
        label: "Gross Bookings",
        value: grossCount,
        sub: "Includes cancelled",
        tone: "neutral",
        filterTag: { key: "population", value: "Gross", label: "Gross Bookings (All)" },
      },
      {
        key: "cancelled",
        label: "Cancelled Bookings",
        value: cancelledBookings.length,
        sub: `${fmtPct(cancellationRate)} cancel rate`,
        tone: cancelledBookings.length ? "bad" : "neutral",
        filterTag: { key: "population", value: "Cancelled", label: "Cancelled Bookings" },
      },
      {
        key: "net",
        label: "Net Bookings",
        value: netBookings.length,
        sub: "Gross − Cancelled",
        tone: "good",
        filterTag: { key: "population", value: "Net", label: "Net Bookings" },
      },
      {
        key: "allocated",
        label: "Allocated Bookings",
        value: allocatedBookings.length,
        sub: `${fmtPct(convPct)} of Net`,
        tone: "good",
        filterTag: { key: "state", value: "Allocated", label: "Allocated Bookings" },
      },
      {
        key: "pending",
        label: "Pending Allocation",
        value: pendingAllocation.length,
        sub: "Active unallocated",
        tone: pendingAllocation.length ? "warn" : "good",
        filterTag: { key: "state", value: "Pending Allocation", label: "Pending Allocation" },
      },
      {
        key: "overdue",
        label: "Overdue Bookings",
        value: overdueBookings.length,
        sub: "Excludes cancelled",
        tone: overdueBookings.length ? "bad" : "good",
        filterTag: { key: "overdue", value: "Overdue", label: "Overdue Bookings" },
      },
      {
        key: "cancelRate",
        label: "Cancellation Rate",
        value: fmtPct(cancellationRate),
        sub: `${cancelledBookings.length} of ${grossCount} gross`,
        tone: cancellationRate > 10 ? "bad" : cancellationRate > 0 ? "warn" : "good",
        filterTag: { key: "population", value: "Cancelled", label: "Cancelled Bookings" },
      },
      {
        key: "conv",
        label: "Booking → Allocation",
        value: fmtPct(convPct),
        sub: `${allocatedBookings.length} of ${netBookings.length} net`,
        tone: convPct >= 50 ? "good" : "warn",
        filterTag: { key: "state", value: "Allocated", label: "Allocated Bookings" },
      },
    ],
    charts: [],
    pivotTables: [
      buildBookingAgeingPivot(
        "booking-ageing-model",
        "Current Pending Booking Ageing – All Dates (Model-wise)",
        "Model",
        "model",
        true,
      ),
      buildBookingAgeingPivot(
        "booking-ageing-branch",
        "Branch-wise Pending Booking Ageing (All Dates)",
        "Branch",
        "branch",
        false,
      ),
      buildBookingAgeingPivot(
        "booking-ageing-exec",
        "Executive-wise Pending Booking Ageing (All Dates)",
        "Executive",
        "executive",
        false,
      ),
    ],
    matrices: [
      {
        id: "booking-ageing-buckets",
        title: "Current Pending Booking Ageing – All Dates",
        subtitle: `Oldest: ${oldestAgeDays != null ? `${oldestAgeDays}d` : "—"} · Avg: ${ageKnownCount > 0 ? `${avgPendingAge.toFixed(1)}d` : "—"} · 31+d highlighted in red`,
        badge: "All Dates",
        primaryHeader: "Booking Age Bucket",
        countHeader: "Pending",
        pctHeader: "Share",
        rows: ageingBucketMatrixRows,
      },
      {
        id: "booking-cancel-reason",
        title: "Cancellation Reason-wise Matrix",
        subtitle: "Cancelled bookings grouped by recorded cancellation note/reason",
        primaryHeader: "Cancellation Reason",
        countHeader: "Cancelled",
        pctHeader: "Share",
        rows: cancelReasonMatrix.map((r) => ({ ...r, tone: "bad" as const })),
      },
      {
        id: "booking-cancel-model",
        title: "Model-wise Cancellation Matrix",
        subtitle: "Cancelled bookings grouped by vehicle model",
        primaryHeader: "Model",
        countHeader: "Cancelled",
        pctHeader: "Share",
        rows: cancelModelMatrix.map((r) => ({ ...r, tone: "bad" as const })),
      },
      {
        id: "booking-cancel-exec",
        title: "Executive-wise Cancellation Matrix",
        subtitle: "Cancelled bookings grouped by sales executive",
        primaryHeader: "Executive",
        countHeader: "Cancelled",
        pctHeader: "Share",
        rows: cancelExecMatrix.map((r) => ({ ...r, tone: "bad" as const })),
      },
      {
        id: "booking-model",
        title: "Model-wise Booking Matrix (Net)",
        primaryHeader: "Model",
        countHeader: "Net Bookings",
        pctHeader: "Share",
        rows: modelMatrix,
      },
      {
        id: "booking-variant-colour",
        title: "Variant & Colour-wise Bookings (Net)",
        primaryHeader: "Variant · Colour",
        countHeader: "Net Bookings",
        pctHeader: "Share",
        rows: variantColourMatrix,
      },
    ],
    extraRecordSets: {
      pendingAgeing: {
        title: "Pending Booking Ageing Records (All Dates)",
        subtitle:
          "Active bookings awaiting allocation across all dates (excludes cancelled & completed)",
        columns: pendingAgeingColumns,
        records: pendingAgeingRecords,
      },
    },
    columns: [
      { key: "number", label: "Booking #" },
      { key: "date", label: "Date" },
      { key: "customer", label: "Customer" },
      { key: "phone", label: "Mobile" },
      { key: "model", label: "Model" },
      { key: "variant", label: "Variant" },
      { key: "colour", label: "Colour" },
      { key: "branch", label: "Branch" },
      { key: "executive", label: "Executive" },
      { key: "state", label: "State" },
      { key: "reason", label: "Cancel Reason" },
      { key: "age", label: "Age", align: "right" },
    ],
    records,
    notes,
  };
}

/* ── 3. ALLOCATION DRILLDOWN ──────────────────────────────────────────────── */

function buildAllocationDrilldown(
  data: OverviewDataset,
  filters: FlowFilters,
  range: DateRange,
  todayYmd: string,
  pipeline: ReturnType<typeof computePipelineStages>,
): StageDrilldownData {
  const { lookups } = data;
  const scopedAllocs = data.allocations.filter((a) => {
    if (isCancelledStatus(a.status)) return false;
    if (!inDateRange(a.allocation_date ?? a.created_at, filters, range)) return false;
    if (!matchesPlaceFilters(a.dealer_id, a.location_id, filters)) return false;
    const names = resolveVehicleNames(
      {
        unitId: a.vehicle_unit_id,
        modelId: a.vehicle_model_id,
        variantId: a.vehicle_variant_id,
        colourId: a.colour_id,
      },
      lookups,
    );
    if (!matchesProductFilters(names, filters)) return false;
    if (!matchesExecFilter(a.booked_by_employee_id, null, filters, lookups.employeesById))
      return false;
    return true;
  });

  const allocatedBookings = scopedAllocs.filter((a) => !!a.booking_id).length;
  const pendingAllocs = scopedAllocs.filter((a) => pipeline.isCurrent(a.id));

  // Unallocated open bookings (current open booking backlog matching place/product/exec)
  const unallocatedOpenBookings = data.bookings.filter((b) => {
    if (isCancelledStatus(b.status) || !pipeline.isCurrent(b.id)) return false;
    if (!matchesPlaceFilters(b.dealer_id, b.location_id, filters)) return false;
    const names = resolveVehicleNames(
      { unitId: b.vehicle_unit_id, variantId: b.vehicle_variant_id, colourId: b.colour_id },
      lookups,
    );
    if (!matchesProductFilters(names, filters)) return false;
    if (!matchesExecFilter(b.booked_by_employee_id, null, filters, lookups.employeesById))
      return false;
    return true;
  });

  // Available unallocated physical stock per model vs open booking demand
  const availByModel = new Map<string, number>();
  for (const u of data.units) {
    if (!isPhysicalStockUnit(u, data.invoicedUnitIds)) continue;
    if (unitBucket(u) !== "available") continue;
    if (!matchesPlaceFilters(u.dealer_id, u.location_id, filters)) continue;
    const names = resolveVehicleNames(
      {
        unitId: u.id,
        modelName: u.model_name,
        variantName: u.model_variant,
        colourName: u.colour_name,
      },
      lookups,
    );
    if (!matchesProductFilters(names, filters)) continue;
    availByModel.set(names.model, (availByModel.get(names.model) ?? 0) + 1);
  }
  const openDemandByModel = new Map<string, number>();
  for (const b of unallocatedOpenBookings) {
    const names = resolveVehicleNames(
      { unitId: b.vehicle_unit_id, variantId: b.vehicle_variant_id, colourId: b.colour_id },
      lookups,
    );
    openDemandByModel.set(names.model, (openDemandByModel.get(names.model) ?? 0) + 1);
  }
  const allDemandModels = new Set([...openDemandByModel.keys(), ...availByModel.keys()]);
  const availabilityVsDemand: StageMatrixRow[] = Array.from(allDemandModels)
    .map((model) => {
      const demand = openDemandByModel.get(model) ?? 0;
      const avail = availByModel.get(model) ?? 0;
      const net = avail - demand;
      return {
        key: `avail::${model}`,
        label: model,
        count: demand,
        secondary: avail,
        tertiary: net,
        tone: net < 0 ? ("bad" as const) : demand > 0 ? ("good" as const) : ("neutral" as const),
        filterTag: { key: "model", value: model, label: model },
      };
    })
    .filter((r) => r.count > 0 || (r.secondary ?? 0) > 0)
    .sort((a, b) => b.count - a.count || (b.secondary ?? 0) - (a.secondary ?? 0));

  // Build chassis-number lookup and booking lookup for accurate Allocation Fitting Analysis
  const unitsByChassis = new Map<string, FlowVehicleUnitRow>();
  for (const u of data.units) {
    const k = normChassis(u.frame_number);
    if (k && !unitsByChassis.has(k)) unitsByChassis.set(k, u);
  }
  const bookingsById = new Map<string, FlowBookingRow>(data.bookings.map((b) => [b.id, b]));

  // Deduplicate allocated vehicles by unique vehicle_unit_id / chassis number / allocation id
  const seenVehicleKeys = new Set<string>();
  const dedupedAllocs: FlowAllocationRow[] = [];
  for (const a of scopedAllocs) {
    const unit =
      (a.vehicle_unit_id ? lookups.unitsById.get(a.vehicle_unit_id) : undefined) ??
      (a.frame_number ? unitsByChassis.get(normChassis(a.frame_number)) : undefined);
    const vehicleKey = unit?.id ?? (normChassis(a.frame_number) || a.id);
    if (seenVehicleKeys.has(vehicleKey)) continue;
    seenVehicleKeys.add(vehicleKey);
    dedupedAllocs.push(a);
  }
  const duplicateAllocSkipped = scopedAllocs.length - dedupedAllocs.length;

  const enriched = dedupedAllocs.map((a) => {
    const unit =
      (a.vehicle_unit_id ? lookups.unitsById.get(a.vehicle_unit_id) : undefined) ??
      (a.frame_number ? unitsByChassis.get(normChassis(a.frame_number)) : undefined);
    const names = resolveVehicleNames(
      {
        unitId: unit?.id ?? a.vehicle_unit_id,
        modelId: a.vehicle_model_id,
        variantId: a.vehicle_variant_id,
        colourId: a.colour_id,
        modelName: unit?.model_name,
        variantName: unit?.model_variant,
        colourName: unit?.colour_name,
      },
      lookups,
    );
    const booking = a.booking_id ? bookingsById.get(a.booking_id) : undefined;
    const state = pipeline.isCurrent(a.id) ? "Pending Invoice" : "Invoiced / Progressed";
    const age = daysBetweenToday(a.allocation_date ?? a.created_at, todayYmd);
    const fitting = classifyFittingStatus(unit);
    const fittingGroup = fitting.isFullFitted ? "Full Fitted" : "Not Full Fitted";
    const pendingFittingDays = fitting.isFullFitted ? null : age;
    const branch = formatLocCode(a.location_id ?? a.dealer_id, lookups.locationsById);
    const emp = a.booked_by_employee_id
      ? lookups.employeesById.get(a.booked_by_employee_id)?.name
      : null;
    const executive = cleanLabel(emp, "Unassigned");
    const chassis = cleanLabel(a.frame_number ?? unit?.frame_number, "—");
    return {
      row: a,
      unit,
      booking,
      ...names,
      state,
      age,
      fitting,
      fittingGroup,
      pendingFittingDays,
      branch,
      executive,
      chassis,
    };
  });

  const totalAllocatedVehicles = enriched.length;
  const allocFullFitted = enriched.filter((e) => e.fitting.isFullFitted).length;
  const allocNotFullFitted = totalAllocatedVehicles - allocFullFitted;
  const allocUnknownFitting = enriched.filter((e) => e.fitting.isUnknown).length;
  const fittingCompletionPct = safePct(allocFullFitted, totalAllocatedVehicles) ?? 0;

  const ageMap = new Map<string, number>(SHORT_AGE_ORDER.map((k) => [k, 0]));
  for (const e of enriched) {
    const b = ageBucketShort(e.age);
    ageMap.set(b, (ageMap.get(b) ?? 0) + 1);
  }

  const buildAllocFittingPivot = (
    id: string,
    title: string,
    rowHeader: string,
    dimKey: "model" | "variant" | "colour" | "branch",
  ): StagePivotTable => {
    const groups = new Map<
      string,
      { label: string; subLabel?: string; total: number; fullFit: number; notFit: number }
    >();
    for (const e of enriched) {
      const key = e[dimKey];
      const cur = groups.get(key) ?? {
        label: key,
        subLabel: dimKey === "variant" ? e.model : undefined,
        total: 0,
        fullFit: 0,
        notFit: 0,
      };
      cur.total += 1;
      if (e.fitting.isFullFitted) cur.fullFit += 1;
      else cur.notFit += 1;
      groups.set(key, cur);
    }

    const sorted = Array.from(groups.values()).sort(
      (a, b) => b.notFit - a.notFit || b.total - a.total || a.label.localeCompare(b.label),
    );

    const rows: StagePivotRow[] = sorted.map((g) => {
      const pct = safePct(g.fullFit, g.total) ?? 0;
      return {
        key: `${id}::${g.label}`,
        label: g.label,
        subLabel: g.subLabel,
        cells: [
          {
            value: g.total,
            filterTag: { key: dimKey, value: g.label, label: `${rowHeader}: ${g.label}` },
          },
          {
            value: g.fullFit,
            tone: g.fullFit > 0 ? "good" : "neutral",
            filterTag:
              g.fullFit > 0
                ? {
                    key: `${dimKey}Fit`,
                    value: `${g.label}::Full Fitted`,
                    label: `${g.label} · Full Fitted`,
                  }
                : undefined,
          },
          {
            value: g.notFit,
            tone: g.notFit > 0 ? "bad" : "good",
            filterTag:
              g.notFit > 0
                ? {
                    key: `${dimKey}Fit`,
                    value: `${g.label}::Not Full Fitted`,
                    label: `${g.label} · Not Full Fitted`,
                  }
                : undefined,
          },
          {
            value: fmtPct(pct),
            tone: pct >= 80 ? "good" : pct >= 50 ? "warn" : "bad",
          },
        ],
      };
    });

    if (totalAllocatedVehicles > 0) {
      rows.push({
        key: `${id}::__total__`,
        label: "Total",
        isTotal: true,
        cells: [
          {
            value: totalAllocatedVehicles,
            filterTag: { key: "allocAll", value: "all", label: "All Allocated Vehicles" },
          },
          {
            value: allocFullFitted,
            tone: "good",
            filterTag: {
              key: "fittingGroup",
              value: "Full Fitted",
              label: "Allocated & Full Fitted",
            },
          },
          {
            value: allocNotFullFitted,
            tone: allocNotFullFitted > 0 ? "bad" : "good",
            filterTag: {
              key: "fittingGroup",
              value: "Not Full Fitted",
              label: "Allocated & Not Full Fitted",
            },
          },
          {
            value: fmtPct(fittingCompletionPct),
            tone: fittingCompletionPct >= 80 ? "good" : fittingCompletionPct >= 50 ? "warn" : "bad",
          },
        ],
      });
    }

    return {
      id,
      title,
      subtitle: "Current fitting status matched by vehicle unit ID / chassis number",
      badge: "Fitting Comparison",
      rowHeader,
      columns: [
        { key: "total", label: "Allocated" },
        { key: "fullFit", label: "Full Fit", tone: "good" },
        { key: "notFit", label: "Not Fit", tone: "bad" },
        { key: "pct", label: "Fit %" },
      ],
      rows,
    };
  };

  const modelMatrix = tallyMatrix(
    enriched.map((e) => ({ label: e.model, filterKey: "model", filterValue: e.model })),
    enriched.length,
  );
  const colourMatrix = tallyMatrix(
    enriched.map((e) => ({ label: e.colour, filterKey: "colour", filterValue: e.colour })),
    enriched.length,
  );

  const records: DrilldownRecord[] = enriched.map(
    ({
      row: a,
      booking,
      model,
      variant,
      colour,
      state,
      age,
      fitting,
      fittingGroup,
      pendingFittingDays,
      branch,
      executive,
      chassis,
    }) => ({
      id: a.id,
      statusTone: !fitting.isFullFitted
        ? age != null && age > 7
          ? "bad"
          : "warn"
        : state === "Pending Invoice"
          ? "warn"
          : "good",
      cells: {
        customer: cleanLabel(a.customer_name, "Unknown"),
        bookingNo: cleanLabel(booking?.number, a.booking_id ? a.booking_id.slice(0, 8) : "—"),
        bookingDate: (booking?.booking_date ?? "").slice(0, 10) || "—",
        date: (a.allocation_date ?? "").slice(0, 10) || "—",
        model,
        variant,
        colour,
        frame: chassis,
        fittingStatus: fitting.label,
        fittingDate: "—",
        pendingFitDays: pendingFittingDays != null ? `${pendingFittingDays}d` : "—",
        branch,
        executive,
        state,
      },
      filterTags: {
        allocAll: "all",
        state,
        fittingGroup,
        fittingLabel: fitting.label,
        model,
        variant,
        colour,
        branch,
        modelFit: `${model}::${fittingGroup}`,
        variantFit: `${variant}::${fittingGroup}`,
        colourFit: `${colour}::${fittingGroup}`,
        branchFit: `${branch}::${fittingGroup}`,
        age: ageBucketShort(age),
        linkedBooking: a.booking_id ? "Allocated Booking" : "Direct Allocation",
      },
    }),
  );

  const allocNotes: string[] = [
    "Allocation Fitting Analysis reflects the current fitting status from `vehicle_units` matched by `vehicle_unit_id` (with normalized chassis number fallback) for the selected allocated vehicle population.",
    "Vehicles without a confirmed `Full Fitting` status (including `Unfitted`, blank/unknown status, or unlinked units) are classified as Not Full Fitted.",
    "`vehicle_units` does not store a dedicated `fitting_completed_at` timestamp column; Fitting Completed displays `—`, and Pending Fitting Days is calculated from Allocation Date to Current Date for unfitted vehicles.",
  ];
  if (duplicateAllocSkipped > 0) {
    allocNotes.push(
      `Deduplicated ${duplicateAllocSkipped} duplicate allocation record(s) referencing the same vehicle/chassis.`,
    );
  }
  if (allocUnknownFitting > 0) {
    allocNotes.push(
      `${allocUnknownFitting} allocated vehicle(s) have missing/unknown fitting status or no linked stock unit and are explicitly shown under Not Full Fitted.`,
    );
  }

  return {
    stage: "allocation",
    flow: "sales",
    title: "Allocation & Fitting Analysis",
    subtitle: `${fmtNumber(totalAllocatedVehicles)} allocated vehicles · ${fmtNumber(allocFullFitted)} full fitted (${fmtPct(fittingCompletionPct)}) · ${fmtNumber(allocNotFullFitted)} not full fitted`,
    totalCount: scopedAllocs.length,
    kpis: [
      {
        key: "totalAllocated",
        label: "Total Allocated Vehicles",
        value: totalAllocatedVehicles,
        sub: duplicateAllocSkipped > 0 ? "Unique vehicles" : "Selected period",
        tone: "neutral",
        filterTag: { key: "allocAll", value: "all", label: "All Allocated Vehicles" },
      },
      {
        key: "allocFullFitted",
        label: "Allocated & Full Fitted",
        value: allocFullFitted,
        sub: `${fmtPct(fittingCompletionPct)} ready`,
        tone: "good",
        filterTag: {
          key: "fittingGroup",
          value: "Full Fitted",
          label: "Allocated & Full Fitted",
        },
      },
      {
        key: "allocNotFullFitted",
        label: "Allocated & Not Full Fitted",
        value: allocNotFullFitted,
        sub:
          allocUnknownFitting > 0 ? `${allocUnknownFitting} unknown/unlinked` : "Awaiting fitting",
        tone: allocNotFullFitted > 0 ? "bad" : "good",
        filterTag: {
          key: "fittingGroup",
          value: "Not Full Fitted",
          label: "Allocated & Not Full Fitted",
        },
      },
      {
        key: "fittingPct",
        label: "Fitting Completion %",
        value: fmtPct(fittingCompletionPct),
        sub: `${allocFullFitted} of ${totalAllocatedVehicles} allocated`,
        tone: fittingCompletionPct >= 80 ? "good" : fittingCompletionPct >= 50 ? "warn" : "bad",
        filterTag: {
          key: "fittingGroup",
          value: "Full Fitted",
          label: "Allocated & Full Fitted",
        },
      },
      {
        key: "allocatedBookings",
        label: "Allocated Bookings",
        value: allocatedBookings,
        tone: "good",
        filterTag: {
          key: "linkedBooking",
          value: "Allocated Booking",
          label: "Allocated Bookings",
        },
      },
      {
        key: "pendingAllocs",
        label: "Pending Allocations",
        value: pendingAllocs.length,
        sub: "Awaiting invoice",
        tone: pendingAllocs.length ? "warn" : "good",
        filterTag: { key: "state", value: "Pending Invoice", label: "Pending Allocations" },
      },
      {
        key: "unallocated",
        label: "Unallocated Bookings",
        value: unallocatedOpenBookings.length,
        sub: "Current open backlog",
        tone: unallocatedOpenBookings.length ? "bad" : "good",
      },
      {
        key: "freeStock",
        label: "Free Floor Stock",
        value: Array.from(availByModel.values()).reduce((s, n) => s + n, 0),
        sub: "Unallocated units",
        tone: "neutral",
      },
    ],
    charts: [
      {
        id: "alloc-fitting-donut",
        title: `Fitting Status Comparison (${fmtPct(fittingCompletionPct)} Full Fitted)`,
        subtitle: "Current vehicle fitting status for allocated vehicles",
        kind: "donut",
        valueLabel: "Vehicles",
        data: [
          {
            name: "Full Fitted",
            value: allocFullFitted,
            color: "#10b981",
            filterTag: {
              key: "fittingGroup",
              value: "Full Fitted",
              label: "Allocated & Full Fitted",
            },
          },
          {
            name: "Not Full Fitted",
            value: allocNotFullFitted,
            color: "#ef4444",
            filterTag: {
              key: "fittingGroup",
              value: "Not Full Fitted",
              label: "Allocated & Not Full Fitted",
            },
          },
        ].filter((d) => d.value > 0),
      },
      {
        id: "alloc-ageing",
        title: "Allocation Ageing",
        subtitle: "Days since allocation date",
        kind: "bar",
        valueLabel: "Allocations",
        data: SHORT_AGE_ORDER.map((k) => ({
          name: k,
          value: ageMap.get(k) ?? 0,
          filterTag: { key: "age", value: k, label: `Age ${k}` },
        })).filter((d) => d.name !== "No date" || d.value > 0),
      },
    ],
    pivotTables: [
      buildAllocFittingPivot(
        "alloc-fit-model",
        "Model-wise Allocation Fitting Matrix",
        "Model",
        "model",
      ),
      buildAllocFittingPivot(
        "alloc-fit-variant",
        "Variant-wise Allocation Fitting Matrix",
        "Variant",
        "variant",
      ),
      buildAllocFittingPivot(
        "alloc-fit-colour",
        "Colour-wise Allocation Fitting Matrix",
        "Colour",
        "colour",
      ),
      buildAllocFittingPivot(
        "alloc-fit-branch",
        "Branch-wise Allocation Fitting Matrix",
        "Branch",
        "branch",
      ),
    ],
    matrices: [
      {
        id: "alloc-avail-vs-booking",
        title: "Vehicle Availability vs Open Bookings",
        subtitle: "Current open booking demand vs unallocated floor stock",
        primaryHeader: "Model",
        countHeader: "Open Bookings",
        secondaryHeader: "Free Stock",
        tertiaryHeader: "Net Gap",
        rows: availabilityVsDemand,
      },
      {
        id: "alloc-model",
        title: "Model-wise Allocation Matrix",
        primaryHeader: "Model",
        countHeader: "Allocated",
        pctHeader: "Share",
        rows: modelMatrix,
      },
      {
        id: "alloc-colour",
        title: "Colour-wise Allocation Matrix",
        primaryHeader: "Colour",
        countHeader: "Allocated",
        pctHeader: "Share",
        rows: colourMatrix,
      },
    ],
    columns: [
      { key: "customer", label: "Customer" },
      { key: "bookingNo", label: "Booking #" },
      { key: "bookingDate", label: "Booking Date" },
      { key: "date", label: "Allocation Date" },
      { key: "model", label: "Model" },
      { key: "variant", label: "Variant" },
      { key: "colour", label: "Colour" },
      { key: "frame", label: "Chassis #" },
      { key: "fittingStatus", label: "Fitting Status" },
      { key: "fittingDate", label: "Fitting Completed" },
      { key: "pendingFitDays", label: "Pending Fit Days", align: "right" },
      { key: "branch", label: "Branch" },
      { key: "executive", label: "Executive" },
    ],
    records,
    notes: allocNotes,
  };
}

/* ── 4. INVOICE DRILLDOWN (With Interactive Cash vs Finance Donut) ────────── */

function buildInvoiceDrilldown(
  data: OverviewDataset,
  filters: FlowFilters,
  range: DateRange,
): StageDrilldownData {
  const { lookups } = data;
  const matchScope = (i: FlowInvoiceRow) => {
    const creditedBranch = salesBranchOf(i, lookups.empBranchById);
    const emp = i.booked_by_employee_id
      ? lookups.employeesById.get(i.booked_by_employee_id)
      : undefined;
    const creditedDealer = emp?.dealer_id ?? i.dealer_id ?? null;
    if (!matchesPlaceFilters(creditedDealer, creditedBranch, filters)) return false;
    const names = resolveVehicleNames({ unitId: i.vehicle_unit_id }, lookups);
    if (!matchesProductFilters(names, filters)) return false;
    if (!matchesExecFilter(i.booked_by_employee_id, i.exe_name, filters, lookups.employeesById))
      return false;
    return true;
  };

  const rangeInvoices = data.invoices.filter(
    (i) =>
      isLiveInvoice(i.status) &&
      inDateRange(i.invoice_date ?? i.created_at, filters, range) &&
      matchScope(i),
  );
  const pendingDrafts = data.invoices.filter(
    (i) =>
      normText(i.status) === "draft" &&
      inDateRange(i.invoice_date ?? i.created_at, filters, range) &&
      matchScope(i),
  );

  let cashCount = 0;
  let financeCount = 0;
  let unspecifiedTypeCount = 0;
  const enriched = rangeInvoices.map((i) => {
    const payMode = classifyPurchaseType(i.purchase_type, i.financier);
    if (payMode === "Cash") cashCount++;
    else if (payMode === "Finance") financeCount++;
    else unspecifiedTypeCount++;

    const names = resolveVehicleNames({ unitId: i.vehicle_unit_id }, lookups);
    const creditedBranch = salesBranchOf(i, lookups.empBranchById);
    const branchLabel = formatLocCode(creditedBranch ?? i.dealer_id, lookups.locationsById);
    const fin = resolveFinancierName(i.financier, i.hypothecation);
    const empName =
      i.exe_name?.trim() ||
      (i.booked_by_employee_id ? lookups.employeesById.get(i.booked_by_employee_id)?.name : null) ||
      "Unassigned";
    return { row: i, payMode, ...names, branchLabel, financierName: fin, empName };
  });

  const cashPct = safePct(cashCount, rangeInvoices.length) ?? 0;
  const financePct = safePct(financeCount, rangeInvoices.length) ?? 0;

  const cashVsFinanceMatrix: StageMatrixRow[] = [
    {
      key: "pay::Cash",
      label: "Cash",
      count: cashCount,
      pct: cashPct,
      tone: "good",
      filterTag: { key: "payMode", value: "Cash", label: "Cash Invoices" },
    },
    {
      key: "pay::Finance",
      label: "Finance",
      count: financeCount,
      pct: financePct,
      tone: "neutral",
      filterTag: { key: "payMode", value: "Finance", label: "Finance Invoices" },
    },
    ...(unspecifiedTypeCount > 0
      ? [
          {
            key: "pay::Unspecified",
            label: "Unspecified",
            count: unspecifiedTypeCount,
            pct: safePct(unspecifiedTypeCount, rangeInvoices.length) ?? 0,
            tone: "warn" as const,
            filterTag: { key: "payMode", value: "Unspecified", label: "Unspecified Purchase Type" },
          },
        ]
      : []),
  ];

  const financierMatrix = tallyMatrix(
    enriched
      .filter((e) => e.financierName)
      .map((e) => ({
        label: e.financierName!,
        filterKey: "financier",
        filterValue: e.financierName!,
      })),
    financeCount || rangeInvoices.length,
  );
  const modelMatrix = tallyMatrix(
    enriched.map((e) => ({ label: e.model, filterKey: "model", filterValue: e.model })),
    enriched.length,
  );
  const branchMatrix = tallyMatrix(
    enriched.map((e) => ({
      label: e.branchLabel,
      filterKey: "branch",
      filterValue: e.branchLabel,
    })),
    enriched.length,
  );

  // Invoice daily/monthly trend
  const trendData: StageChartPoint[] =
    filters.preset === "all"
      ? (() => {
          const byMonth = new Map<string, number>();
          for (const i of rangeInvoices) {
            const m = (i.invoice_date ?? "").slice(0, 7);
            if (!m) continue;
            byMonth.set(m, (byMonth.get(m) ?? 0) + 1);
          }
          return Array.from(byMonth.entries())
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([m, v]) => ({ name: m, value: v }));
        })()
      : bucketByDay(
          rangeInvoices.map((i) => ({ ...i, _d: (i.invoice_date ?? "").slice(0, 10) })),
          "_d",
          range,
        ).map((b) => ({
          name: format(parseISO(b.date), "d MMM"),
          value: b.items.length,
        }));

  const records: DrilldownRecord[] = [
    ...enriched.map(
      ({ row: i, payMode, model, variant, colour, branchLabel, financierName, empName }) => {
        const unit = i.vehicle_unit_id ? lookups.unitsById.get(i.vehicle_unit_id) : undefined;
        return {
          id: i.id,
          statusTone: "good" as const,
          cells: {
            number: cleanLabel(i.number, i.id.slice(0, 8)),
            date: (i.invoice_date ?? "").slice(0, 10) || "—",
            customer: cleanLabel(i.customer_name, "Unknown"),
            frame: cleanLabel(unit?.frame_number, "—"),
            model,
            variant,
            colour,
            payMode,
            financier: financierName ?? "—",
            branch: branchLabel,
            executive: empName,
            status: cleanLabel(i.status, "Invoiced"),
          },
          filterTags: {
            payMode,
            financier: financierName ?? "None",
            model,
            branch: branchLabel,
            recordState: "Live",
          },
        };
      },
    ),
    ...pendingDrafts.map((i) => {
      const names = resolveVehicleNames({ unitId: i.vehicle_unit_id }, lookups);
      const creditedBranch = salesBranchOf(i, lookups.empBranchById);
      const branchLabel = formatLocCode(creditedBranch ?? i.dealer_id, lookups.locationsById);
      return {
        id: i.id,
        statusTone: "warn" as const,
        cells: {
          number: cleanLabel(i.number, i.id.slice(0, 8)),
          date: (i.invoice_date ?? "").slice(0, 10) || "—",
          customer: cleanLabel(i.customer_name, "Unknown"),
          frame: "—",
          model: names.model,
          variant: names.variant,
          colour: names.colour,
          payMode: classifyPurchaseType(i.purchase_type, i.financier),
          financier: resolveFinancierName(i.financier, i.hypothecation) ?? "—",
          branch: branchLabel,
          executive: cleanLabel(i.exe_name, "Unassigned"),
          status: "Draft (Pending)",
        },
        filterTags: {
          payMode: classifyPurchaseType(i.purchase_type, i.financier),
          model: names.model,
          branch: branchLabel,
          recordState: "Pending",
        },
      };
    }),
  ];

  return {
    stage: "invoice",
    flow: "sales",
    title: "Invoice Analytics · Cash vs Finance",
    subtitle: `${fmtNumber(rangeInvoices.length)} live invoices · Cash ${fmtPct(cashPct)} vs Finance ${fmtPct(financePct)}`,
    totalCount: rangeInvoices.length,
    kpis: [
      {
        key: "cash",
        label: "Cash Invoices",
        value: cashCount,
        sub: fmtPct(cashPct),
        tone: "good",
        filterTag: { key: "payMode", value: "Cash", label: "Cash Invoices" },
      },
      {
        key: "finance",
        label: "Finance Invoices",
        value: financeCount,
        sub: fmtPct(financePct),
        tone: "neutral",
        filterTag: { key: "payMode", value: "Finance", label: "Finance Invoices" },
      },
      {
        key: "pending",
        label: "Pending / Draft",
        value: pendingDrafts.length,
        tone: pendingDrafts.length ? "warn" : "good",
        filterTag: { key: "recordState", value: "Pending", label: "Pending Draft Invoices" },
      },
      {
        key: "financiers",
        label: "Active Financiers",
        value: financierMatrix.length,
        tone: "neutral",
      },
    ],
    charts: [
      {
        id: "invoice-cash-finance-donut",
        title: "Cash vs Finance Mix",
        subtitle: "Click a slice to filter customer invoices",
        kind: "donut",
        valueLabel: "Invoices",
        data: [
          {
            name: "Cash",
            value: cashCount,
            pct: cashPct,
            color: "var(--chart-7)",
            filterTag: { key: "payMode", value: "Cash", label: "Cash Invoices" },
          },
          {
            name: "Finance",
            value: financeCount,
            pct: financePct,
            color: "var(--chart-1)",
            filterTag: { key: "payMode", value: "Finance", label: "Finance Invoices" },
          },
          ...(unspecifiedTypeCount > 0
            ? [
                {
                  name: "Unspecified",
                  value: unspecifiedTypeCount,
                  color: "var(--muted-foreground)",
                  filterTag: { key: "payMode", value: "Unspecified", label: "Unspecified" },
                },
              ]
            : []),
        ].filter((d) => d.value > 0),
      },
      {
        id: "invoice-trend",
        title: "Invoice Trend",
        subtitle:
          filters.preset === "all" ? "Monthly retail invoices" : "Daily retail invoices in range",
        kind: "line",
        valueLabel: "Invoices",
        data: trendData,
      },
    ],
    matrices: [
      {
        id: "inv-pay-matrix",
        title: "Cash vs Finance Matrix",
        primaryHeader: "Purchase Type",
        countHeader: "Invoices",
        pctHeader: "Share",
        rows: cashVsFinanceMatrix,
      },
      {
        id: "inv-financier",
        title: "Financier-wise Invoice Analysis",
        primaryHeader: "Financier",
        countHeader: "Invoices",
        pctHeader: "Share of Finance",
        rows: financierMatrix,
      },
      {
        id: "inv-model",
        title: "Model-wise Invoice Analysis",
        primaryHeader: "Model",
        countHeader: "Invoices",
        pctHeader: "Share",
        rows: modelMatrix,
      },
      {
        id: "inv-branch",
        title: "Branch-wise Invoice Analysis",
        subtitle: "Credited to executive's branch (consistent with Sales Dashboard)",
        primaryHeader: "Branch",
        countHeader: "Invoices",
        pctHeader: "Share",
        rows: branchMatrix,
      },
    ],
    columns: [
      { key: "number", label: "Invoice #" },
      { key: "date", label: "Date" },
      { key: "customer", label: "Customer" },
      { key: "frame", label: "Frame #" },
      { key: "model", label: "Model" },
      { key: "payMode", label: "Cash / Fin" },
      { key: "financier", label: "Financier" },
      { key: "branch", label: "Branch" },
      { key: "executive", label: "Executive" },
      { key: "status", label: "Status" },
    ],
    records,
    notes: [],
  };
}

/* ── 5. INSURANCE DRILLDOWN ───────────────────────────────────────────────── */

function buildInsuranceDrilldown(
  data: OverviewDataset,
  filters: FlowFilters,
  range: DateRange,
  todayYmd: string,
): StageDrilldownData {
  const { lookups } = data;

  const liveInsurances = data.insurances.filter((n) => {
    if (!isLiveRecord(n.status)) return false;
    if (!inDateRange(n.insurance_date, filters, range)) return false;
    if (!matchesPlaceFilters(n.dealer_id, n.location_id, filters)) return false;
    const names = resolveVehicleNames({ unitId: n.vehicle_unit_id }, lookups);
    if (!matchesProductFilters(names, filters)) return false;
    if (!matchesExecFilter(n.booked_by_employee_id, null, filters, lookups.employeesById))
      return false;
    return true;
  });

  const allLiveInsInvoiceIds = new Set(
    data.insurances
      .filter((n) => isLiveRecord(n.status))
      .map((n) => n.invoice_id)
      .filter(Boolean) as string[],
  );

  const scopedLiveInvoices = data.invoices.filter((i) => {
    if (!isLiveInvoice(i.status)) return false;
    const creditedBranch = salesBranchOf(i, lookups.empBranchById);
    const emp = i.booked_by_employee_id
      ? lookups.employeesById.get(i.booked_by_employee_id)
      : undefined;
    const creditedDealer = emp?.dealer_id ?? i.dealer_id ?? null;
    if (!matchesPlaceFilters(creditedDealer, creditedBranch, filters)) return false;
    const names = resolveVehicleNames({ unitId: i.vehicle_unit_id }, lookups);
    if (!matchesProductFilters(names, filters)) return false;
    if (!matchesExecFilter(i.booked_by_employee_id, i.exe_name, filters, lookups.employeesById))
      return false;
    return true;
  });

  const pendingInvoices = scopedLiveInvoices.filter((i) => !allLiveInsInvoiceIds.has(i.id));
  const insuredTotalAll = scopedLiveInvoices.length - pendingInvoices.length;
  const penetrationPct = safePct(insuredTotalAll, scopedLiveInvoices.length) ?? 0;

  let ownCount = 0;
  let outsideCount = 0;
  let uncatCount = 0;
  const enrichedPolicies = liveInsurances.map((n) => {
    const src = classifyInsuranceSource(n.policy_type, n.agency_name, lookups.agencyNames);
    if (src === "Own Insurance") ownCount++;
    else if (src === "Outside Insurance") outsideCount++;
    else uncatCount++;
    const names = resolveVehicleNames({ unitId: n.vehicle_unit_id }, lookups);
    return { row: n, src, ...names };
  });

  const agencyMatrix = tallyMatrix(
    enrichedPolicies.map((e) => ({
      label: cleanLabel(e.row.agency_name, "Unspecified Agency"),
      filterKey: "agency",
      filterValue: cleanLabel(e.row.agency_name, "Unspecified Agency"),
    })),
    enrichedPolicies.length,
  );

  const pendingAgeMap = new Map<string, number>(SHORT_AGE_ORDER.map((k) => [k, 0]));
  for (const i of pendingInvoices) {
    const b = ageBucketShort(daysBetweenToday(i.invoice_date, todayYmd));
    pendingAgeMap.set(b, (pendingAgeMap.get(b) ?? 0) + 1);
  }

  const records: DrilldownRecord[] = [
    ...enrichedPolicies.map(({ row: n, src, model }) => ({
      id: n.id,
      statusTone: normText(n.status) === "active" ? ("good" as const) : ("warn" as const),
      cells: {
        ref: cleanLabel(n.policy_number ?? n.number, n.id.slice(0, 8)),
        date: (n.insurance_date ?? "").slice(0, 10) || "—",
        customer: cleanLabel(n.customer_name, "Unknown"),
        frame: cleanLabel(n.chassis_no, "—"),
        model,
        agency: cleanLabel(n.agency_name, "Unspecified Agency"),
        source: src,
        branch: formatLocCode(n.location_id ?? n.dealer_id, lookups.locationsById),
        state: normText(n.status) === "active" ? "Completed" : "Applied",
        age: "—",
      },
      filterTags: {
        insState: "Completed",
        source: src,
        agency: cleanLabel(n.agency_name, "Unspecified Agency"),
      },
    })),
    ...pendingInvoices.map((i) => {
      const names = resolveVehicleNames({ unitId: i.vehicle_unit_id }, lookups);
      const unit = i.vehicle_unit_id ? lookups.unitsById.get(i.vehicle_unit_id) : undefined;
      const age = daysBetweenToday(i.invoice_date, todayYmd);
      return {
        id: `pending-ins-${i.id}`,
        statusTone: age != null && age > 7 ? ("bad" as const) : ("warn" as const),
        cells: {
          ref: cleanLabel(i.number, i.id.slice(0, 8)),
          date: (i.invoice_date ?? "").slice(0, 10) || "—",
          customer: cleanLabel(i.customer_name, "Unknown"),
          frame: cleanLabel(unit?.frame_number, "—"),
          model: names.model,
          agency: cleanLabel(i.insurance_name, "Pending Policy"),
          source: "Pending",
          branch: formatLocCode(
            salesBranchOf(i, lookups.empBranchById) ?? i.dealer_id,
            lookups.locationsById,
          ),
          state: "Pending Insurance",
          age: age != null ? `${age}d` : "—",
        },
        filterTags: {
          insState: "Pending",
          pendingAge: ageBucketShort(age),
        },
      };
    }),
  ];

  const notes: string[] = [];
  if (uncatCount > 0) {
    notes.push(
      `${uncatCount} policy record(s) do not specify an Own vs Outside classification in policy_type or known dealership insurance agencies; they are shown as "Uncategorized".`,
    );
  }

  return {
    stage: "insurance",
    flow: "sales",
    title: "Insurance Coverage & Penetration",
    subtitle: `${fmtNumber(liveInsurances.length)} policies in period · ${fmtNumber(pendingInvoices.length)} invoices pending insurance · ${fmtPct(penetrationPct)} penetration`,
    totalCount: liveInsurances.length,
    kpis: [
      {
        key: "completed",
        label: "Insurance Completed",
        value: liveInsurances.length,
        tone: "good",
        filterTag: { key: "insState", value: "Completed", label: "Completed Policies" },
      },
      {
        key: "pending",
        label: "Insurance Pending",
        value: pendingInvoices.length,
        sub: "All-time open invoices",
        tone: pendingInvoices.length ? "bad" : "good",
        filterTag: { key: "insState", value: "Pending", label: "Pending Insurance" },
      },
      {
        key: "penetration",
        label: "Insurance Penetration",
        value: fmtPct(penetrationPct),
        sub: `${insuredTotalAll} of ${scopedLiveInvoices.length} invoices`,
        tone: penetrationPct >= 85 ? "good" : "warn",
      },
      {
        key: "own",
        label: "Own vs Outside",
        value: `${ownCount} / ${outsideCount}`,
        sub: uncatCount ? `${uncatCount} uncategorized` : undefined,
        tone: "neutral",
      },
    ],
    charts: [
      {
        id: "ins-own-outside",
        title: "Own vs Outside Insurance",
        kind: "donut",
        valueLabel: "Policies",
        data: [
          {
            name: "Own Insurance",
            value: ownCount,
            color: "var(--chart-7)",
            filterTag: { key: "source", value: "Own Insurance", label: "Own Insurance" },
          },
          {
            name: "Outside Insurance",
            value: outsideCount,
            color: "var(--chart-3)",
            filterTag: { key: "source", value: "Outside Insurance", label: "Outside Insurance" },
          },
          ...(uncatCount > 0
            ? [
                {
                  name: "Uncategorized",
                  value: uncatCount,
                  color: "var(--muted-foreground)",
                  filterTag: { key: "source", value: "Uncategorized", label: "Uncategorized" },
                },
              ]
            : []),
        ].filter((d) => d.value > 0),
      },
      {
        id: "ins-pending-age",
        title: "Pending Insurance Ageing",
        subtitle: "Days since invoice date for uninsured vehicles",
        kind: "bar",
        valueLabel: "Pending",
        data: SHORT_AGE_ORDER.map((k) => ({
          name: k,
          value: pendingAgeMap.get(k) ?? 0,
          filterTag: { key: "pendingAge", value: k, label: `Pending Age ${k}` },
        })).filter((d) => d.name !== "No date" || d.value > 0),
      },
    ],
    matrices: [
      {
        id: "ins-agency",
        title: "Insurance Company-wise Matrix",
        primaryHeader: "Agency / Insurer",
        countHeader: "Policies",
        pctHeader: "Share",
        rows: agencyMatrix,
      },
    ],
    columns: [
      { key: "ref", label: "Policy / Inv #" },
      { key: "date", label: "Date" },
      { key: "customer", label: "Customer" },
      { key: "frame", label: "Frame #" },
      { key: "model", label: "Model" },
      { key: "agency", label: "Agency" },
      { key: "source", label: "Own / Outside" },
      { key: "branch", label: "Branch" },
      { key: "state", label: "Status" },
      { key: "age", label: "Pending Age", align: "right" },
    ],
    records,
    notes,
  };
}

/* ── 6. REGISTRATION DRILLDOWN ────────────────────────────────────────────── */

function buildRegistrationDrilldown(
  data: OverviewDataset,
  filters: FlowFilters,
  range: DateRange,
  todayYmd: string,
): StageDrilldownData {
  const { lookups } = data;
  const rangeRegs = data.registrations.filter((r) => {
    if (!isLiveRecord(r.status)) return false;
    if (!inDateRange(r.registration_date, filters, range)) return false;
    if (!matchesPlaceFilters(r.dealer_id, r.location_id, filters)) return false;
    const names = resolveVehicleNames({ unitId: r.vehicle_unit_id }, lookups);
    if (!matchesProductFilters(names, filters)) return false;
    if (!matchesExecFilter(r.booked_by_employee_id, null, filters, lookups.employeesById))
      return false;
    return true;
  });

  const regInvoiceIds = new Set(
    data.registrations
      .filter((r) => isLiveRecord(r.status))
      .map((r) => r.invoice_id)
      .filter(Boolean) as string[],
  );

  const scopedLiveInvoices = data.invoices.filter((i) => {
    if (!isLiveInvoice(i.status)) return false;
    const creditedBranch = salesBranchOf(i, lookups.empBranchById);
    const emp = i.booked_by_employee_id
      ? lookups.employeesById.get(i.booked_by_employee_id)
      : undefined;
    const creditedDealer = emp?.dealer_id ?? i.dealer_id ?? null;
    if (!matchesPlaceFilters(creditedDealer, creditedBranch, filters)) return false;
    const names = resolveVehicleNames({ unitId: i.vehicle_unit_id }, lookups);
    if (!matchesProductFilters(names, filters)) return false;
    if (!matchesExecFilter(i.booked_by_employee_id, i.exe_name, filters, lookups.employeesById))
      return false;
    return true;
  });

  const pendingRegInvoices = scopedLiveInvoices.filter((i) => !regInvoiceIds.has(i.id));
  const completedCount = rangeRegs.filter(
    (r) => normalizeRegistrationStatus(r.status) === "registered",
  ).length;
  const inProgressCount = rangeRegs.length - completedCount;

  const enrichedRegs = rangeRegs.map((r) => ({
    row: r,
    ...resolveVehicleNames({ unitId: r.vehicle_unit_id }, lookups),
    rto: cleanLabel(r.rto_office, "Unspecified RTO"),
    normStatus: normalizeRegistrationStatus(r.status),
  }));

  const rtoMatrix = tallyMatrix(
    enrichedRegs.map((e) => ({ label: e.rto, filterKey: "rto", filterValue: e.rto })),
    enrichedRegs.length,
  );
  const modelMatrix = tallyMatrix(
    enrichedRegs.map((e) => ({ label: e.model, filterKey: "model", filterValue: e.model })),
    enrichedRegs.length,
  );

  const pendingAgeMap = new Map<string, number>(SHORT_AGE_ORDER.map((k) => [k, 0]));
  for (const i of pendingRegInvoices) {
    const b = ageBucketShort(daysBetweenToday(i.invoice_date, todayYmd));
    pendingAgeMap.set(b, (pendingAgeMap.get(b) ?? 0) + 1);
  }

  const records: DrilldownRecord[] = [
    ...enrichedRegs.map(({ row: r, model, rto, normStatus }) => ({
      id: r.id,
      statusTone: normStatus === "registered" ? ("good" as const) : ("warn" as const),
      cells: {
        regNo: cleanLabel(r.permanent_reg_no ?? r.temp_reg_no ?? r.number, "Applied"),
        date: (r.registration_date ?? "").slice(0, 10) || "—",
        customer: cleanLabel(r.customer_name, "Unknown"),
        frame: cleanLabel(r.chassis_no, "—"),
        model,
        rto,
        branch: formatLocCode(r.location_id ?? r.dealer_id, lookups.locationsById),
        status: registrationStatusLabel(r.status),
        age: "—",
      },
      filterTags: {
        regState: normStatus === "registered" ? "Completed" : "In Progress",
        rto,
        model,
      },
    })),
    ...pendingRegInvoices.map((i) => {
      const names = resolveVehicleNames({ unitId: i.vehicle_unit_id }, lookups);
      const unit = i.vehicle_unit_id ? lookups.unitsById.get(i.vehicle_unit_id) : undefined;
      const age = daysBetweenToday(i.invoice_date, todayYmd);
      return {
        id: `pending-reg-${i.id}`,
        statusTone: age != null && age > 15 ? ("bad" as const) : ("warn" as const),
        cells: {
          regNo: `INV ${cleanLabel(i.number, i.id.slice(0, 8))}`,
          date: (i.invoice_date ?? "").slice(0, 10) || "—",
          customer: cleanLabel(i.customer_name, "Unknown"),
          frame: cleanLabel(unit?.frame_number, "—"),
          model: names.model,
          rto: "Not Submitted",
          branch: formatLocCode(
            salesBranchOf(i, lookups.empBranchById) ?? i.dealer_id,
            lookups.locationsById,
          ),
          status: "Pending Registration",
          age: age != null ? `${age}d` : "—",
        },
        filterTags: {
          regState: "Pending",
          model: names.model,
          pendingAge: ageBucketShort(age),
        },
      };
    }),
  ];

  return {
    stage: "registration",
    flow: "sales",
    title: "RTO Registration & Pending Vehicles",
    subtitle: `${fmtNumber(rangeRegs.length)} registrations in period · ${fmtNumber(pendingRegInvoices.length)} vehicles awaiting RTO`,
    totalCount: rangeRegs.length,
    kpis: [
      {
        key: "completed",
        label: "RC Registered",
        value: completedCount,
        tone: "good",
        filterTag: { key: "regState", value: "Completed", label: "RC Registered" },
      },
      {
        key: "inProgress",
        label: "Applied / Plate Issued",
        value: inProgressCount,
        tone: "warn",
        filterTag: { key: "regState", value: "In Progress", label: "Applied / Plate Issued" },
      },
      {
        key: "pending",
        label: "Pending Registration",
        value: pendingRegInvoices.length,
        sub: "Invoices without RTO record",
        tone: pendingRegInvoices.length ? "bad" : "good",
        filterTag: { key: "regState", value: "Pending", label: "Pending Registration Vehicles" },
      },
      { key: "rtos", label: "RTO Offices", value: rtoMatrix.length, tone: "neutral" },
    ],
    charts: [
      {
        id: "reg-pending-age",
        title: "Pending Registration Ageing",
        subtitle: "Days since invoice date for unregistered vehicles",
        kind: "bar",
        valueLabel: "Vehicles",
        data: SHORT_AGE_ORDER.map((k) => ({
          name: k,
          value: pendingAgeMap.get(k) ?? 0,
          filterTag: { key: "pendingAge", value: k, label: `Pending Age ${k}` },
        })).filter((d) => d.name !== "No date" || d.value > 0),
      },
    ],
    matrices: [
      {
        id: "reg-rto",
        title: "RTO-wise Registration Matrix",
        primaryHeader: "RTO Office",
        countHeader: "Registrations",
        pctHeader: "Share",
        rows: rtoMatrix,
      },
      {
        id: "reg-model",
        title: "Model-wise Registration",
        primaryHeader: "Model",
        countHeader: "Registrations",
        pctHeader: "Share",
        rows: modelMatrix,
      },
    ],
    columns: [
      { key: "regNo", label: "Reg / Inv #" },
      { key: "date", label: "Date" },
      { key: "customer", label: "Customer" },
      { key: "frame", label: "Frame #" },
      { key: "model", label: "Model" },
      { key: "rto", label: "RTO Office" },
      { key: "branch", label: "Branch" },
      { key: "status", label: "Status" },
      { key: "age", label: "Pending Age", align: "right" },
    ],
    records,
    notes: [],
  };
}

/* ── 7. FULL FIT DRILLDOWN (Physical Stock Fitting & Allocation Analytics) ── */

function buildFullFitDrilldown(
  data: OverviewDataset,
  filters: FlowFilters,
  todayYmd: string,
): StageDrilldownData {
  const { lookups } = data;

  // Map active (non-cancelled) allocations by vehicle_unit_id & normalized chassis for allocation date + customer name
  const allocByUnitId = new Map<string, FlowAllocationRow>();
  const allocByChassis = new Map<string, FlowAllocationRow>();
  for (const a of data.allocations) {
    if (isCancelledStatus(a.status)) continue;
    if (a.vehicle_unit_id && !allocByUnitId.has(a.vehicle_unit_id)) {
      allocByUnitId.set(a.vehicle_unit_id, a);
    }
    const ch = normChassis(a.frame_number);
    if (ch && !allocByChassis.has(ch)) {
      allocByChassis.set(ch, a);
    }
  }

  // Current physical floor stock (excludes sold, invoiced, delivered, in-transit, transferred out)
  const physicalUnits = data.units.filter((u) => {
    if (!isPhysicalStockUnit(u, data.invoicedUnitIds)) return false;
    if (!matchesPlaceFilters(u.dealer_id, u.location_id, filters)) return false;
    const names = resolveVehicleNames(
      {
        unitId: u.id,
        modelName: u.model_name,
        variantName: u.model_variant,
        colourName: u.colour_name,
      },
      lookups,
    );
    return matchesProductFilters(names, filters);
  });

  const enriched = physicalUnits.map((u) => {
    const names = resolveVehicleNames(
      {
        unitId: u.id,
        modelName: u.model_name,
        variantName: u.model_variant,
        colourName: u.colour_name,
      },
      lookups,
    );
    const allocRec =
      allocByUnitId.get(u.id) ??
      (u.frame_number ? allocByChassis.get(normChassis(u.frame_number)) : undefined);
    const allocState: "Allocated" | "Unallocated" =
      unitBucket(u) === "allocated" ? "Allocated" : "Unallocated";
    const fitting = classifyFittingStatus(u);
    const fittingGroup: "Full Fitted" | "Not Full Fitted" = fitting.isFullFitted
      ? "Full Fitted"
      : "Not Full Fitted";
    const comboKey = `${fittingGroup}::${allocState}`;
    const branch = formatLocCode(u.location_id ?? u.dealer_id, lookups.locationsById);
    const receivedDate = (u.received_date ?? u.mrn_date ?? "").slice(0, 10);
    const allocDate =
      allocState === "Allocated"
        ? (allocRec?.allocation_date ?? allocRec?.created_at ?? "").slice(0, 10)
        : "";
    const customerName =
      allocState === "Allocated"
        ? cleanLabel(allocRec?.customer_name ?? u.customer_name, "Allocated (No Name)")
        : "—";
    const pendingBasisDate =
      allocState === "Allocated" ? allocDate || receivedDate : receivedDate || u.manufacturing_date;
    const pendingFitDays = fitting.isFullFitted
      ? null
      : daysBetweenToday(pendingBasisDate, todayYmd);
    const stockAge = daysBetweenToday(receivedDate || u.manufacturing_date, todayYmd);
    return {
      u,
      ...names,
      allocState,
      fitting,
      fittingGroup,
      comboKey,
      branch,
      receivedDate,
      allocDate,
      customerName,
      pendingFitDays,
      stockAge,
    };
  });

  const totalPhysicalStock = enriched.length;
  const fullFitAllocated = enriched.filter(
    (e) => e.fitting.isFullFitted && e.allocState === "Allocated",
  ).length;
  const fullFitUnallocated = enriched.filter(
    (e) => e.fitting.isFullFitted && e.allocState === "Unallocated",
  ).length;
  const notFitAllocated = enriched.filter(
    (e) => !e.fitting.isFullFitted && e.allocState === "Allocated",
  ).length;
  const notFitUnallocated = enriched.filter(
    (e) => !e.fitting.isFullFitted && e.allocState === "Unallocated",
  ).length;

  const totalFullFitted = fullFitAllocated + fullFitUnallocated;
  const totalNotFullFitted = notFitAllocated + notFitUnallocated;
  const totalAllocated = fullFitAllocated + notFitAllocated;
  const totalUnallocated = fullFitUnallocated + notFitUnallocated;
  const unknownFittingCount = enriched.filter((e) => e.fitting.isUnknown).length;
  const overallFittingPct = safePct(totalFullFitted, totalPhysicalStock) ?? 0;

  // Fitting vs Allocation 2x2 Matrix (+ Totals)
  const fittingVsAllocMatrix: StagePivotTable = {
    id: "ff-vs-alloc-matrix",
    title: "Fitting vs Allocation Matrix",
    subtitle: "Current physical floor stock reconciliation (click any cell to inspect units)",
    badge: "Current Stock",
    rowHeader: "Fitting Status",
    columns: [
      { key: "allocated", label: "Allocated" },
      { key: "unallocated", label: "Unallocated" },
      { key: "total", label: "Total" },
    ],
    rows: [
      {
        key: "row::full",
        label: "Full Fitted",
        cells: [
          {
            value: fullFitAllocated,
            tone: "good",
            filterTag: {
              key: "combo",
              value: "Full Fitted::Allocated",
              label: "Full Fitted & Allocated",
            },
          },
          {
            value: fullFitUnallocated,
            tone: "good",
            filterTag: {
              key: "combo",
              value: "Full Fitted::Unallocated",
              label: "Full Fitted & Unallocated",
            },
          },
          {
            value: totalFullFitted,
            tone: "good",
            filterTag: { key: "fittingGroup", value: "Full Fitted", label: "All Full Fitted" },
          },
        ],
      },
      {
        key: "row::not",
        label: "Not Full Fitted",
        cells: [
          {
            value: notFitAllocated,
            tone: notFitAllocated > 0 ? "bad" : "good",
            filterTag: {
              key: "combo",
              value: "Not Full Fitted::Allocated",
              label: "Not Full Fitted & Allocated",
            },
          },
          {
            value: notFitUnallocated,
            tone: notFitUnallocated > 0 ? "warn" : "good",
            filterTag: {
              key: "combo",
              value: "Not Full Fitted::Unallocated",
              label: "Not Full Fitted & Unallocated",
            },
          },
          {
            value: totalNotFullFitted,
            tone: totalNotFullFitted > 0 ? "bad" : "good",
            filterTag: {
              key: "fittingGroup",
              value: "Not Full Fitted",
              label: "All Not Full Fitted",
            },
          },
        ],
      },
      {
        key: "row::total",
        label: "Total Physical Stock",
        isTotal: true,
        cells: [
          {
            value: totalAllocated,
            filterTag: { key: "allocState", value: "Allocated", label: "All Allocated Stock" },
          },
          {
            value: totalUnallocated,
            filterTag: { key: "allocState", value: "Unallocated", label: "All Unallocated Stock" },
          },
          {
            value: totalPhysicalStock,
            filterTag: { key: "stockAll", value: "all", label: "All Physical Stock" },
          },
        ],
      },
    ],
  };

  // Detailed Model-wise Fitting Matrix (9 columns: Model + 7 counts + Fit %)
  const buildModelFullFittingPivot = (): StagePivotTable => {
    const groups = new Map<
      string,
      {
        label: string;
        total: number;
        fullFit: number;
        notFit: number;
        allocFit: number;
        allocNotFit: number;
        unallocFit: number;
        unallocNotFit: number;
      }
    >();
    for (const e of enriched) {
      const cur = groups.get(e.model) ?? {
        label: e.model,
        total: 0,
        fullFit: 0,
        notFit: 0,
        allocFit: 0,
        allocNotFit: 0,
        unallocFit: 0,
        unallocNotFit: 0,
      };
      cur.total += 1;
      if (e.fitting.isFullFitted) {
        cur.fullFit += 1;
        if (e.allocState === "Allocated") cur.allocFit += 1;
        else cur.unallocFit += 1;
      } else {
        cur.notFit += 1;
        if (e.allocState === "Allocated") cur.allocNotFit += 1;
        else cur.unallocNotFit += 1;
      }
      groups.set(e.model, cur);
    }

    const sorted = Array.from(groups.values()).sort(
      (a, b) =>
        b.allocNotFit - a.allocNotFit ||
        b.notFit - a.notFit ||
        b.total - a.total ||
        a.label.localeCompare(b.label),
    );

    const rows: StagePivotRow[] = sorted.map((g) => {
      const pct = safePct(g.fullFit, g.total) ?? 0;
      return {
        key: `ff-model::${g.label}`,
        label: g.label,
        cells: [
          {
            value: g.total,
            filterTag: { key: "model", value: g.label, label: `Model: ${g.label}` },
          },
          {
            value: g.fullFit,
            tone: g.fullFit > 0 ? "good" : "neutral",
            filterTag:
              g.fullFit > 0
                ? {
                    key: "modelFit",
                    value: `${g.label}::Full Fitted`,
                    label: `${g.label} · Full Fitted`,
                  }
                : undefined,
          },
          {
            value: g.notFit,
            tone: g.notFit > 0 ? "bad" : "good",
            filterTag:
              g.notFit > 0
                ? {
                    key: "modelFit",
                    value: `${g.label}::Not Full Fitted`,
                    label: `${g.label} · Not Full Fitted`,
                  }
                : undefined,
          },
          {
            value: g.allocFit,
            tone: g.allocFit > 0 ? "good" : "neutral",
            filterTag:
              g.allocFit > 0
                ? {
                    key: "modelCombo",
                    value: `${g.label}::Full Fitted::Allocated`,
                    label: `${g.label} · Allocated Full Fitted`,
                  }
                : undefined,
          },
          {
            value: g.allocNotFit,
            tone: g.allocNotFit > 0 ? "bad" : "good",
            filterTag:
              g.allocNotFit > 0
                ? {
                    key: "modelCombo",
                    value: `${g.label}::Not Full Fitted::Allocated`,
                    label: `${g.label} · Allocated Not Fitted`,
                  }
                : undefined,
          },
          {
            value: g.unallocFit,
            tone: g.unallocFit > 0 ? "good" : "neutral",
            filterTag:
              g.unallocFit > 0
                ? {
                    key: "modelCombo",
                    value: `${g.label}::Full Fitted::Unallocated`,
                    label: `${g.label} · Unallocated Full Fitted`,
                  }
                : undefined,
          },
          {
            value: g.unallocNotFit,
            tone: g.unallocNotFit > 0 ? "warn" : "neutral",
            filterTag:
              g.unallocNotFit > 0
                ? {
                    key: "modelCombo",
                    value: `${g.label}::Not Full Fitted::Unallocated`,
                    label: `${g.label} · Unallocated Not Fitted`,
                  }
                : undefined,
          },
          {
            value: fmtPct(pct),
            tone: pct >= 80 ? "good" : pct >= 50 ? "warn" : "bad",
          },
        ],
      };
    });

    if (totalPhysicalStock > 0) {
      rows.push({
        key: "ff-model::__total__",
        label: "Total",
        isTotal: true,
        cells: [
          {
            value: totalPhysicalStock,
            filterTag: { key: "stockAll", value: "all", label: "All Physical Stock" },
          },
          {
            value: totalFullFitted,
            tone: "good",
            filterTag: { key: "fittingGroup", value: "Full Fitted", label: "All Full Fitted" },
          },
          {
            value: totalNotFullFitted,
            tone: totalNotFullFitted > 0 ? "bad" : "good",
            filterTag: {
              key: "fittingGroup",
              value: "Not Full Fitted",
              label: "All Not Full Fitted",
            },
          },
          {
            value: fullFitAllocated,
            tone: "good",
            filterTag: {
              key: "combo",
              value: "Full Fitted::Allocated",
              label: "Full Fitted & Allocated",
            },
          },
          {
            value: notFitAllocated,
            tone: notFitAllocated > 0 ? "bad" : "good",
            filterTag: {
              key: "combo",
              value: "Not Full Fitted::Allocated",
              label: "Not Full Fitted & Allocated",
            },
          },
          {
            value: fullFitUnallocated,
            tone: "good",
            filterTag: {
              key: "combo",
              value: "Full Fitted::Unallocated",
              label: "Full Fitted & Unallocated",
            },
          },
          {
            value: notFitUnallocated,
            tone: notFitUnallocated > 0 ? "warn" : "good",
            filterTag: {
              key: "combo",
              value: "Not Full Fitted::Unallocated",
              label: "Not Full Fitted & Unallocated",
            },
          },
          {
            value: fmtPct(overallFittingPct),
            tone: overallFittingPct >= 80 ? "good" : overallFittingPct >= 50 ? "warn" : "bad",
          },
        ],
      });
    }

    return {
      id: "ff-model-matrix",
      title: "Model-wise Fitting Matrix",
      subtitle: "Physical stock fitting and allocation status by model",
      badge: "Current Stock",
      rowHeader: "Model",
      columns: [
        { key: "stock", label: "Stock" },
        { key: "fullFit", label: "Full Fit", tone: "good" },
        { key: "notFit", label: "Not Fit", tone: "bad" },
        { key: "allocFit", label: "Alloc Fit", tone: "good" },
        { key: "allocNotFit", label: "Alloc Not Fit", tone: "bad" },
        { key: "unallocFit", label: "Unalloc Fit" },
        { key: "unallocNotFit", label: "Unalloc Not Fit", tone: "warn" },
        { key: "pct", label: "Fit %" },
      ],
      rows,
    };
  };

  // Compact Variant / Colour / Branch Fitting Breakdown Matrices
  const buildCompactFittingPivot = (
    id: string,
    title: string,
    rowHeader: string,
    dimKey: "variant" | "colour" | "branch",
  ): StagePivotTable => {
    const groups = new Map<
      string,
      {
        label: string;
        subLabel?: string;
        total: number;
        fullFit: number;
        notFit: number;
        allocNotFit: number;
      }
    >();
    for (const e of enriched) {
      const k = e[dimKey];
      const cur = groups.get(k) ?? {
        label: k,
        subLabel: dimKey === "variant" ? e.model : undefined,
        total: 0,
        fullFit: 0,
        notFit: 0,
        allocNotFit: 0,
      };
      cur.total += 1;
      if (e.fitting.isFullFitted) cur.fullFit += 1;
      else {
        cur.notFit += 1;
        if (e.allocState === "Allocated") cur.allocNotFit += 1;
      }
      groups.set(k, cur);
    }

    const sorted = Array.from(groups.values()).sort(
      (a, b) =>
        b.allocNotFit - a.allocNotFit ||
        b.notFit - a.notFit ||
        b.total - a.total ||
        a.label.localeCompare(b.label),
    );

    const rows: StagePivotRow[] = sorted.map((g) => {
      const pct = safePct(g.fullFit, g.total) ?? 0;
      return {
        key: `${id}::${g.label}`,
        label: g.label,
        subLabel: g.subLabel,
        cells: [
          {
            value: g.total,
            filterTag: { key: dimKey, value: g.label, label: `${rowHeader}: ${g.label}` },
          },
          {
            value: g.fullFit,
            tone: g.fullFit > 0 ? "good" : "neutral",
            filterTag:
              g.fullFit > 0
                ? {
                    key: `${dimKey}Fit`,
                    value: `${g.label}::Full Fitted`,
                    label: `${g.label} · Full Fitted`,
                  }
                : undefined,
          },
          {
            value: g.notFit,
            tone: g.notFit > 0 ? "bad" : "good",
            filterTag:
              g.notFit > 0
                ? {
                    key: `${dimKey}Fit`,
                    value: `${g.label}::Not Full Fitted`,
                    label: `${g.label} · Not Full Fitted`,
                  }
                : undefined,
          },
          {
            value: g.allocNotFit,
            tone: g.allocNotFit > 0 ? "bad" : "good",
            filterTag:
              g.allocNotFit > 0
                ? {
                    key: `${dimKey}Combo`,
                    value: `${g.label}::Not Full Fitted::Allocated`,
                    label: `${g.label} · Allocated Not Fitted`,
                  }
                : undefined,
          },
          {
            value: fmtPct(pct),
            tone: pct >= 80 ? "good" : pct >= 50 ? "warn" : "bad",
          },
        ],
      };
    });

    if (totalPhysicalStock > 0) {
      rows.push({
        key: `${id}::__total__`,
        label: "Total",
        isTotal: true,
        cells: [
          {
            value: totalPhysicalStock,
            filterTag: { key: "stockAll", value: "all", label: "All Physical Stock" },
          },
          {
            value: totalFullFitted,
            tone: "good",
            filterTag: { key: "fittingGroup", value: "Full Fitted", label: "All Full Fitted" },
          },
          {
            value: totalNotFullFitted,
            tone: totalNotFullFitted > 0 ? "bad" : "good",
            filterTag: {
              key: "fittingGroup",
              value: "Not Full Fitted",
              label: "All Not Full Fitted",
            },
          },
          {
            value: notFitAllocated,
            tone: notFitAllocated > 0 ? "bad" : "good",
            filterTag: {
              key: "combo",
              value: "Not Full Fitted::Allocated",
              label: "Not Full Fitted & Allocated",
            },
          },
          {
            value: fmtPct(overallFittingPct),
            tone: overallFittingPct >= 80 ? "good" : overallFittingPct >= 50 ? "warn" : "bad",
          },
        ],
      });
    }

    return {
      id,
      title,
      subtitle: "Current physical stock fitting breakdown",
      rowHeader,
      columns: [
        { key: "stock", label: "Stock" },
        { key: "fullFit", label: "Full Fit", tone: "good" },
        { key: "notFit", label: "Not Fit", tone: "bad" },
        { key: "allocNotFit", label: "Alloc Not Fit", tone: "bad" },
        { key: "pct", label: "Fit %" },
      ],
      rows,
    };
  };

  // Not Yet Fitted – Priority Section (Allocated vehicles awaiting fitting FIRST!)
  const notFittedPriorityRecords: DrilldownRecord[] = enriched
    .filter((e) => !e.fitting.isFullFitted)
    .sort((a, b) => {
      // Priority 1: Allocated before Unallocated
      if (a.allocState !== b.allocState) return a.allocState === "Allocated" ? -1 : 1;
      // Priority 2: Longest pending fitting days descending
      return (b.pendingFitDays ?? -1) - (a.pendingFitDays ?? -1);
    })
    .map((e) => ({
      id: `notfit-${e.u.id}`,
      statusTone: e.allocState === "Allocated" ? "bad" : "warn",
      cells: {
        model: e.model,
        variant: e.variant,
        colour: e.colour,
        frame: cleanLabel(e.u.frame_number, "—"),
        allocState: e.allocState,
        customer: e.customerName,
        receivedDate: e.receivedDate || "—",
        allocDate: e.allocDate || "—",
        pendingDays: e.pendingFitDays != null ? `${e.pendingFitDays}d` : "—",
        branch: e.branch,
        fitting: e.fitting.label,
      },
      filterTags: {
        notFitGroup:
          e.allocState === "Allocated" ? "Allocated Not Fitted" : "Unallocated Not Fitted",
        allocState: e.allocState,
        model: e.model,
        branch: e.branch,
      },
    }));

  const prioritySection: StagePrioritySection = {
    id: "not-fitted-priority",
    title: "Not Yet Fitted – Priority Queue",
    subtitle: "Allocated vehicles linked to customer bookings appear first",
    defaultTabId: "all",
    tabs: [
      {
        id: "all",
        label: "All Not Fitted",
        count: totalNotFullFitted,
        tone: totalNotFullFitted > 0 ? "warn" : "good",
        filterTag: null,
      },
      {
        id: "allocated",
        label: "Allocated Not Fitted",
        count: notFitAllocated,
        tone: notFitAllocated > 0 ? "bad" : "good",
        filterTag: {
          key: "notFitGroup",
          value: "Allocated Not Fitted",
          label: "Allocated Not Fitted",
        },
      },
      {
        id: "unallocated",
        label: "Unallocated Not Fitted",
        count: notFitUnallocated,
        tone: notFitUnallocated > 0 ? "warn" : "good",
        filterTag: {
          key: "notFitGroup",
          value: "Unallocated Not Fitted",
          label: "Unallocated Not Fitted",
        },
      },
    ],
    columns: [
      { key: "model", label: "Model" },
      { key: "variant", label: "Variant" },
      { key: "colour", label: "Colour" },
      { key: "frame", label: "Chassis #" },
      { key: "allocState", label: "Allocation" },
      { key: "customer", label: "Customer" },
      { key: "receivedDate", label: "Received" },
      { key: "allocDate", label: "Allocated" },
      { key: "pendingDays", label: "Pending Days", align: "right" },
      { key: "branch", label: "Branch" },
      { key: "fitting", label: "Fitting Status" },
    ],
    records: notFittedPriorityRecords,
  };

  // All physical stock records (sorted with Allocated Not Fitted first, then Full Fitted)
  const records: DrilldownRecord[] = enriched
    .slice()
    .sort((a, b) => {
      const rank = (x: typeof a) =>
        !x.fitting.isFullFitted && x.allocState === "Allocated"
          ? 0
          : !x.fitting.isFullFitted
            ? 1
            : x.allocState === "Allocated"
              ? 2
              : 3;
      return rank(a) - rank(b) || (b.stockAge ?? -1) - (a.stockAge ?? -1);
    })
    .map(
      ({
        u,
        model,
        variant,
        colour,
        allocState,
        fitting,
        fittingGroup,
        comboKey,
        branch,
        customerName,
        receivedDate,
        allocDate,
        pendingFitDays,
      }) => ({
        id: u.id,
        statusTone: !fitting.isFullFitted ? (allocState === "Allocated" ? "bad" : "warn") : "good",
        cells: {
          frame: cleanLabel(u.frame_number, "—"),
          model,
          variant,
          colour,
          branch,
          fitting: fitting.label,
          allocState,
          customer: customerName,
          receivedDate: receivedDate || "—",
          allocDate: allocDate || "—",
          pendingDays: pendingFitDays != null ? `${pendingFitDays}d` : "—",
        },
        filterTags: {
          stockAll: "all",
          model,
          variant,
          colour,
          branch,
          allocState,
          fittingGroup,
          combo: comboKey,
          modelFit: `${model}::${fittingGroup}`,
          variantFit: `${variant}::${fittingGroup}`,
          colourFit: `${colour}::${fittingGroup}`,
          branchFit: `${branch}::${fittingGroup}`,
          modelCombo: `${model}::${comboKey}`,
          variantCombo: `${variant}::${comboKey}`,
          colourCombo: `${colour}::${comboKey}`,
          branchCombo: `${branch}::${comboKey}`,
        },
      }),
    );

  const notes: string[] = [
    "Current physical stock position (excludes sold, invoiced, delivered, in-transit, and transferred-out units).",
    "Full Fitted strictly requires `fitting_status = 'Full Fitting'`. Units with `Unfitted` or blank/unknown fitting status are never classified as Full Fitted.",
  ];
  if (unknownFittingCount > 0) {
    notes.push(
      `${unknownFittingCount} physical stock unit(s) have blank/unknown fitting status and are explicitly tracked under Not Full Fitted as "Unknown / Not Set".`,
    );
  }

  return {
    stage: "full_fit",
    flow: "stock",
    title: "Full Fitting & Stock Readiness",
    subtitle: `${fmtNumber(totalFullFitted)} full fitted of ${fmtNumber(totalPhysicalStock)} physical stock (${fmtPct(overallFittingPct)}) · ${fmtNumber(notFitAllocated)} allocated awaiting fitting`,
    headerScopeLabel: "Current physical stock position",
    totalCount: totalFullFitted,
    kpis: [
      {
        key: "totalPhysical",
        label: "Total Physical Stock",
        value: totalPhysicalStock,
        sub: "Current floor stock",
        tone: "neutral",
        filterTag: { key: "stockAll", value: "all", label: "All Physical Stock" },
      },
      {
        key: "totalFullFitted",
        label: "Total Full Fitted",
        value: totalFullFitted,
        sub: `${fmtPct(overallFittingPct)} of stock`,
        tone: "good",
        filterTag: { key: "fittingGroup", value: "Full Fitted", label: "All Full Fitted" },
      },
      {
        key: "totalNotFitted",
        label: "Total Not Full Fitted",
        value: totalNotFullFitted,
        sub: unknownFittingCount > 0 ? `${unknownFittingCount} unknown/unset` : "Awaiting fitting",
        tone: totalNotFullFitted > 0 ? "bad" : "good",
        filterTag: {
          key: "fittingGroup",
          value: "Not Full Fitted",
          label: "All Not Full Fitted",
        },
      },
      {
        key: "overallPct",
        label: "Overall Fitting %",
        value: fmtPct(overallFittingPct),
        sub: `${totalFullFitted} of ${totalPhysicalStock} units`,
        tone: overallFittingPct >= 80 ? "good" : overallFittingPct >= 50 ? "warn" : "bad",
        filterTag: { key: "fittingGroup", value: "Full Fitted", label: "All Full Fitted" },
      },
      {
        key: "ffAlloc",
        label: "Full Fitted & Allocated",
        value: fullFitAllocated,
        sub: "Ready for delivery",
        tone: "good",
        filterTag: {
          key: "combo",
          value: "Full Fitted::Allocated",
          label: "Full Fitted & Allocated",
        },
      },
      {
        key: "ffUnalloc",
        label: "Full Fitted & Unallocated",
        value: fullFitUnallocated,
        sub: "Ready free stock",
        tone: "good",
        filterTag: {
          key: "combo",
          value: "Full Fitted::Unallocated",
          label: "Full Fitted & Unallocated",
        },
      },
      {
        key: "nfAlloc",
        label: "Not Fitted & Allocated",
        value: notFitAllocated,
        sub: "Priority — customer linked",
        tone: notFitAllocated > 0 ? "bad" : "good",
        filterTag: {
          key: "combo",
          value: "Not Full Fitted::Allocated",
          label: "Not Full Fitted & Allocated",
        },
      },
      {
        key: "nfUnalloc",
        label: "Not Fitted & Unallocated",
        value: notFitUnallocated,
        sub: "Free stock awaiting fit",
        tone: notFitUnallocated > 0 ? "warn" : "good",
        filterTag: {
          key: "combo",
          value: "Not Full Fitted::Unallocated",
          label: "Not Full Fitted & Unallocated",
        },
      },
    ],
    charts: [
      {
        id: "fullfit-status-donut",
        title: `Overall Fitting Completion (${fmtPct(overallFittingPct)})`,
        subtitle: "Current physical stock: Full Fitted vs Not Full Fitted",
        kind: "donut",
        valueLabel: "Units",
        data: [
          {
            name: "Full Fitted",
            value: totalFullFitted,
            color: "#10b981",
            filterTag: { key: "fittingGroup", value: "Full Fitted", label: "All Full Fitted" },
          },
          {
            name: "Not Full Fitted",
            value: totalNotFullFitted,
            color: "#ef4444",
            filterTag: {
              key: "fittingGroup",
              value: "Not Full Fitted",
              label: "All Not Full Fitted",
            },
          },
        ].filter((d) => d.value > 0),
      },
    ],
    pivotTables: [
      fittingVsAllocMatrix,
      buildModelFullFittingPivot(),
      buildCompactFittingPivot(
        "ff-variant-matrix",
        "Variant-wise Fitting Breakdown",
        "Variant",
        "variant",
      ),
      buildCompactFittingPivot(
        "ff-colour-matrix",
        "Colour-wise Fitting Breakdown",
        "Colour",
        "colour",
      ),
      buildCompactFittingPivot(
        "ff-branch-matrix",
        "Branch-wise Fitting Breakdown",
        "Branch",
        "branch",
      ),
    ],
    prioritySection,
    matrices: [],
    columns: [
      { key: "frame", label: "Chassis #" },
      { key: "model", label: "Model" },
      { key: "variant", label: "Variant" },
      { key: "colour", label: "Colour" },
      { key: "branch", label: "Branch" },
      { key: "fitting", label: "Fitting Status" },
      { key: "allocState", label: "Allocation" },
      { key: "customer", label: "Customer" },
      { key: "receivedDate", label: "Received" },
      { key: "allocDate", label: "Allocated" },
      { key: "pendingDays", label: "Pending Days", align: "right" },
    ],
    records,
    notes,
  };
}

/* ── 8. TOTAL STOCK DRILLDOWN ─────────────────────────────────────────────── */

function buildTotalStockDrilldown(
  data: OverviewDataset,
  filters: FlowFilters,
  range: DateRange,
): StageDrilldownData {
  const { lookups } = data;
  const units = data.units.filter((u) => {
    if (!isPhysicalStockUnit(u, data.invoicedUnitIds)) return false;
    if (!matchesPlaceFilters(u.dealer_id, u.location_id, filters)) return false;
    const names = resolveVehicleNames(
      {
        unitId: u.id,
        modelName: u.model_name,
        variantName: u.model_variant,
        colourName: u.colour_name,
      },
      lookups,
    );
    return matchesProductFilters(names, filters);
  });

  // Model sales velocity in selected range for Fast-moving vs Slow-moving indicator
  const salesByModel = new Map<string, number>();
  for (const i of data.invoices) {
    if (!isLiveInvoice(i.status)) continue;
    if (!inDateRange(i.invoice_date ?? i.created_at, filters, range)) continue;
    const names = resolveVehicleNames({ unitId: i.vehicle_unit_id }, lookups);
    salesByModel.set(names.model, (salesByModel.get(names.model) ?? 0) + 1);
  }
  const maxSales = Math.max(1, ...Array.from(salesByModel.values()));

  const ageBuckets = new Map<string, number>(AGE_BUCKETS.map((b) => [b.key, 0]));
  let allocatedCount = 0;
  let fastCount = 0;
  let slowCount = 0;

  const enriched = units.map((u) => {
    const names = resolveVehicleNames(
      {
        unitId: u.id,
        modelName: u.model_name,
        variantName: u.model_variant,
        colourName: u.colour_name,
      },
      lookups,
    );
    const allocState = unitBucket(u) === "allocated" ? "Allocated" : "Unallocated";
    if (allocState === "Allocated") allocatedCount++;
    const branch = formatLocCode(u.location_id ?? u.dealer_id, lookups.locationsById);
    const age = daysSince(u.manufacturing_date ?? u.mrn_date);
    const bucketKey = AGE_BUCKETS.find((b) => age != null && b.test(age))?.key ?? "No date";
    if (ageBuckets.has(bucketKey)) ageBuckets.set(bucketKey, (ageBuckets.get(bucketKey) ?? 0) + 1);

    const soldInPeriod = salesByModel.get(names.model) ?? 0;
    const velocity: "Fast-moving" | "Moderate" | "Slow-moving" =
      age != null && age > 60
        ? "Slow-moving"
        : soldInPeriod >= Math.max(2, Math.ceil(maxSales * 0.3))
          ? "Fast-moving"
          : soldInPeriod === 0 && (age ?? 0) > 30
            ? "Slow-moving"
            : "Moderate";
    if (velocity === "Fast-moving") fastCount++;
    if (velocity === "Slow-moving") slowCount++;
    return { u, ...names, allocState, branch, age, bucketKey, velocity };
  });

  const unallocatedCount = enriched.length - allocatedCount;

  const mvcMatrix = tallyMatrix(
    enriched.map((e) => ({
      label: `${e.model} · ${e.variant}`,
      subLabel: e.colour,
      filterKey: "mvc",
      filterValue: `${e.model}::${e.variant}::${e.colour}`,
    })),
    enriched.length,
  );

  const records: DrilldownRecord[] = enriched.map(
    ({ u, model, variant, colour, allocState, branch, age, bucketKey, velocity }) => ({
      id: u.id,
      statusTone:
        bucketKey === "90+" || velocity === "Slow-moving"
          ? "bad"
          : allocState === "Allocated"
            ? "warn"
            : "good",
      cells: {
        frame: cleanLabel(u.frame_number, "—"),
        engine: cleanLabel(u.engine_number, "—"),
        model,
        variant,
        colour,
        branch,
        allocState,
        fitting: cleanLabel(u.fitting_status, "—"),
        velocity,
        age: age != null ? `${age}d` : "—",
      },
      filterTags: {
        allocState,
        branch,
        ageBucket: bucketKey,
        velocity,
        mvc: `${model}::${variant}::${colour}`,
      },
    }),
  );

  return {
    stage: "total_stock",
    flow: "stock",
    title: "Total Physical Stock (Current Position)",
    subtitle: `${fmtNumber(units.length)} floor units · ${fmtNumber(unallocatedCount)} unallocated · ${fmtNumber(allocatedCount)} allocated`,
    totalCount: units.length,
    kpis: [
      { key: "avail", label: "Total Floor Stock", value: units.length, tone: "neutral" },
      {
        key: "unalloc",
        label: "Unallocated Stock",
        value: unallocatedCount,
        tone: "good",
        filterTag: { key: "allocState", value: "Unallocated", label: "Unallocated Stock" },
      },
      {
        key: "alloc",
        label: "Allocated Stock",
        value: allocatedCount,
        tone: "warn",
        filterTag: { key: "allocState", value: "Allocated", label: "Allocated Stock" },
      },
      {
        key: "fast",
        label: "Fast-moving",
        value: fastCount,
        tone: "good",
        filterTag: { key: "velocity", value: "Fast-moving", label: "Fast-moving Stock" },
      },
      {
        key: "slow",
        label: "Slow-moving (>60d)",
        value: slowCount,
        tone: slowCount ? "bad" : "good",
        filterTag: { key: "velocity", value: "Slow-moving", label: "Slow-moving Stock" },
      },
    ],
    charts: [
      {
        id: "stock-ageing",
        title: "Stock Ageing Buckets",
        subtitle: "Days since manufacturing (fallback MRN date)",
        kind: "bar",
        valueLabel: "Units",
        data: AGE_BUCKETS.map((b) => ({
          name: b.label,
          value: ageBuckets.get(b.key) ?? 0,
          filterTag: { key: "ageBucket", value: b.key, label: `Aged ${b.label}` },
        })),
      },
      {
        id: "stock-velocity",
        title: "Fast-moving vs Slow-moving Mix",
        kind: "donut",
        valueLabel: "Units",
        data: [
          {
            name: "Fast-moving",
            value: fastCount,
            color: "var(--chart-7)",
            filterTag: { key: "velocity", value: "Fast-moving", label: "Fast-moving Stock" },
          },
          {
            name: "Moderate",
            value: units.length - fastCount - slowCount,
            color: "var(--chart-6)",
            filterTag: { key: "velocity", value: "Moderate", label: "Moderate Stock" },
          },
          {
            name: "Slow-moving",
            value: slowCount,
            color: "var(--chart-4)",
            filterTag: { key: "velocity", value: "Slow-moving", label: "Slow-moving Stock" },
          },
        ].filter((d) => d.value > 0),
      },
    ],
    matrices: [
      {
        id: "ts-branch",
        title: "Branch-wise Physical Stock",
        primaryHeader: "Branch",
        countHeader: "Units",
        pctHeader: "Share",
        rows: tallyMatrix(
          enriched.map((e) => ({ label: e.branch, filterKey: "branch", filterValue: e.branch })),
          enriched.length,
        ),
      },
      {
        id: "ts-mvc",
        title: "Model · Variant · Colour Matrix",
        primaryHeader: "Model · Variant (Colour)",
        countHeader: "Units",
        pctHeader: "Share",
        rows: mvcMatrix,
      },
    ],
    columns: [
      { key: "frame", label: "Frame #" },
      { key: "engine", label: "Engine #" },
      { key: "model", label: "Model" },
      { key: "variant", label: "Variant" },
      { key: "colour", label: "Colour" },
      { key: "branch", label: "Branch" },
      { key: "allocState", label: "Allocation" },
      { key: "fitting", label: "Fitting" },
      { key: "velocity", label: "Movement" },
      { key: "age", label: "Age", align: "right" },
    ],
    records,
    notes: [
      "Stock KPIs reflect current physical floor inventory (as-of today) regardless of the sales transaction date range. Fast/slow movement combines model retail velocity in the active date range with unit manufacturing age.",
    ],
  };
}

/* ── 9. IN TRANSIT DRILLDOWN ──────────────────────────────────────────────── */

function buildInTransitDrilldown(
  data: OverviewDataset,
  filters: FlowFilters,
  todayYmd: string,
): StageDrilldownData {
  const { lookups } = data;
  const units = data.units.filter((u) => {
    if (!isActiveTransitUnit(u, data.invoicedUnitIds)) return false;
    if (filters.dealerId && u.dealer_id !== filters.dealerId) return false;
    if (filters.branchId && u.location_id && u.location_id !== filters.branchId) return false;
    const names = resolveVehicleNames(
      {
        unitId: u.id,
        modelName: u.model_name,
        variantName: u.model_variant,
        colourName: u.colour_name,
      },
      lookups,
    );
    return matchesProductFilters(names, filters);
  });

  const enriched = units.map((u) => {
    const names = resolveVehicleNames(
      {
        unitId: u.id,
        modelName: u.model_name,
        variantName: u.model_variant,
        colourName: u.colour_name,
      },
      lookups,
    );
    const transitDays = daysBetweenToday(u.dispatch_date, todayYmd);
    const delayed = transitDays != null && transitDays > IN_TRANSIT_DELAY_SLA_DAYS;
    const allocState = isAllocated(u.vehicle_status) ? "Allocated" : "Unallocated";
    const branch = formatLocCode(
      u.location_id ?? u.dealer_id,
      lookups.locationsById,
      "Dealer Pool",
    );
    return { u, ...names, transitDays, delayed, allocState, branch };
  });

  const delayedCount = enriched.filter((e) => e.delayed).length;
  const allocatedCount = enriched.filter((e) => e.allocState === "Allocated").length;
  const unallocatedCount = enriched.length - allocatedCount;

  const records: DrilldownRecord[] = enriched.map(
    ({ u, model, variant, colour, transitDays, delayed, allocState, branch }) => ({
      id: u.id,
      statusTone: delayed ? "bad" : allocState === "Allocated" ? "warn" : "good",
      cells: {
        frame: cleanLabel(u.frame_number, "—"),
        loadRef: cleanLabel(u.hmsi_load_ref, "—"),
        model,
        variant,
        colour,
        dispatchDate: (u.dispatch_date ?? "").slice(0, 10) || "—",
        transitDays: transitDays != null ? `${transitDays}d` : "—",
        branch,
        allocState,
        truck: cleanLabel(u.truck_number, "—"),
      },
      filterTags: {
        model,
        branch,
        allocState,
        delayState: delayed ? "Delayed" : "On Schedule",
      },
    }),
  );

  return {
    stage: "in_transit",
    flow: "stock",
    title: "In-Transit Incoming Vehicles",
    subtitle: `${fmtNumber(units.length)} units dispatched · ${fmtNumber(delayedCount)} delayed (>${IN_TRANSIT_DELAY_SLA_DAYS} days)`,
    totalCount: units.length,
    kpis: [
      { key: "total", label: "In Transit Total", value: units.length, tone: "neutral" },
      {
        key: "delayed",
        label: `Delayed (>${IN_TRANSIT_DELAY_SLA_DAYS}d)`,
        value: delayedCount,
        tone: delayedCount ? "bad" : "good",
        filterTag: { key: "delayState", value: "Delayed", label: "Delayed In-Transit" },
      },
      {
        key: "alloc",
        label: "Allocated Incoming",
        value: allocatedCount,
        tone: "warn",
        filterTag: { key: "allocState", value: "Allocated", label: "Allocated Incoming" },
      },
      {
        key: "unalloc",
        label: "Unallocated Incoming",
        value: unallocatedCount,
        tone: "good",
        filterTag: { key: "allocState", value: "Unallocated", label: "Unallocated Incoming" },
      },
    ],
    charts: [
      {
        id: "transit-alloc",
        title: "Allocated vs Unallocated Incoming",
        kind: "donut",
        valueLabel: "Units",
        data: [
          {
            name: "Unallocated",
            value: unallocatedCount,
            color: "var(--chart-7)",
            filterTag: { key: "allocState", value: "Unallocated", label: "Unallocated Incoming" },
          },
          {
            name: "Allocated",
            value: allocatedCount,
            color: "var(--chart-3)",
            filterTag: { key: "allocState", value: "Allocated", label: "Allocated Incoming" },
          },
        ].filter((d) => d.value > 0),
      },
    ],
    matrices: [
      {
        id: "tr-model",
        title: "Model-wise In-Transit Matrix",
        primaryHeader: "Model",
        countHeader: "Units",
        pctHeader: "Share",
        rows: tallyMatrix(
          enriched.map((e) => ({ label: e.model, filterKey: "model", filterValue: e.model })),
          enriched.length,
        ),
      },
      {
        id: "tr-branch",
        title: "Branch / Dealer Incoming Vehicles",
        primaryHeader: "Destination",
        countHeader: "Units",
        pctHeader: "Share",
        rows: tallyMatrix(
          enriched.map((e) => ({ label: e.branch, filterKey: "branch", filterValue: e.branch })),
          enriched.length,
        ),
      },
    ],
    columns: [
      { key: "frame", label: "Frame #" },
      { key: "loadRef", label: "Load Ref" },
      { key: "model", label: "Model" },
      { key: "variant", label: "Variant" },
      { key: "colour", label: "Colour" },
      { key: "dispatchDate", label: "Dispatch Date" },
      { key: "transitDays", label: "In Transit", align: "right" },
      { key: "branch", label: "Destination" },
      { key: "allocState", label: "Allocation" },
      { key: "truck", label: "Truck #" },
    ],
    records,
    notes: [
      `Notice: The current \`vehicle_units\` schema stores \`dispatch_date\` and \`received_date\`, but has no separate \`expected_arrival_date\` column. Vehicles dispatched more than ${IN_TRANSIT_DELAY_SLA_DAYS} days ago without receipt are flagged as Delayed.`,
    ],
  };
}

/* ── 10. FUTURE STOCK DRILLDOWN (Strictly Independent of Global Date Filter) ── */

function buildFutureStockDrilldown(
  data: OverviewDataset,
  filters: FlowFilters,
  todayYmd: string,
  pipeline: ReturnType<typeof computePipelineStages>,
): StageDrilldownData {
  const { lookups } = data;
  // Strictly ignore global date range AND sales executive filters!
  // Applies Dealer (or parent Dealer of selected Branch), Model, Variant, Colour filters.
  const lines = data.futurePlans.filter((fp) =>
    matchesFutureStockFilters(fp, filters, lookups.locationsById),
  );

  const totalQty = lines.reduce((s, r) => s + r.quantity, 0);
  const confirmedQty = lines
    .filter((r) => isConfirmedLoadPlanStatus(r.status))
    .reduce((s, r) => s + r.quantity, 0);
  const pendingQty = totalQty - confirmedQty;

  // Expected arrival horizon buckets relative to current date (todayYmd)
  const arrivalTotals = new Map<FutureArrivalBucketKey, number>(
    FUTURE_ARRIVAL_BUCKETS.map((b) => [b.key, 0]),
  );
  for (const fp of lines) {
    const b = futureArrivalBucket(fp.plannedDate, todayYmd);
    arrivalTotals.set(b, (arrivalTotals.get(b) ?? 0) + fp.quantity);
  }
  const overdueQty = arrivalTotals.get("overdue") ?? 0;
  const within7Qty = arrivalTotals.get("within_7") ?? 0;
  const within8To15Qty = arrivalTotals.get("within_8_15") ?? 0;
  const within16To30Qty = arrivalTotals.get("within_16_30") ?? 0;
  const after30Qty = arrivalTotals.get("after_30") ?? 0;
  const noDateQty = arrivalTotals.get("no_date") ?? 0;

  const arrivalWindowChartData: StageChartPoint[] = FUTURE_ARRIVAL_BUCKETS.map((b) => ({
    name: b.label,
    value: arrivalTotals.get(b.key) ?? 0,
    tone: b.tone,
    filterTag: { key: "arrivalBucket", value: b.key, label: b.label },
  }));

  // Month-wise future stock
  const byMonth = new Map<string, number>();
  for (const fp of lines) {
    const m = fp.plannedDate ? fp.plannedDate.slice(0, 7) : "Unscheduled";
    byMonth.set(m, (byMonth.get(m) ?? 0) + fp.quantity);
  }
  const monthChartData: StageChartPoint[] = Array.from(byMonth.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([m, qty]) => ({
      name: m,
      value: qty,
      filterTag: { key: "month", value: m, label: `Month ${m}` },
    }));

  // Model-wise Future Stock (summed by quantity)
  const modelTotals = new Map<string, number>();
  for (const fp of lines) {
    modelTotals.set(fp.modelName, (modelTotals.get(fp.modelName) ?? 0) + fp.quantity);
  }
  const modelMatrix: StageMatrixRow[] = Array.from(modelTotals.entries())
    .map(([model, qty]) => ({
      key: `future-model::${model}`,
      label: model,
      count: qty,
      pct: safePct(qty, totalQty) ?? 0,
      filterTag: { key: "model", value: model, label: `Model: ${model}` },
    }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));

  // Variant and Colour-wise Future Stock (summed by quantity)
  const vcMap = new Map<string, StageMatrixRow>();
  for (const fp of lines) {
    const k = `vc::${fp.variantName}::${fp.colourName}`;
    const cur = vcMap.get(k) ?? {
      key: k,
      label: `${fp.variantName} · ${fp.colourName}`,
      subLabel: fp.modelName,
      count: 0,
      filterTag: {
        key: "vc",
        value: `${fp.variantName}::${fp.colourName}`,
        label: `${fp.variantName} · ${fp.colourName}`,
      },
    };
    cur.count += fp.quantity;
    vcMap.set(k, cur);
  }
  const vcMatrix = Array.from(vcMap.values())
    .map((r) => ({ ...r, pct: safePct(r.count, totalQty) ?? 0 }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));

  // Branch / Dealer-wise Future Stock (load_plans stores dealer_id at dealer level)
  const dealerTotals = new Map<string, number>();
  for (const fp of lines) {
    const locLabel = formatLocCode(fp.dealerId, lookups.locationsById, "All / Unassigned");
    dealerTotals.set(locLabel, (dealerTotals.get(locLabel) ?? 0) + fp.quantity);
  }
  const branchMatrix: StageMatrixRow[] = Array.from(dealerTotals.entries())
    .map(([locLabel, qty]) => ({
      key: `future-loc::${locLabel}`,
      label: locLabel,
      count: qty,
      pct: safePct(qty, totalQty) ?? 0,
      filterTag: { key: "dealer", value: locLabel, label: `Dealer / Branch: ${locLabel}` },
    }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));

  // Booking demand vs Future stock availability (by model)
  const openBookingsByModel = new Map<string, number>();
  for (const b of data.bookings) {
    if (isCancelledStatus(b.status) || !pipeline.isCurrent(b.id)) continue;
    if (!matchesPlaceFilters(b.dealer_id, b.location_id, filters)) continue;
    const names = resolveVehicleNames(
      { unitId: b.vehicle_unit_id, variantId: b.vehicle_variant_id, colourId: b.colour_id },
      lookups,
    );
    if (!matchesProductFilters(names, filters)) continue;
    openBookingsByModel.set(names.model, (openBookingsByModel.get(names.model) ?? 0) + 1);
  }
  const demandVsFuture: StageMatrixRow[] = Array.from(
    new Set([...openBookingsByModel.keys(), ...modelTotals.keys()]),
  )
    .map((model) => {
      const demand = openBookingsByModel.get(model) ?? 0;
      const supply = modelTotals.get(model) ?? 0;
      const gap = supply - demand;
      return {
        key: `fvsb::${model}`,
        label: model,
        count: demand,
        secondary: supply,
        tertiary: gap,
        tone: gap < 0 ? ("bad" as const) : ("good" as const),
        filterTag: { key: "model", value: model, label: model },
      };
    })
    .filter((r) => r.count > 0 || (r.secondary ?? 0) > 0)
    .sort((a, b) => b.count - a.count || (b.secondary ?? 0) - (a.secondary ?? 0));

  const arrivalLabelByKey = new Map(FUTURE_ARRIVAL_BUCKETS.map((b) => [b.key, b.label]));

  const records: DrilldownRecord[] = lines
    .slice()
    .sort((a, b) => {
      const da = a.plannedDate ?? "9999-99-99";
      const db = b.plannedDate ?? "9999-99-99";
      return da.localeCompare(db) || a.loadRef.localeCompare(b.loadRef);
    })
    .map((fp) => {
      const confState = isConfirmedLoadPlanStatus(fp.status) ? "Confirmed" : "Pending Confirmation";
      const month = fp.plannedDate ? fp.plannedDate.slice(0, 7) : "Unscheduled";
      const arrivalBucket = futureArrivalBucket(fp.plannedDate, todayYmd);
      const arrivalLabel = arrivalLabelByKey.get(arrivalBucket) ?? "—";
      const dealerLabel = formatLocCode(fp.dealerId, lookups.locationsById, "All / Unassigned");
      return {
        id: fp.id,
        statusTone:
          arrivalBucket === "overdue" ? "bad" : confState === "Confirmed" ? "good" : "warn",
        cells: {
          loadRef: cleanLabel(fp.loadRef, "—"),
          plannedDate: fp.plannedDate ?? "—",
          arrivalWindow: arrivalLabel,
          dealer: dealerLabel,
          model: fp.modelName,
          variant: fp.variantName,
          colour: fp.colourName,
          quantity: fp.quantity,
          status: confState,
        },
        filterTags: {
          futureAll: "all",
          confState,
          arrivalBucket,
          month,
          dealer: dealerLabel,
          model: fp.modelName,
          vc: `${fp.variantName}::${fp.colourName}`,
        },
      };
    });

  return {
    stage: "future_stock",
    flow: "stock",
    title: "Future Stock & Upcoming Supply",
    subtitle: `${fmtNumber(totalQty)} planned units across ${fmtNumber(lines.length)} lines (independent of global date filter)`,
    headerScopeLabel: "Upcoming Supply · Independent of Date Filter",
    totalCount: totalQty,
    kpis: [
      {
        key: "total",
        label: "Total Future Stock",
        value: totalQty,
        sub: "Independent of date filter",
        tone: "neutral",
        filterTag: { key: "futureAll", value: "all", label: "All Future Stock" },
      },
      {
        key: "confirmed",
        label: "Confirmed Future Stock",
        value: confirmedQty,
        tone: "good",
        filterTag: { key: "confState", value: "Confirmed", label: "Confirmed Future Stock" },
      },
      {
        key: "pending",
        label: "Pending Confirmation",
        value: pendingQty,
        tone: pendingQty ? "warn" : "good",
        filterTag: {
          key: "confState",
          value: "Pending Confirmation",
          label: "Pending Confirmation",
        },
      },
      {
        key: "within7",
        label: "Expected Within 7 Days",
        value: within7Qty,
        tone: within7Qty > 0 ? "good" : "neutral",
        filterTag: {
          key: "arrivalBucket",
          value: "within_7",
          label: "Expected Within 7 Days",
        },
      },
      {
        key: "within8_15",
        label: "Expected Within 8–15 Days",
        value: within8To15Qty,
        tone: "neutral",
        filterTag: {
          key: "arrivalBucket",
          value: "within_8_15",
          label: "Expected Within 8–15 Days",
        },
      },
      {
        key: "within16_30",
        label: "Expected Within 16–30 Days",
        value: within16To30Qty,
        tone: "neutral",
        filterTag: {
          key: "arrivalBucket",
          value: "within_16_30",
          label: "Expected Within 16–30 Days",
        },
      },
      {
        key: "after30",
        label: "Expected After 30 Days",
        value: after30Qty,
        tone: "neutral",
        filterTag: {
          key: "arrivalBucket",
          value: "after_30",
          label: "Expected After 30 Days",
        },
      },
      {
        key: "overdue",
        label: "Overdue Expected Arrivals",
        value: overdueQty,
        sub: "Planned date passed",
        tone: overdueQty > 0 ? "bad" : "good",
        filterTag: {
          key: "arrivalBucket",
          value: "overdue",
          label: "Overdue Expected Arrivals",
        },
      },
      {
        key: "noDate",
        label: "Arrival Date Not Available",
        value: noDateQty,
        tone: noDateQty > 0 ? "warn" : "neutral",
        filterTag: {
          key: "arrivalBucket",
          value: "no_date",
          label: "Arrival Date Not Available",
        },
      },
    ],
    charts: [
      {
        id: "future-arrival-window",
        title: "Expected Arrival Window",
        subtitle: "Relative to current application date (independent of global date range)",
        badge: "Independent of Date Filter",
        kind: "bar",
        valueLabel: "Planned Units",
        data: arrivalWindowChartData,
      },
      {
        id: "future-monthly",
        title: "Month-wise Future Stock",
        subtitle: "Expected arrival period by load plan date",
        kind: "bar",
        valueLabel: "Planned Units",
        data: monthChartData,
      },
    ],
    matrices: [
      {
        id: "future-model",
        title: "Model-wise Future Stock",
        badge: "Independent of Date Filter",
        primaryHeader: "Model",
        countHeader: "Planned Qty",
        pctHeader: "Share",
        rows: modelMatrix,
      },
      {
        id: "future-vc",
        title: "Variant & Colour-wise Future Stock",
        primaryHeader: "Variant · Colour",
        countHeader: "Planned Qty",
        pctHeader: "Share",
        rows: vcMatrix,
      },
      {
        id: "future-branch",
        title: "Branch / Dealer-wise Future Stock",
        subtitle: "Load plans are tracked at dealer level (`load_plans.dealer_id`)",
        primaryHeader: "Dealer / Branch",
        countHeader: "Planned Qty",
        pctHeader: "Share",
        rows: branchMatrix,
      },
      {
        id: "future-vs-booking",
        title: "Booking Demand vs Future Stock",
        primaryHeader: "Model",
        countHeader: "Open Bookings",
        secondaryHeader: "Future Stock",
        tertiaryHeader: "Net Supply",
        rows: demandVsFuture,
      },
    ],
    columns: [
      { key: "loadRef", label: "Load Ref" },
      { key: "plannedDate", label: "Expected Date" },
      { key: "arrivalWindow", label: "Arrival Window" },
      { key: "dealer", label: "Dealer" },
      { key: "model", label: "Model" },
      { key: "variant", label: "Variant" },
      { key: "colour", label: "Colour" },
      { key: "quantity", label: "Qty", align: "right" },
      { key: "status", label: "Confirmation" },
    ],
    records,
    notes: [
      "Future Stock is strictly independent of the global dashboard date range and sales executive filter — it always shows current upcoming supply.",
      "Follows Smart Honda retained load plan rules (planned_date ≥ 21 Sep 2026, excluding cancelled plans and any load ref already received into In Transit or physical stock to prevent double counting).",
      "`load_plans` stores supply at the Dealer level (`dealer_id`) without a branch-level `location_id`; selecting a Branch scopes Future Stock to that branch's parent Dealer.",
    ],
  };
}

/* ── Record Filtering & Excel Export ──────────────────────────────────────── */

export function filterDrilldownRecords(
  records: DrilldownRecord[],
  activeTag: DrilldownFilterTag | null,
  searchTerm: string,
): DrilldownRecord[] {
  const q = normText(searchTerm);
  return records.filter((r) => {
    if (activeTag) {
      const val = r.filterTags[activeTag.key];
      if (Array.isArray(val)) {
        if (!val.includes(activeTag.value)) return false;
      } else if (val !== activeTag.value) {
        return false;
      }
    }
    if (!q) return true;
    return Object.values(r.cells).some((v) => normText(String(v)).includes(q));
  });
}

function safeSheetName(raw: string, used: Set<string>): string {
  const cleaned =
    raw
      .replace(/[\\/?*[\]:]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 31) || "Sheet";
  let candidate = cleaned;
  let i = 2;
  while (used.has(candidate.toLowerCase())) {
    const suffix = ` ${i++}`;
    candidate = `${cleaned.slice(0, 31 - suffix.length)}${suffix}`;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

export function exportFlowStageToExcel(
  data: StageDrilldownData,
  filteredRecords: DrilldownRecord[],
  workspaceSlug?: string,
  activeColumns?: DrilldownColumn[],
): void {
  const wb = XLSX.utils.book_new();
  const usedNames = new Set<string>();

  // Sheet 1: KPI & Matrix Summary
  const summaryRows: Record<string, string | number>[] = [
    { Section: "Stage", Metric: data.title, Value: data.totalCount, Detail: data.subtitle },
    ...data.kpis.map((k) => ({
      Section: "KPI",
      Metric: k.label,
      Value: k.value,
      Detail: k.sub ?? "",
    })),
  ];
  for (const m of data.matrices) {
    for (const r of m.rows) {
      summaryRows.push({
        Section: m.title,
        Metric: r.subLabel ? `${r.label} (${r.subLabel})` : r.label,
        Value: r.count,
        Detail:
          r.pct != null
            ? fmtPct(r.pct)
            : r.secondary != null
              ? `${m.secondaryHeader ?? "Secondary"}: ${r.secondary}`
              : "",
      });
    }
  }
  const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
  XLSX.utils.book_append_sheet(wb, wsSummary, safeSheetName("Summary", usedNames));

  // Dedicated sheets for multi-column pivot/comparison matrices
  for (const pt of data.pivotTables ?? []) {
    const pivotRows = pt.rows.map((r) => {
      const rowObj: Record<string, string | number> = {
        [pt.rowHeader]: r.subLabel ? `${r.label} (${r.subLabel})` : r.label,
      };
      pt.columns.forEach((col, idx) => {
        rowObj[col.label] = r.cells[idx]?.value ?? "";
      });
      return rowObj;
    });
    const wsPivot = XLSX.utils.json_to_sheet(
      pivotRows.length ? pivotRows : [{ Message: "No matching records" }],
    );
    XLSX.utils.book_append_sheet(wb, wsPivot, safeSheetName(pt.title, usedNames));
  }

  // Dedicated sheet for Priority Section (e.g., Not Yet Fitted Priority Queue)
  if (data.prioritySection) {
    const pRows = data.prioritySection.records.map((rec) => {
      const out: Record<string, string | number> = {};
      for (const c of data.prioritySection!.columns) {
        out[c.label] = rec.cells[c.key] ?? "";
      }
      return out;
    });
    const wsPrio = XLSX.utils.json_to_sheet(
      pRows.length ? pRows : [{ Message: "No pending records" }],
    );
    XLSX.utils.book_append_sheet(wb, wsPrio, safeSheetName(data.prioritySection.title, usedNames));
  }

  // Sheet: Currently Displayed / Filtered Detailed Records
  const cols = activeColumns ?? data.columns;
  const recRows = filteredRecords.map((rec) => {
    const out: Record<string, string | number> = {};
    for (const c of cols) {
      out[c.label] = rec.cells[c.key] ?? "";
    }
    return out;
  });
  const wsRec = XLSX.utils.json_to_sheet(
    recRows.length ? recRows : [{ Message: "No matching records" }],
  );
  XLSX.utils.book_append_sheet(wb, wsRec, safeSheetName("Records", usedNames));

  // Extra record sets (e.g., All-Date Pending Booking Ageing records)
  for (const [, set] of Object.entries(data.extraRecordSets ?? {})) {
    const extraRows = set.records.map((rec) => {
      const out: Record<string, string | number> = {};
      for (const c of set.columns) {
        out[c.label] = rec.cells[c.key] ?? "";
      }
      return out;
    });
    const wsExtra = XLSX.utils.json_to_sheet(
      extraRows.length ? extraRows : [{ Message: "No matching records" }],
    );
    XLSX.utils.book_append_sheet(wb, wsExtra, safeSheetName(set.title, usedNames));
  }

  const stamp = ymd(new Date());
  const prefix = workspaceSlug ? `${workspaceSlug}-` : "";
  XLSX.writeFile(wb, `${prefix}flow-${data.stage}-${stamp}.xlsx`);
}

export function exportPrioritySectionToExcel(
  section: StagePrioritySection,
  filteredRecords: DrilldownRecord[],
  workspaceSlug?: string,
): void {
  const wb = XLSX.utils.book_new();
  const rows = filteredRecords.map((rec) => {
    const out: Record<string, string | number> = {};
    for (const c of section.columns) {
      out[c.label] = rec.cells[c.key] ?? "";
    }
    return out;
  });
  const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ Message: "No matching records" }]);
  XLSX.utils.book_append_sheet(wb, ws, "Not Fitted Priority");
  const stamp = ymd(new Date());
  const prefix = workspaceSlug ? `${workspaceSlug}-` : "";
  XLSX.writeFile(wb, `${prefix}flow-${section.id}-${stamp}.xlsx`);
}
