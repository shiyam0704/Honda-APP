import { isRetailedInvoice } from "@/lib/record-status";

/** One retail row as read from an HMSI monthly retail / sales report. */
export interface RetailFileRow {
  invoice_number: string;
  invoice_date: string;
  frame_number: string;
  customer_name: string;
  status: string;
}

export interface ReconInvoice {
  id: string;
  number: string | null;
  invoice_date: string | null;
  status: string | null;
  customer_name: string | null;
  vehicle_unit_id: string | null;
  frame_number: string | null;
  /** Insurance raised after this invoice. Does not change that it is a retail. */
  hasInsurance?: boolean;
  /** Registration done after this invoice. Does not change that it is a retail. */
  hasRegistration?: boolean;
}

export type RetailDiffKind = "missing" | "date" | "number" | "extra" | "cancelled";

export interface RetailDiffRow {
  key: string;
  kind: RetailDiffKind;
  invoiceNumber: string;
  frame: string;
  customer: string;
  fileValue: string;
  appValue: string;
  invoiceId: string | null;
  unitId: string | null;
  patch: Record<string, unknown> | null;
  /** Present on "missing" rows: what to create. */
  create?: { number: string; invoice_date: string; customer_name: string; unitId: string } | null;
  /** Present on "extra" rows: applying cancels this invoice. */
  cancel?: boolean;
  /** Later stages already recorded against this sale. */
  stages?: string[];
  applyable: boolean;
  note?: string;
}

export interface RetailReconResult {
  rows: RetailDiffRow[];
  fileCount: number;
  appCount: number;
  matched: number;
  unchanged: number;
}

export const RETAIL_KIND_LABELS: Record<RetailDiffKind, string> = {
  missing: "In file, not invoiced in app",
  date: "Invoice date mismatch",
  number: "Invoice number mismatch",
  extra: "Live in app, not in file",
  cancelled: "Cancelled in file — review only",
};

const norm = (v: unknown) => String(v ?? "").trim().toUpperCase().replace(/\s+/g, "");

export const ALIASES: Record<keyof RetailFileRow, string[]> = {
  invoice_number: ["invoice #", "invoice no", "invoice number", "invoice#"],
  invoice_date: ["invoice date", "invoicedate"],
  frame_number: [
    "frame #", "frame no", "frame number", "chassis no", "chassis number",
    // HMSI reports sometimes ship a bare "Frame " heading (trailing space) or a
    // chassis spelling; without these the frame reads blank and nothing matches.
    "frame", "frame#", "frame no.", "frameno", "frame_number",
    "chassis", "chassis #", "chassis no.", "chassisno", "chassis_no",
  ],

  customer_name: ["customer first name", "customer name", "customer"],
  status: ["status", "invoice status"],
};

function pick(row: Record<string, unknown>, aliases: string[]): string {
  const keys = Object.keys(row);
  for (const a of aliases) {
    const k = keys.find((h) => h.trim().toLowerCase() === a);
    if (k != null) return String(row[k] ?? "").trim();
  }
  return "";
}

function pickRaw(row: Record<string, unknown>, aliases: string[]): unknown {
  const keys = Object.keys(row);
  for (const a of aliases) {
    const k = keys.find((h) => h.trim().toLowerCase() === a);
    if (k != null) return row[k];
  }
  return "";
}

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * Excel serial → yyyy-mm-dd by plain arithmetic: no Date, so the device's
 * time zone can never move a sale to the previous or next day.
 */
export function fromSerial(serial: number): string {
  const s = Math.floor(serial);
  if (s <= 0) return "";
  // 25569 = days between 1899-12-30 (Excel epoch, leap-bug included) and 1970-01-01.
  const z = s - 25569 + 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const m = mp < 10 ? mp + 3 : mp - 9;
  const y = yoe + era * 400 + (m <= 2 ? 1 : 0);
  return `${y}-${pad(m)}-${pad(d)}`;
}

/**
 * Real date value, Excel serial, ISO text or dd-mm-yyyy text → yyyy-mm-dd.
 * Uploaded files are always day-first; the order is never guessed.
 */
export function parseRetailDate(v: unknown): string {
  if (v instanceof Date && !Number.isNaN(v.getTime())) {
    // Spreadsheet date cells carry the sheet's wall-clock value in local time.
    return `${v.getFullYear()}-${pad(v.getMonth() + 1)}-${pad(v.getDate())}`;
  }
  if (typeof v === "number" && Number.isFinite(v) && v > 0) return fromSerial(v);
  const s = String(v ?? "").trim();
  if (!s) return "";
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/);
  if (!m) return "";
  const [, p1, p2, yy] = m;
  let dd = p1;
  let mm = p2;
  // A value above 12 can only be a day — trust it over the assumed order.
  if (Number(mm) > 12 && Number(dd) <= 12) { const t = dd; dd = mm; mm = t; }
  const yyyy = yy.length === 2 ? `20${yy}` : yy;
  return `${yyyy}-${mm.padStart(2, "0")}-${dd.padStart(2, "0")}`;
}

/** Turn raw sheet rows into normalised retail rows (frame is required). */
export function parseRetailRows(raw: Record<string, unknown>[]): RetailFileRow[] {
  const out: RetailFileRow[] = [];
  for (const r of raw) {
    const frame = pick(r, ALIASES.frame_number);
    const number = pick(r, ALIASES.invoice_number);
    if (!frame && !number) continue;
    const last = pick(r, ["customer last name"]);
    const first = pick(r, ALIASES.customer_name);
    out.push({
      frame_number: frame,
      invoice_number: number,
      invoice_date: parseRetailDate(pickRaw(r, ALIASES.invoice_date)),
      customer_name: [first, last].filter(Boolean).join(" "),
      status: pick(r, ALIASES.status),
    });
  }
  return out;
}


const isCancelledText = (s: string) => /cancel|void/i.test(s);

export interface RetailReconOptions {
  /** Resolve a frame number to a vehicle unit id, so a missing invoice can be created. */
  resolveUnit?: (frame: string) => string | null;
  /** Reason this frame must not get a new invoice (already sold / already invoiced). */
  blockCreateReason?: (frame: string) => string | null;
  /**
   * Period the file covers, as yyyy-mm-dd. Only used to decide which app-only
   * sales are worth listing — matching itself never looks at dates.
   */
  span?: { from: string; to: string } | null;
}

/**
 * Compare a monthly retail report against the app's invoices for the same
 * dealer and period. Pure — the caller applies only the ticked rows.
 * Invoice date is always treated as the sale date.
 */
export function reconcileRetail(
  file: RetailFileRow[],
  invoices: ReconInvoice[],
  opts: RetailReconOptions = {},
): RetailReconResult {
  const live = invoices.filter((i) => isRetailedInvoice(i.status));
  const byNumber = new Map<string, ReconInvoice>();
  const byFrame = new Map<string, ReconInvoice>();
  for (const i of live) {
    if (i.number) byNumber.set(norm(i.number), i);
    if (i.frame_number) byFrame.set(norm(i.frame_number), i);
  }

  const rows: RetailDiffRow[] = [];
  const usedIds = new Set<string>();
  let matched = 0;
  let unchanged = 0;
  const seen = new Set<string>();

  for (const r of file) {
    const key = norm(r.frame_number) || norm(r.invoice_number);
    if (!key || seen.has(key)) continue;
    seen.add(key);

    const cancelled = isCancelledText(r.status);
    // Frame is the strongest key; invoice number is the fallback. Dates never match.
    const inv = byFrame.get(norm(r.frame_number)) ?? byNumber.get(norm(r.invoice_number));

    if (cancelled) {
      rows.push({
        key, kind: "cancelled", invoiceNumber: r.invoice_number, frame: r.frame_number,
        customer: r.customer_name, fileValue: r.status || "Cancelled",
        appValue: inv ? (inv.status ?? "—") : "Not in app",
        invoiceId: inv?.id ?? null, unitId: inv?.vehicle_unit_id ?? null,
        patch: null, applyable: false,
        note: inv ? "Cancel it from the invoice page if it is still live" : undefined,
      });
      if (inv) usedIds.add(inv.id);
      continue;
    }

    if (!inv) {
      const unitId = opts.resolveUnit?.(r.frame_number) ?? null;
      const blocked = opts.blockCreateReason?.(r.frame_number) ?? null;
      const canCreate = !!unitId && !!r.invoice_date && !blocked;
      rows.push({
        key, kind: "missing", invoiceNumber: r.invoice_number, frame: r.frame_number,
        customer: r.customer_name, fileValue: r.invoice_date || "—", appValue: "No live invoice",
        invoiceId: null, unitId, patch: null,
        create: canCreate
          ? { number: r.invoice_number, invoice_date: r.invoice_date, customer_name: r.customer_name, unitId: unitId! }
          : null,
        applyable: canCreate,
        note: canCreate
          ? "Applying creates the invoice and marks the bike sold"
          : (blocked ?? (!unitId ? "Frame is not in app stock — fix stock first" : "No invoice date in the file")),
      });
      continue;
    }

    usedIds.add(inv.id);
    matched += 1;
    let changed = false;

    if (r.invoice_date && inv.invoice_date !== r.invoice_date) {
      changed = true;
      rows.push({
        key: `${key}:date`, kind: "date", invoiceNumber: inv.number ?? r.invoice_number,
        frame: r.frame_number, customer: r.customer_name,
        fileValue: r.invoice_date, appValue: inv.invoice_date ?? "—",
        invoiceId: inv.id, unitId: inv.vehicle_unit_id,
        patch: { invoice_date: r.invoice_date }, applyable: true,
        note: "Also updates the unit's sold date",
      });
    }

    if (r.invoice_number && norm(inv.number) !== norm(r.invoice_number)) {
      changed = true;
      rows.push({
        key: `${key}:number`, kind: "number", invoiceNumber: r.invoice_number,
        frame: r.frame_number, customer: r.customer_name,
        fileValue: r.invoice_number, appValue: inv.number ?? "—",
        invoiceId: inv.id, unitId: inv.vehicle_unit_id,
        patch: { number: r.invoice_number }, applyable: true,
      });
    }

    if (!changed) unchanged += 1;
  }

  for (const i of live) {
    if (usedIds.has(i.id)) continue;
    // Sales outside the period the file covers are simply not part of this check.
    if (opts.span && i.invoice_date && (i.invoice_date < opts.span.from || i.invoice_date > opts.span.to)) continue;
    const stages = [i.hasInsurance ? "Insurance" : null, i.hasRegistration ? "Registration" : null].filter(Boolean) as string[];
    rows.push({
      key: `extra:${i.id}`, kind: "extra", invoiceNumber: i.number ?? "—",
      frame: i.frame_number ?? "—", customer: i.customer_name ?? "—",
      fileValue: "Not in file", appValue: i.invoice_date ?? "—",
      invoiceId: i.id, unitId: i.vehicle_unit_id, patch: null,
      cancel: true, applyable: true, stages,
      note: stages.length
        ? `Already ${stages.join(" + ").toLowerCase()} — cancelling also cancels ${stages.length > 1 ? "them" : "it"} and releases the bike`
        : "Applying cancels this invoice and releases the bike",
    });
  }

  const inSpan = opts.span
    ? live.filter((i) => !i.invoice_date || (i.invoice_date >= opts.span!.from && i.invoice_date <= opts.span!.to))
    : live;
  return { rows, fileCount: seen.size, appCount: inSpan.length, matched, unchanged };
}
