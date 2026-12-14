import { isLiveRecord, isRetailedInvoice } from "@/lib/record-status";
import { parseRetailDate } from "@/lib/retail-recon";

export interface RegistrationFileRow {
  frame: string;
  invoice_number: string;
  customer_name: string;
  registration_date: string;
  reg_no: string;
  rto_office: string;
  /** File says the bike is registered (UPDATE = REG and a number is present). */
  registered: boolean;
}

export interface RegSale {
  id: string;
  number: string | null;
  status: string | null;
  invoice_date: string | null;
  customer_name: string | null;
  frame_number: string | null;
}

export interface RegRecord {
  id: string;
  invoice_id: string | null;
  vehicle_unit_id: string | null;
  permanent_reg_no: string | null;
  registration_date: string | null;
  rto_office: string | null;
  status: string | null;
  customer_name: string | null;
  chassis_no: string | null;
}

export type RegDiffKind = "missing" | "pending" | "nowreg" | "regno" | "date" | "rto" | "nomatch" | "extra";

export const REG_KIND_LABELS: Record<RegDiffKind, string> = {
  missing: "Registered, not in app",
  pending: "Pending, not in app",
  nowreg: "Now registered",
  regno: "Reg number differs",
  date: "Reg date differs",
  rto: "RTO office differs",
  nomatch: "No matching sale — review only",
  extra: "In app, not in file — review only",
};

export interface RegCreate {
  invoiceId: string;
  registration_date: string;
  permanent_reg_no: string | null;
  rto_office: string | null;
  status: "registered" | "applied";
}

export interface RegDiffRow {
  key: string;
  kind: RegDiffKind;
  frame: string;
  invoiceNumber: string;
  customer: string;
  fileValue: string;
  appValue: string;
  invoiceId: string | null;
  registrationId: string | null;
  patch: Record<string, unknown> | null;
  create?: RegCreate | null;
  applyable: boolean;
  note?: string;
}

export interface RegReconResult {
  rows: RegDiffRow[];
  fileCount: number;
  appCount: number;
  matched: number;
  unchanged: number;
}

const norm = (v: unknown) => String(v ?? "").trim().toUpperCase().replace(/[\s-]+/g, "");
const clean = (v: unknown) => String(v ?? "").trim();
const normText = (v: unknown) => String(v ?? "").trim().toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export const REG_ALIASES = {
  frame: ["frame", "frame no", "frame number", "frame #", "chassis", "chassis no", "chassis number"],
  invoice: ["in num", "invoice no", "invoice number", "invoice num"],
  first: ["customer first name", "customer name", "customer"],
  initial: ["initial"],
  regDate: ["reg date", "registration date"],
  regNo: ["vehicle no", "vehicle number", "reg no", "registration no", "registration number"],
  rto: ["location", "rto", "rto office"],
  update: ["update", "status"],
} as const;

function findKey(row: Record<string, unknown>, aliases: readonly string[]): string | null {
  const keys = Object.keys(row);
  for (const a of aliases) {
    const k = keys.find((h) => h.trim().toLowerCase() === a);
    if (k != null) return k;
  }
  return null;
}

/** Tidy a plate like "tn49dv8179" / "TN 49 DV 8179" into "TN 49 DV 8179". */
export function formatRegNo(v: unknown): string {
  const s = clean(v).toUpperCase().replace(/[\s-]+/g, "");
  const m = s.match(/^([A-Z]{2})(\d{1,2})([A-Z]{0,3})(\d{1,4})$/);
  if (!m) return clean(v).toUpperCase();
  return [m[1], m[2], m[3], m[4]].filter(Boolean).join(" ");
}

export function parseRegistrationRows(rows: Record<string, unknown>[]): RegistrationFileRow[] {
  const sample = rows[0];
  if (!sample) return [];
  const k = {
    frame: findKey(sample, REG_ALIASES.frame),
    invoice: findKey(sample, REG_ALIASES.invoice),
    first: findKey(sample, REG_ALIASES.first),
    initial: findKey(sample, REG_ALIASES.initial),
    regDate: findKey(sample, REG_ALIASES.regDate),
    regNo: findKey(sample, REG_ALIASES.regNo),
    rto: findKey(sample, REG_ALIASES.rto),
    update: findKey(sample, REG_ALIASES.update),
  };
  const out: RegistrationFileRow[] = [];
  for (const r of rows) {
    const frame = k.frame ? clean(r[k.frame]) : "";
    const invoice = k.invoice ? clean(r[k.invoice]) : "";
    if (!frame && !invoice) continue;
    const regNoRaw = k.regNo ? clean(r[k.regNo]) : "";
    const upd = k.update ? clean(r[k.update]).toUpperCase() : "";
    const hasNo = /\d/.test(regNoRaw) && !/UNREG/i.test(regNoRaw);
    const registered = hasNo && !upd.startsWith("UNREG");
    const name = [k.first ? clean(r[k.first]) : "", k.initial ? clean(r[k.initial]) : ""].filter(Boolean).join(" ");
    out.push({
      frame,
      invoice_number: invoice,
      customer_name: name,
      registration_date: k.regDate ? parseRetailDate(r[k.regDate]) : "",
      reg_no: registered ? formatRegNo(regNoRaw) : "",
      rto_office: k.rto ? clean(r[k.rto]) : "",
      registered,
    });
  }
  return out;
}

export function reconcileRegistrations(
  file: RegistrationFileRow[],
  sales: RegSale[],
  regs: RegRecord[],
  opts: { span?: { from: string; to: string } | null } = {},
): RegReconResult {
  const live = sales.filter((s) => isRetailedInvoice(s.status));
  const byFrame = new Map<string, RegSale>();
  const byNumber = new Map<string, RegSale>();
  for (const s of live) {
    if (s.frame_number) byFrame.set(norm(s.frame_number), s);
    if (s.number) byNumber.set(norm(s.number), s);
  }
  const liveRegs = regs.filter((r) => isLiveRecord(r.status));
  const regByInvoice = new Map<string, RegRecord>();
  for (const r of liveRegs) if (r.invoice_id && !regByInvoice.has(r.invoice_id)) regByInvoice.set(r.invoice_id, r);

  const rows: RegDiffRow[] = [];
  const used = new Set<string>();
  const seen = new Set<string>();
  let matched = 0;
  let unchanged = 0;

  for (const f of file) {
    const key = norm(f.frame) || `inv:${norm(f.invoice_number)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const sale = (f.frame && byFrame.get(norm(f.frame))) || (f.invoice_number && byNumber.get(norm(f.invoice_number))) || undefined;
    const base = {
      frame: f.frame || sale?.frame_number || "—",
      invoiceNumber: f.invoice_number || sale?.number || "—",
      customer: sale?.customer_name || f.customer_name || "—",
      invoiceId: sale?.id ?? null,
    };
    if (!sale) {
      rows.push({
        ...base, key, kind: "nomatch", fileValue: f.reg_no || "Unregistered", appValue: "No live invoice",
        registrationId: null, patch: null, applyable: false,
        note: "This frame has no live invoice for this dealer",
      });
      continue;
    }
    matched += 1;
    const existing = regByInvoice.get(sale.id);
    if (!existing) {
      const date = f.registration_date || sale.invoice_date || "";
      rows.push({
        ...base, key, kind: f.registered ? "missing" : "pending",
        fileValue: f.registered ? `${f.reg_no} · ${f.registration_date || "no date"}` : "Unregistered",
        appValue: "No registration", registrationId: null, patch: null,
        create: date ? {
          invoiceId: sale.id, registration_date: date,
          permanent_reg_no: f.registered ? f.reg_no : null,
          rto_office: f.rto_office || null,
          status: f.registered ? "registered" : "applied",
        } : null,
        applyable: !!date,
        note: date ? undefined : "No date in file or invoice",
      });
      continue;
    }
    used.add(existing.id);
    if (!f.registered) { unchanged += 1; continue; }
    let changed = false;
    const push = (kind: RegDiffKind, fileValue: string, appValue: string, patch: Record<string, unknown>) => {
      changed = true;
      rows.push({ ...base, key: `${key}:${kind}`, kind, fileValue, appValue, registrationId: existing.id, patch, applyable: true });
    };
    if (existing.status !== "registered" && existing.status !== "plate_issued") {
      const patch: Record<string, unknown> = { status: "registered", permanent_reg_no: f.reg_no };
      if (f.registration_date) patch.registration_date = f.registration_date;
      if (f.rto_office && !existing.rto_office) patch.rto_office = f.rto_office;
      push("nowreg", `${f.reg_no} · ${f.registration_date || "—"}`, existing.status ?? "—", patch);
    } else {
      if (norm(existing.permanent_reg_no) !== norm(f.reg_no)) push("regno", f.reg_no, existing.permanent_reg_no ?? "—", { permanent_reg_no: f.reg_no });
      if (f.registration_date && existing.registration_date !== f.registration_date)
        push("date", f.registration_date, existing.registration_date ?? "—", { registration_date: f.registration_date });
      if (f.rto_office && normText(existing.rto_office) !== normText(f.rto_office))
        push("rto", f.rto_office, existing.rto_office ?? "—", { rto_office: f.rto_office });
    }
    if (!changed) unchanged += 1;
  }

  const inSpan = (d: string | null) => !opts.span || !d || (d >= opts.span.from && d <= opts.span.to);
  for (const r of liveRegs) {
    if (used.has(r.id) || !inSpan(r.registration_date)) continue;
    rows.push({
      key: `extra:${r.id}`, kind: "extra", frame: r.chassis_no ?? "—", invoiceNumber: "—",
      customer: r.customer_name ?? "—", fileValue: "Not in file", appValue: r.permanent_reg_no || r.status || "—",
      invoiceId: r.invoice_id, registrationId: r.id, patch: null, applyable: false,
      note: "Check with the RTO report — nothing is cancelled from here",
    });
  }

  return { rows, fileCount: seen.size, appCount: liveRegs.filter((r) => inSpan(r.registration_date)).length, matched, unchanged };
}
