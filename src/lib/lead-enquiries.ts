import * as XLSX from "xlsx";

/** One enquiry row imported from the external lead app's daily Excel. */
export interface ParsedEnquiry {
  enquiry_no: string;
  first_name: string | null;
  last_name: string | null;
  customer_name: string | null;
  mobile: string | null;
  mobile_norm: string | null;
  customer_email: string | null;
  sales_cycle: string | null;
  enquiry_date: string | null;
  quotation_date: string | null;
  booking_date: string | null;
  invoiced_date: string | null;
  division_name: string | null;
  main_dealer_code: string | null;
  main_dealer_name: string | null;
  dse_name: string | null;
  dse_code: string | null;
  sales_team: string | null;
  enquiry_source: string | null;
  classification: string | null;
  customer_type: string | null;
  gender: string | null;
  date_of_birth: string | null;
  buying_time_frame: string | null;
  purchase_type: string | null;
  financier: string | null;
  model_name: string | null;
  model_variant: string | null;
  model_code: string | null;
  model_category: string | null;
  colour_name: string | null;
  reason_for_closure: string | null;
  test_ride_date: string | null;
  demo: string | null;
  status: string | null;
  follow_up_count: number | null;
  last_follow_up_date: string | null;
  next_follow_up_date: string | null;
  enquiry_status: string | null;
  enquiry_type: string | null;
  address_line1: string | null;
  address_line2: string | null;
  raw: Record<string, unknown>;
}

/** Fields that can be supplied by the Follow Up Summary XLSX. */
export interface ParsedFollowUp {
  enquiry_no: string;
  dse_name: string | null;
  dse_code: string | null;
  follow_up_count: number | null;
  last_follow_up_date: string | null;
  next_follow_up_date: string | null;
  enquiry_status: string | null;
  enquiry_type: string | null;
  customer_name: string | null;
  mobile: string | null;
  mobile_norm: string | null;
  model_name: string | null;
  model_variant: string | null;
  model_code: string | null;
  model_category: string | null;
  colour_name: string | null;
  purchase_type: string | null;
  classification: string | null;
  enquiry_date: string | null;
  raw: Record<string, unknown>;
}

export const CYCLE_OPTIONS = [
  { value: "enquiry", label: "Enquiry" },
  { value: "quotation", label: "Quotation" },
  { value: "booking", label: "Booking" },
  { value: "invoiced", label: "Invoiced" },
  { value: "lost", label: "Enquiry Lost" },
];

export const CYCLE_RANK: Record<string, number> = {
  enquiry: 0,
  quotation: 1,
  booking: 2,
  invoiced: 3,
  lost: -1,
};

export function cycleLabel(v: string | null | undefined): string {
  return CYCLE_OPTIONS.find((c) => c.value === v)?.label ?? "Enquiry";
}

/** Last 10 digits of a phone number, used to match with in-app captured leads. */
export function normMobile(v: unknown): string | null {
  const digits = String(v ?? "").replace(/\D/g, "");
  if (digits.length < 6) return null;
  return digits.slice(-10);
}

export function normName(v: unknown): string {
  return String(v ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

/** First non-empty value among several possible column names. */
function pick(row: Record<string, unknown>, names: string[]): unknown {
  for (const n of names) {
    const v = row[n];
    if (v !== null && v !== undefined && String(v).trim() !== "") return v;
  }
  return null;
}

const COL = {
  enquiry_no: ["Enquiry #", "Enquiry Number", "Enquiry Name"],
  created: ["Created Date", "Enquiry Created Date"],
  cycle: ["Sales Cycle", "Enquiry Sales Stage"],
  first: ["First Name", "Customer First Name"],
  last: ["Last Name", "Customer Last Name"],
  mobile: ["Mobile Phone #", "Mobile No.", "Account Phone#"],
  dse: ["Assigned To (DSE) Name", "Dealer Sales Executive Name"],
  model: ["Model Name"],
  variant: ["Model Variant"],
  colour: ["Color", "Colour"],
  closure: ["Reason for Closure", "Closure Remarks"],
  lastFollow: ["Last follow up date", "Current follow up date"],
  nextFollow: ["Next follow up date"],
  followId: ["Follow Up Id"],
} as const;

function str(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s && s.toLowerCase() !== "nan" ? s : null;
}

function toInt(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(/,/g, ""));
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : null;
}

/** Portal exports are day-first (dd-mm-yyyy / dd/mm/yyyy, optional time). */
const DAY_FIRST = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/;

function toIso(v: unknown): string | null {
  if (v === null || v === undefined || v === "") return null;
  if (v instanceof Date) return isNaN(v.getTime()) ? null : v.toISOString();
  if (typeof v === "number") {
    const d = XLSX.SSF?.parse_date_code?.(v);
    if (d) return new Date(Date.UTC(d.y, d.m - 1, d.d, d.H ?? 0, d.M ?? 0, Math.floor(d.S ?? 0))).toISOString();
    return null;
  }
  const s = String(v).trim();
  if (!s) return null;
  const m = DAY_FIRST.exec(s);
  if (m) {
    const [, dd, mm, yyyy, hh, mi, ss] = m;
    const day = Number(dd);
    const mon = Number(mm);
    if (mon >= 1 && mon <= 12 && day >= 1 && day <= 31) {
      return new Date(
        Date.UTC(Number(yyyy), mon - 1, day, Number(hh ?? 0), Number(mi ?? 0), Number(ss ?? 0)),
      ).toISOString();
    }
  }
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d.toISOString();
}


function toDate(v: unknown): string | null {
  const iso = toIso(v);
  return iso ? iso.slice(0, 10) : null;
}

function mapCycle(v: unknown, row: Record<string, unknown>): string {
  const s = (str(v) ?? "").toLowerCase();
  if (s.includes("lost")) return "lost";
  if (s.includes("invoice")) return "invoiced";
  if (s.includes("booking")) return "booking";
  if (s.includes("quotation")) return "quotation";
  if (toIso(row["Stage 4 (Invoiced)"])) return "invoiced";
  if (toIso(row["Stage 3 (Booking)"])) return "booking";
  if (toIso(row["Stage 2 (Quotation)"])) return "quotation";
  return "enquiry";
}

export const REQUIRED_HEADERS = ["Enquiry #", "Sales Cycle", "Created Date"];
export const FOLLOW_UP_REQUIRED_HEADERS = ["Enquiry Name", "Dealer Sales Executive Name"];

/** The enquiry lane accepts either the classic export or the Enquiry Detailed Report. */
function missingEnquiryHeaders(headers: string[]): string[] {
  const has = (names: readonly string[]) => names.some((n) => headers.includes(n));
  const missing: string[] = [];
  if (!has(COL.enquiry_no)) missing.push("Enquiry # / Enquiry Number");
  if (!has(COL.created)) missing.push("Created Date / Enquiry Created Date");
  return missing;
}

export function mapRow(row: Record<string, unknown>): ParsedEnquiry | null {
  const enquiry_no = str(pick(row, [...COL.enquiry_no]));
  if (!enquiry_no) return null;
  const first = str(pick(row, [...COL.first]));
  const last = str(pick(row, [...COL.last]));
  const mobile = str(pick(row, [...COL.mobile]));
  return {
    enquiry_no,
    first_name: first,
    last_name: last,
    customer_name: [first, last].filter(Boolean).join(" ") || null,
    mobile,
    mobile_norm: normMobile(mobile),
    customer_email: str(row["Customer Email Address"]),
    sales_cycle: mapCycle(pick(row, [...COL.cycle]), row),
    enquiry_date: toIso(pick(row, [...COL.created])),
    quotation_date: toIso(row["Stage 2 (Quotation)"]),
    booking_date: toIso(row["Stage 3 (Booking)"]),
    invoiced_date: toIso(row["Stage 4 (Invoiced)"]),
    division_name: str(row["Division Name"]),
    main_dealer_code: str(row["Main Dealer Code"]),
    main_dealer_name: str(row["Main Dealer Name"]),
    dse_name: str(pick(row, [...COL.dse])),
    dse_code: null,
    sales_team: str(row["Sales Team"]),
    enquiry_source: str(row["Enquiry Source"]),
    classification: str(row["Enquiry Classification"]),
    customer_type: str(row["Customer Type"]),
    gender: str(row["Gender"]),
    date_of_birth: toDate(row["Date of Birth"]),
    buying_time_frame: str(row["Buying Time Frame"]),
    purchase_type: str(row["Purchase Type"]) ?? str(row["Purchase type"]),
    financier: str(row["Financier"]),
    model_name: str(pick(row, [...COL.model])),
    model_variant: str(pick(row, [...COL.variant])),
    model_code: str(row["Model Code"]),
    model_category: str(row["Model Category"]) ?? str(row["Model Segment"]),
    colour_name: str(pick(row, [...COL.colour])),
    reason_for_closure: str(pick(row, [...COL.closure])),
    test_ride_date: toDate(row["Test Ride Date"]),
    demo: str(row["Demo"]),
    status: str(row["Status"]),
    follow_up_count: null,
    last_follow_up_date: toIso(pick(row, [...COL.lastFollow])),
    next_follow_up_date: toIso(pick(row, [...COL.nextFollow])),
    enquiry_status: str(row["Enquiry Status"]),
    enquiry_type: str(row["Enquiry Type"]),
    address_line1: null,
    address_line2: null,
    raw: row,
  };
}

export function mapFollowUpRow(row: Record<string, unknown>): ParsedFollowUp | null {
  const enquiry_no = str(row["Enquiry Name"]);
  if (!enquiry_no) return null;
  const first = str(row["Customer First Name"]);
  const mobile = str(row["Mobile Phone #"]);
  return {
    enquiry_no,
    dse_name: str(row["Dealer Sales Executive Name"]),
    dse_code: str(row["Dealer Sales Executive Id"]),
    follow_up_count: toInt(row["Follow Up Count"]),
    last_follow_up_date: toIso(row["Last follow up date"]),
    next_follow_up_date: toIso(row["Next follow up date"]),
    enquiry_status: str(row["Enquiry Status"]),
    enquiry_type: str(row["Enquiry Type"]),
    customer_name: first || null,
    mobile,
    mobile_norm: normMobile(mobile),
    model_name: str(row["Model Name"]),
    model_variant: str(row["Model Variant"]),
    model_code: str(row["Model Code"]),
    model_category: str(row["Model Category"]),
    colour_name: str(row["Color"]) ?? str(row["Colour"]),
    purchase_type: str(row["Purchase type"]),
    classification: str(row["Enquiry Classification"]),
    enquiry_date: toIso(row["Enquiry Created Date"]),
    raw: row,
  };
}

export interface ParseResult {
  rows: ParsedEnquiry[];
  headers: string[];
  skipped: number;
  duplicates: string[];
}

export interface FollowUpParseResult {
  rows: ParsedFollowUp[];
  headers: string[];
  skipped: number;
  notFound: string[];
}

async function readWorkbook(file: File): Promise<XLSX.WorkBook> {
  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);

  // The Honda portal CSV is UTF-16 little-endian with tab separators.
  // XLSX.read can handle it when given the right codepage/delimiter hints.
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    const decoder = new TextDecoder("utf-16le");
    const text = decoder.decode(bytes);
    return XLSX.read(text, { type: "string", FS: "\t", raw: true });
  }

  // Plain CSV/TSV: sniff the delimiter from the first line.
  const sample = new TextDecoder("utf-8").decode(bytes.slice(0, 4096));
  const delim = sample.includes("\t") ? "\t" : ",";
  return XLSX.read(buf, { type: "array", FS: delim, cellDates: true });
}

export async function parseLeadEnquiryFile(file: File): Promise<ParseResult> {
  const wb = await readWorkbook(file);
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: null });
  const headers = json.length ? Object.keys(json[0]) : [];
  const missing = missingEnquiryHeaders(headers);
  if (missing.length) {
    throw new Error(
      `File is missing required columns: ${missing.join(", ")}. Columns found: ${headers.slice(0, 15).join(", ")}`,
    );
  }

  const { rows, duplicates } = aggregateEnquiryRows(json);
  const skipped = json.length - json.filter((r) => str(pick(r, [...COL.enquiry_no]))).length;
  return { rows, headers, skipped, duplicates };
}

/**
 * The Enquiry Detailed Report repeats an enquiry once per follow-up activity.
 * Collapse those rows into one enquiry: newest values win, follow-up dates take
 * the latest seen, and the follow-up count is the number of distinct activities.
 */
export function aggregateEnquiryRows(json: Record<string, unknown>[]): {
  rows: ParsedEnquiry[];
  duplicates: string[];
} {
  const order: string[] = [];
  const acc = new Map<string, { row: ParsedEnquiry; ids: Set<string>; lines: number; sortKey: string }>();

  for (const r of json) {
    const mapped = mapRow(r);
    if (!mapped) continue;
    const key = mapped.enquiry_no;
    const sortKey = mapped.last_follow_up_date ?? mapped.next_follow_up_date ?? "";
    const followId = str(pick(r, [...COL.followId]));
    const prev = acc.get(key);
    if (!prev) {
      order.push(key);
      acc.set(key, {
        row: mapped,
        ids: new Set(followId ? [followId] : []),
        lines: 1,
        sortKey,
      });
      continue;
    }
    prev.lines += 1;
    if (followId) prev.ids.add(followId);
    const earliest = [prev.row.enquiry_date, mapped.enquiry_date].filter(Boolean).sort()[0] ?? null;
    const lastFollow = [prev.row.last_follow_up_date, mapped.last_follow_up_date].filter(Boolean).sort().pop() ?? null;
    const nextFollow = [prev.row.next_follow_up_date, mapped.next_follow_up_date].filter(Boolean).sort().pop() ?? null;
    // Latest activity row is the freshest picture of the enquiry.
    if (sortKey >= prev.sortKey) {
      prev.row = mapped;
      prev.sortKey = sortKey;
    }
    prev.row.enquiry_date = earliest;
    prev.row.last_follow_up_date = lastFollow;
    prev.row.next_follow_up_date = nextFollow;
  }

  const duplicates: string[] = [];
  const rows = order.map((k) => {
    const a = acc.get(k)!;
    // Activity rows are merged, not duplicates; only repeats without a follow-up id are.
    if (a.ids.size > 0) a.row.follow_up_count = a.ids.size;
    else if (a.lines > 1) duplicates.push(k);
    return a.row;
  });
  return { rows, duplicates };
}

export async function parseFollowUpFile(file: File): Promise<FollowUpParseResult> {
  const wb = await readWorkbook(file);
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: null });
  const headers = json.length ? Object.keys(json[0]) : [];
  const missing = FOLLOW_UP_REQUIRED_HEADERS.filter((h) => !headers.includes(h));
  if (missing.length) throw new Error(`Follow-up file is missing required columns: ${missing.join(", ")}`);

  const seen = new Set<string>();
  const rows: ParsedFollowUp[] = [];
  let skipped = 0;
  for (const r of json) {
    const mapped = mapFollowUpRow(r);
    if (!mapped) {
      skipped++;
      continue;
    }
    if (seen.has(mapped.enquiry_no)) {
      const idx = rows.findIndex((x) => x.enquiry_no === mapped.enquiry_no);
      rows[idx] = mapped;
      continue;
    }
    seen.add(mapped.enquiry_no);
    rows.push(mapped);
  }
  return { rows, headers, skipped, notFound: [] };
}

export interface LocationLite {
  id: string;
  name: string;
  code: string | null;
  kind: string;
  parent_id: string | null;
}

/**
 * Resolve "BALU AUTOS-THANJAVUR" to a branch (and its dealer). The suffix after
 * the dash is matched against branch code or name; the prefix against dealers.
 */
export function resolveDivision(
  division: string | null,
  locations: LocationLite[],
): { dealer_id: string | null; location_id: string | null } {
  if (!division) return { dealer_id: null, location_id: null };
  const [head, ...tail] = division.split("-");
  const suffix = tail.join("-").trim();
  const dealerKey = normName(head);
  const dealers = locations.filter((l) => l.kind === "dealer");
  const dealer =
    dealers.find((d) => normName(d.name).startsWith(dealerKey.slice(0, 4)) && dealerKey.length >= 4) ?? null;

  if (!suffix) return { dealer_id: dealer?.id ?? null, location_id: null };
  const key = normName(suffix);
  const branches = locations.filter((l) => l.kind !== "dealer");
  const pool = dealer ? branches.filter((b) => b.parent_id === dealer.id) : branches;
  const branch =
    pool.find((b) => normName(b.code) === key) ??
    pool.find((b) => normName(b.name).includes(key)) ??
    pool.find((b) => key.includes(normName(b.name).replace(/honda|autos/g, ""))) ??
    null;
  return { dealer_id: branch?.parent_id ?? dealer?.id ?? null, location_id: branch?.id ?? null };
}
