/**
 * Enquiry → Invoice duration.
 *
 * Joins retail invoices to the enquiries imported from the Honda lead app on
 * the last 10 digits of the mobile number, taking the EARLIEST enquiry date per
 * customer. Only a slice of invoices can be matched (many customers are keyed
 * into the lead app at invoice time, or never keyed at all), so every screen
 * that uses this must show the match coverage alongside the averages.
 */
import { useQuery } from "@tanstack/react-query";
import { pagedSelect, unwrap } from "@/services/database";
import { isLiveInvoice } from "@/lib/record-status";
import { normMobile } from "@/lib/lead-enquiries";
import type { EnquiryRow } from "@/lib/lead-enquiries.types";

export interface DurationInvoice {
  id: string;
  number: string | null;
  invoice_date: string | null;
  customer_name: string | null;
  customer_phone: string | null;
  dealer_id: string | null;
  location_id: string | null;
  status: string | null;
  exe_name: string | null;
  booked_by_employee_id: string | null;
}

const INVOICE_COLUMNS =
  "id, number, invoice_date, customer_name, customer_phone, dealer_id, location_id, status, exe_name, booked_by_employee_id";

/** Every non-cancelled invoice in the workspace, paged safely. */
export function useDurationInvoices(wsId: string | undefined) {
  return useQuery({
    queryKey: ["enquiry-to-invoice", "invoices", wsId],
    enabled: !!wsId,
    queryFn: async () => {
      const rows = unwrap(
        await pagedSelect<DurationInvoice>({
          table: "sales_invoices",
          columns: INVOICE_COLUMNS,
          filters: [{ op: "eq", column: "workspace_id", value: wsId! }],
          orderBy: { column: "id", ascending: true },
          label: "invoices (enquiry duration)",
        }),
      );
      return rows.filter((r) => isLiveInvoice(r.status));
    },
  });
}

export interface DurationRow {
  id: string;
  number: string | null;
  invoiceDate: string | null;
  customerName: string;
  mobile: string | null;
  dealerId: string | null;
  branchId: string | null;
  exec: string | null;
  model: string | null;
  variant: string | null;
  /** yyyy-MM-dd of the first enquiry, when one matched. */
  enquiryDate: string | null;
  /** Whole days between first enquiry and invoice; null when unmatched. */
  days: number | null;
  /** Enquiry was keyed into the app after the invoice date. */
  loggedAfter: boolean;
}

const dayDiff = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);

interface EnquiryHit {
  date: string;
  model: string | null;
  variant: string | null;
  dse: string | null;
}

/** Earliest enquiry per normalised mobile number. */
export function firstEnquiryByMobile(enquiries: EnquiryRow[]): Map<string, EnquiryHit> {
  const map = new Map<string, EnquiryHit>();
  for (const e of enquiries) {
    const key = normMobile(e.mobile_norm ?? e.mobile);
    const d = e.enquiry_date?.slice(0, 10);
    if (!key || !d) continue;
    const prev = map.get(key);
    if (!prev || d < prev.date) {
      map.set(key, {
        date: d,
        model: e.model_name ?? null,
        variant: e.model_variant ?? null,
        dse: e.dse_name ?? null,
      });
    }
  }
  return map;
}

export function buildDurationRows(
  invoices: DurationInvoice[],
  enquiries: EnquiryRow[],
): DurationRow[] {
  const first = firstEnquiryByMobile(enquiries);
  return invoices.map((i) => {
    const mobile = normMobile(i.customer_phone);
    const hit = mobile ? first.get(mobile) ?? null : null;
    const inv = i.invoice_date?.slice(0, 10) ?? null;
    let days: number | null = null;
    let loggedAfter = false;
    if (hit && inv) {
      const raw = dayDiff(hit.date, inv);
      loggedAfter = raw < 0;
      days = raw < 0 ? 0 : raw;
    }
    return {
      id: i.id,
      number: i.number,
      invoiceDate: inv,
      customerName: (i.customer_name ?? "").trim() || "—",
      mobile,
      dealerId: i.dealer_id,
      branchId: i.location_id,
      exec: (i.exe_name ?? "").trim() || hit?.dse || null,
      model: hit?.model ?? null,
      variant: hit?.variant ?? null,
      enquiryDate: hit?.date ?? null,
      days,
      loggedAfter,
    };
  });
}

export interface DurationBucket {
  name: string;
  value: number;
}

const BUCKETS: { name: string; test: (d: number) => boolean }[] = [
  { name: "Same day", test: (d) => d === 0 },
  { name: "1-3 d", test: (d) => d >= 1 && d <= 3 },
  { name: "4-7 d", test: (d) => d >= 4 && d <= 7 },
  { name: "8-15 d", test: (d) => d >= 8 && d <= 15 },
  { name: "16-30 d", test: (d) => d >= 16 && d <= 30 },
  { name: "31-60 d", test: (d) => d >= 31 && d <= 60 },
  { name: "60+ d", test: (d) => d > 60 },
];

export function durationBuckets(rows: DurationRow[]): DurationBucket[] {
  const out = BUCKETS.map((b) => ({ name: b.name, value: 0 }));
  for (const r of rows) {
    if (r.days == null) continue;
    const idx = BUCKETS.findIndex((b) => b.test(r.days!));
    if (idx >= 0) out[idx].value++;
  }
  return out;
}

export interface DurationStats {
  total: number;
  matched: number;
  coverage: number;
  avg: number | null;
  median: number | null;
  min: number | null;
  max: number | null;
  sameDay: number;
  loggedAfter: number;
}

export function durationStats(rows: DurationRow[]): DurationStats {
  const days = rows.filter((r) => r.days != null).map((r) => r.days!) as number[];
  const sorted = [...days].sort((a, b) => a - b);
  const median = sorted.length
    ? sorted.length % 2
      ? sorted[(sorted.length - 1) / 2]
      : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2
    : null;
  return {
    total: rows.length,
    matched: days.length,
    coverage: rows.length ? (days.length / rows.length) * 100 : 0,
    avg: days.length ? days.reduce((a, b) => a + b, 0) / days.length : null,
    median,
    min: sorted.length ? sorted[0] : null,
    max: sorted.length ? sorted[sorted.length - 1] : null,
    sameDay: days.filter((d) => d === 0).length,
    loggedAfter: rows.filter((r) => r.loggedAfter).length,
  };
}

/** CSV text for the detail table. */
export function durationCsv(rows: DurationRow[], branchName: (id: string | null) => string): string {
  const head = [
    "First enquiry date", "Invoice date", "Days", "Invoice no", "Customer", "Mobile",
    "Model", "Variant", "Executive", "Branch",
  ];
  const esc = (v: string | number | null) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const lines = rows.map((r) =>
    [
      r.enquiryDate ?? "", r.invoiceDate ?? "", r.days ?? "", r.number ?? "", r.customerName,
      r.mobile ?? "", r.model ?? "", r.variant ?? "", r.exec ?? "", branchName(r.branchId),
    ].map(esc).join(","),
  );
  return [head.map(esc).join(","), ...lines].join("\n");
}
