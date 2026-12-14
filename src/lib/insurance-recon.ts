import { isLiveRecord, isRetailedInvoice } from "@/lib/record-status";
import { parseRetailDate } from "@/lib/retail-recon";

/** One policy row read from an insurer's monthly report sheet. */
export interface InsuranceFileRow {
  /** Insurer — the sheet name, or the "portal name" column on a by-party list. */
  agency: string;
  policy_number: string;
  insurance_date: string;
  chassis_no: string;
  engine_no: string;
  customer_name: string;
  mobile: string;
  /** Policy taken outside the dealership: name + insurer only, no policy number. */
  outside?: boolean;
}

/** A live sale the policies are matched against. */
export interface ReconSale {
  id: string;
  number: string | null;
  status: string | null;
  invoice_date: string | null;
  customer_name: string | null;
  customer_id: string | null;
  phone: string | null;
  dealer_id: string | null;
  location_id: string | null;
  vehicle_unit_id: string | null;
  booked_by_employee_id: string | null;
  frame_number: string | null;
  engine_number: string | null;
}

/** An insurance record already stored in the app. */
export interface ReconPolicy {
  id: string;
  invoice_id: string | null;
  policy_number: string | null;
  insurance_date: string | null;
  agency_name: string | null;
  status: string | null;
  customer_name: string | null;
}

export type InsuranceDiffKind = "missing" | "policy" | "date" | "agency" | "outside" | "nomatch" | "extra";

export const INSURANCE_KIND_LABELS: Record<InsuranceDiffKind, string> = {
  missing: "In file, no policy in app",
  policy: "Policy number differs",
  date: "Policy date differs",
  agency: "Agency differs",
  outside: "Insured outside (by party)",
  nomatch: "No matching sale — review only",
  extra: "In app, not in file — review only",
};

export interface InsuranceCreate {
  invoiceId: string;
  policy_number: string | null;
  insurance_date: string;
  agency_name: string;
  status: "active" | "applied";
}

export interface InsuranceDiffRow {
  key: string;
  kind: InsuranceDiffKind;
  agency: string;
  policyNumber: string;
  frame: string;
  customer: string;
  fileValue: string;
  appValue: string;
  invoiceId: string | null;
  insuranceId: string | null;
  patch: Record<string, unknown> | null;
  create?: InsuranceCreate | null;
  applyable: boolean;
  note?: string;
}

export interface InsuranceReconResult {
  rows: InsuranceDiffRow[];
  fileCount: number;
  appCount: number;
  matched: number;
  unchanged: number;
}

const norm = (v: unknown) => String(v ?? "").trim().toUpperCase().replace(/\s+/g, "");
const normName = (v: unknown) =>
  String(v ?? "").trim().toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
/** Last 10 digits — country codes and separators never decide a match. */
const normPhone = (v: unknown) => String(v ?? "").replace(/\D+/g, "").slice(-10);
/** Insurer exports often prefix long numbers with an apostrophe to keep them text. */
const cleanPolicy = (v: unknown) => String(v ?? "").trim().replace(/^'+/, "").replace(/'+$/, "").trim();
const cleanText = (v: unknown) => String(v ?? "").trim().replace(/^'+/, "").replace(/'+$/, "").trim();

export const INSURANCE_ALIASES = {
  chassis: ["chassisno", "chassis no", "chassis number", "chassis_no", "frame no", "frame number", "frame #", "chassis", "frame", "frame#", "frame no.", "frameno", "frame_number", "chassis #", "chassis no."],
  engine: ["engineno", "engine no", "engine number", "engine_no", "engine"],
  policy: ["policy_number", "policyno", "policy no", "policy number", "policy", "policyno."],
  date: [
    "policystartdate", "policy start date", "inceptiondate", "inception date",
    "transaction_date_derived", "creationdate", "creation date", "propdate",
    "policy date", "insurance date", "date_of_txn", "date",
  ],
  customer: [
    "customername", "customer name", "cjustomer name", "policyholder", "policy holder",
    "first_name", "insured name", "customer",
  ],
  mobile: ["mobile_number", "mobile number", "mobile no", "mobile no.", "mobile", "phone", "contact number"],
  portal: ["portal name", "insurer", "insurance company", "company"],
} as const;

function findKey(row: Record<string, unknown>, aliases: readonly string[]): string | null {
  const keys = Object.keys(row);
  for (const a of aliases) {
    const k = keys.find((h) => h.trim().toLowerCase() === a);
    if (k != null) return k;
  }
  return null;
}

export interface SheetRows {
  name: string;
  rows: Record<string, unknown>[];
}

/**
 * Read every insurer sheet in a monthly report. Each sheet has its own column
 * names, so fields are found by meaning; the sheet name becomes the agency,
 * unless the sheet carries its own insurer column (a "by party" list).
 */
export function parseInsuranceSheets(sheets: SheetRows[]): { rows: InsuranceFileRow[]; used: string[]; skipped: string[] } {
  const out: InsuranceFileRow[] = [];
  const used: string[] = [];
  const skipped: string[] = [];

  for (const sheet of sheets) {
    const sample = sheet.rows[0];
    if (!sample) { skipped.push(sheet.name); continue; }

    const kChassis = findKey(sample, INSURANCE_ALIASES.chassis);
    const kPolicy = findKey(sample, INSURANCE_ALIASES.policy);
    const kPortal = findKey(sample, INSURANCE_ALIASES.portal);
    const kCustomer = findKey(sample, INSURANCE_ALIASES.customer);
    const kDate = findKey(sample, INSURANCE_ALIASES.date);
    const kMobile = findKey(sample, INSURANCE_ALIASES.mobile);
    const kEngine = findKey(sample, INSURANCE_ALIASES.engine);

    const usable = (kPolicy || kPortal) && (kCustomer || kChassis);
    if (!usable) { skipped.push(sheet.name); continue; }

    let added = 0;
    for (const r of sheet.rows) {
      const chassis = kChassis ? cleanText(r[kChassis]) : "";
      const policy = kPolicy ? cleanPolicy(r[kPolicy]) : "";
      const customer = kCustomer ? cleanText(r[kCustomer]) : "";
      const portal = kPortal ? cleanText(r[kPortal]) : "";
      if (!chassis && !policy && !customer) continue;
      out.push({
        agency: portal || sheet.name,
        policy_number: policy,
        insurance_date: kDate ? parseRetailDate(r[kDate]) : "",
        chassis_no: chassis,
        engine_no: kEngine ? cleanText(r[kEngine]) : "",
        customer_name: customer,
        mobile: kMobile ? normPhone(r[kMobile]) : "",
        // No policy number column at all = a list of policies taken elsewhere.
        outside: !kPolicy,
      });
      added += 1;
    }
    if (added) used.push(sheet.name); else skipped.push(sheet.name);
  }

  return { rows: out, used, skipped };
}

export interface InsuranceReconOptions {
  /** Period the file covers; only used to decide which app-only policies are listed. */
  span?: { from: string; to: string } | null;
}

/**
 * Compare an insurer's monthly report with the app's insurance records.
 * Pure — the caller applies only the ticked rows.
 */
export function reconcileInsurance(
  file: InsuranceFileRow[],
  sales: ReconSale[],
  policies: ReconPolicy[],
  opts: InsuranceReconOptions = {},
): InsuranceReconResult {
  const liveSales = sales.filter((s) => isRetailedInvoice(s.status));
  const livePolicies = policies.filter((p) => isLiveRecord(p.status));

  const saleByFrame = new Map<string, ReconSale>();
  const saleByNamePhone = new Map<string, ReconSale>();
  const saleByName = new Map<string, ReconSale | null>();
  for (const s of liveSales) {
    if (s.frame_number) saleByFrame.set(norm(s.frame_number), s);
    const n = normName(s.customer_name);
    const p = normPhone(s.phone);
    if (n && p) saleByNamePhone.set(`${n}|${p}`, s);
    if (n) saleByName.set(n, saleByName.has(n) ? null : s); // null = ambiguous
  }

  const policyByNumber = new Map<string, ReconPolicy>();
  const policyByInvoice = new Map<string, ReconPolicy>();
  for (const p of livePolicies) {
    if (p.policy_number) policyByNumber.set(norm(p.policy_number), p);
    if (p.invoice_id && !policyByInvoice.has(p.invoice_id)) policyByInvoice.set(p.invoice_id, p);
  }

  const rows: InsuranceDiffRow[] = [];
  const usedPolicyIds = new Set<string>();
  const seen = new Set<string>();
  let matched = 0;
  let unchanged = 0;

  for (const r of file) {
    const key = norm(r.policy_number) || `${norm(r.chassis_no)}|${normName(r.customer_name)}`;
    if (!key || seen.has(key)) continue;
    seen.add(key);

    const byFrame = r.chassis_no ? saleByFrame.get(norm(r.chassis_no)) : undefined;
    const byNamePhone = r.mobile ? saleByNamePhone.get(`${normName(r.customer_name)}|${r.mobile}`) : undefined;
    const nameOnly = saleByName.get(normName(r.customer_name));
    const sale = byFrame ?? byNamePhone ?? (r.outside ? nameOnly ?? undefined : undefined);

    const existing =
      (r.policy_number ? policyByNumber.get(norm(r.policy_number)) : undefined) ??
      (sale ? policyByInvoice.get(sale.id) : undefined);

    const base = {
      agency: r.agency,
      policyNumber: r.policy_number || "—",
      frame: r.chassis_no || sale?.frame_number || "—",
      customer: r.customer_name || sale?.customer_name || "—",
      invoiceId: sale?.id ?? null,
    };

    if (existing) {
      usedPolicyIds.add(existing.id);
      matched += 1;
      let changed = false;

      if (r.policy_number && norm(existing.policy_number) !== norm(r.policy_number)) {
        changed = true;
        rows.push({
          ...base, key: `${key}:policy`, kind: "policy",
          fileValue: r.policy_number, appValue: existing.policy_number ?? "—",
          insuranceId: existing.id, patch: { policy_number: r.policy_number, status: "active" },
          applyable: true,
        });
      }
      if (r.insurance_date && existing.insurance_date !== r.insurance_date) {
        changed = true;
        rows.push({
          ...base, key: `${key}:date`, kind: "date",
          fileValue: r.insurance_date, appValue: existing.insurance_date ?? "—",
          insuranceId: existing.id, patch: { insurance_date: r.insurance_date },
          applyable: true,
        });
      }
      if (r.agency && normName(existing.agency_name) !== normName(r.agency)) {
        changed = true;
        rows.push({
          ...base, key: `${key}:agency`, kind: "agency",
          fileValue: r.agency, appValue: existing.agency_name ?? "—",
          insuranceId: existing.id, patch: { agency_name: r.agency },
          applyable: true,
        });
      }
      if (!changed) unchanged += 1;
      continue;
    }

    if (!sale) {
      const ambiguous = r.outside && nameOnly === null;
      rows.push({
        ...base, key, kind: "nomatch",
        fileValue: r.insurance_date || r.agency, appValue: "No live sale",
        insuranceId: null, patch: null, applyable: false,
        note: ambiguous
          ? "Several sales share this customer name — link it by hand"
          : r.chassis_no
            ? "This frame has no live invoice in the app"
            : "No sale matches this customer name and mobile",
      });
      continue;
    }

    matched += 1;
    const date = r.insurance_date || sale.invoice_date || "";
    rows.push({
      ...base,
      key,
      kind: r.outside ? "outside" : "missing",
      fileValue: r.outside ? r.agency : `${r.agency} · ${r.insurance_date || "no date"}`,
      appValue: "No policy",
      insuranceId: null,
      patch: null,
      create: date
        ? {
            invoiceId: sale.id,
            policy_number: r.outside ? null : r.policy_number || null,
            insurance_date: date,
            agency_name: r.agency,
            status: !r.outside && r.policy_number ? "active" : "applied",
          }
        : null,
      applyable: !!date,
      note: date
        ? r.outside
          ? "Applying records the policy taken outside, with no policy number"
          : "Applying adds the policy to this sale"
        : "No policy date in the file",
    });
  }

  for (const p of livePolicies) {
    if (usedPolicyIds.has(p.id)) continue;
    if (opts.span && p.insurance_date && (p.insurance_date < opts.span.from || p.insurance_date > opts.span.to)) continue;
    rows.push({
      key: `extra:${p.id}`, kind: "extra", agency: p.agency_name ?? "—",
      policyNumber: p.policy_number ?? "—", frame: "—", customer: p.customer_name ?? "—",
      fileValue: "Not in file", appValue: p.insurance_date ?? "—",
      invoiceId: p.invoice_id, insuranceId: p.id, patch: null, applyable: false,
      note: "Check with the insurer — nothing is cancelled from here",
    });
  }

  const inSpan = opts.span
    ? livePolicies.filter((p) => !p.insurance_date || (p.insurance_date >= opts.span!.from && p.insurance_date <= opts.span!.to))
    : livePolicies;

  return { rows, fileCount: seen.size, appCount: inSpan.length, matched, unchanged };
}
