import * as XLSX from "xlsx";
import { normalizeVehicleCategory } from "@/lib/vehicle-category";

/**
 * Factory load-plan files list every planned truck load, either as one row
 * per item or as a column per load. Only physical planning data is
 * read — load values, payment plan dates and any other money columns in the
 * workbook are deliberately ignored.
 */

/** Sheet that holds the flat, row-per-line plan data. */
const DATA_SHEET_HINTS = ["overall plan data", "plan data", "load plan data"];

export interface LoadPlanLine {
  option: string | null;
  modelName: string;
  variantName: string;
  colourName: string;
  quantity: number;
}

export interface ParsedLoadPlan {
  /** Factory load reference, e.g. "2609-3F-05021". */
  loadRef: string;
  /** Planned dispatch date as yyyy-mm-dd, or null when the file leaves it blank. */
  dispatchDate: string | null;
  /** Plan group the load belongs to, e.g. "Plan 14-09-2026". */
  planGroup: string | null;
  /** Factory status text, e.g. "DISPATCH". */
  status: string | null;
  lines: LoadPlanLine[];
  totalQty: number;
}

export interface ParseResult {
  plans: ParsedLoadPlan[];
  sheetName: string;
  layout: "flat" | "wide";
  skippedRows: number;
  /** Rows describing current state (Retail / Received-OK / In Transit), not planned loads. */
  statusRows: number;
}

const norm = (v: unknown) => String(v ?? "").trim();

const key = (v: unknown) =>
  String(v ?? "").trim().toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Excel serial numbers and real dates both land here; output is yyyy-mm-dd. */
export function toYmd(v: unknown): string | null {
  if (v == null || v === "") return null;
  if (v instanceof Date && !isNaN(v.getTime())) {
    const y = v.getFullYear();
    const m = String(v.getMonth() + 1).padStart(2, "0");
    const d = String(v.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  if (typeof v === "number" && isFinite(v)) {
    const parsed = XLSX.SSF.parse_date_code(v);
    if (!parsed) return null;
    return `${parsed.y}-${String(parsed.m).padStart(2, "0")}-${String(parsed.d).padStart(2, "0")}`;
  }
  const s = String(v).trim();
  // Factory files write dates as DD-MM-YYYY.
  const dmy = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  return null;
}

/** Column header aliases, so slightly different factory exports still read. */
const HEADERS: Record<string, string[]> = {
  option: ["option", "veh option", "segment"],
  model: ["veh model name", "model name", "vehicle model", "model"],
  variant: ["veh variant name", "variant name", "variant"],
  colour: ["vehicle colour", "vehicle color", "colour", "color name"],
  quantity: ["quantity", "qty", "planned qty"],
  loadRef: ["load reference no", "load reference no.", "load reference", "load ref", "load ref no"],
  dispatch: ["dispatch plan date", "dispatch plan date.", "dispatch date", "planned dispatch date"],
  status: ["status"],
  plan: ["plan", "plan name", "plan group"],
};

/** Values that appear in the load column but describe a state, not a load. */
const NON_LOAD_MARKERS = new Set([
  "retail", "received ok", "received", "in transit", "transit", "billed", "invoiced",
]);

const LOAD_REF = /^\d{4}-[A-Z0-9]+-\d{4,}$/i;
const DATE_IN_HEADER = /\b\d{1,2}[-/.]\d{1,2}[-/.]\d{4}\b/g;

/** The wide report embeds the reference, payment date, dispatch date, and value in one heading. */
function wideColumns(rows: unknown[][]): { index: number; ref: string; dispatch: string }[] {
  if (key(rows[5]?.[0]) !== "option" || key(rows[5]?.[3]) !== "veh colour") return [];
  const columns: { index: number; ref: string; dispatch: string }[] = [];
  let invalidHeadings = 0;
  for (let index = 4; index < (rows[0]?.length ?? 0); index++) {
    const heading = norm(rows[0]?.[index]);
    const ref = heading.match(/^\s*(\d{4}-[A-Z0-9]+-\d{4,})\b/i)?.[1];
    if (!ref || !LOAD_REF.test(ref)) continue;
    const dates = heading.match(DATE_IN_HEADER) ?? [];
    const dispatch = toYmd(dates[1]);
    if (!dispatch) { invalidHeadings++; continue; }
    columns.push({ index, ref, dispatch });
  }
  if (invalidHeadings && columns.length) throw new Error("A load heading has no readable dispatch date. Check the two dates printed after each load reference.");
  return columns;
}

function parseWide(rows: unknown[][], sheetName: string, columns: ReturnType<typeof wideColumns>): ParseResult {
  const plans = columns.map(({ ref, dispatch, index }) => ({
    loadRef: ref, dispatchDate: dispatch, planGroup: null, status: norm(rows[5]?.[index]) || null,
    lines: [] as LoadPlanLine[], totalQty: 0,
  }));
  let option = "", modelName = "", variantName = "", skippedRows = 0;
  for (const row of rows.slice(6)) {
    const [rawOption, rawModel, rawVariant, rawColour] = row;
    // Factory subtotal rows also contain quantities. Never count or carry their labels.
    if ([rawOption, rawModel, rawVariant].some((v) => /\b(?:grand\s+)?total\b/i.test(norm(v)))) continue;
    if (norm(rawOption)) option = normalizeVehicleCategory(norm(rawOption));
    if (norm(rawModel)) { modelName = norm(rawModel); variantName = ""; }
    if (norm(rawVariant)) variantName = norm(rawVariant);
    const colourName = norm(rawColour);
    if (!colourName) continue;
    for (let j = 0; j < columns.length; j++) {
      const quantity = Number(row[columns[j].index]);
      if (!Number.isFinite(quantity) || quantity <= 0) continue;
      if (!modelName || !variantName) { skippedRows++; continue; }
      plans[j].lines.push({ option: option || null, modelName, variantName, colourName, quantity });
      plans[j].totalQty += quantity;
    }
  }
  const populated = plans.filter((p) => p.totalQty > 0);
  if (!populated.length) throw new Error("No load quantities found in the wide plan sheet.");
  populated.sort((a, b) => (a.dispatchDate ?? "").localeCompare(b.dispatchDate ?? "") || a.loadRef.localeCompare(b.loadRef));
  return { plans: populated, sheetName, layout: "wide", skippedRows, statusRows: 0 };
}

/**
 * Aliases are tried in order, so "Veh Model name" wins over the plain
 * "Model Name" column that sits next to it in the factory sheet.
 */
function mapColumns(headerRow: unknown[]): Record<string, number> {
  const keys = headerRow.map((c) => key(c));
  const out: Record<string, number> = {};
  for (const [field, aliases] of Object.entries(HEADERS)) {
    for (const alias of aliases) {
      const idx = keys.indexOf(key(alias));
      if (idx >= 0) {
        out[field] = idx;
        break;
      }
    }
  }
  return out;
}

function pickSheet(wb: XLSX.WorkBook): { name: string; layout: "flat" | "wide" } | null {
  for (const name of wb.SheetNames) {
    if (DATA_SHEET_HINTS.includes(key(name))) return { name, layout: "flat" };
  }
  // Fall back to the first sheet that has the required headers in its top rows.
  for (const name of wb.SheetNames) {
    const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], {
      header: 1, blankrows: false, raw: true, range: 0,
    });
    for (const row of rows.slice(0, 5)) {
      const cols = mapColumns(row ?? []);
      if (cols.loadRef != null && cols.quantity != null) return { name, layout: "flat" };
    }
  }
  for (const name of wb.SheetNames) {
    const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], {
      header: 1, blankrows: false, raw: true, range: 0,
    });
    if (wideColumns(rows).length > 0) return { name, layout: "wide" };
  }
  return null;
}

export async function parseLoadPlanFile(file: File): Promise<ParseResult> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: "array", cellDates: true });
  const sheet = pickSheet(wb);
  if (!sheet) {
    throw new Error(
      'No load plan found. Use either a row-per-item sheet with load reference and quantity columns or a sheet with load references across the top and vehicle details down the left.',
    );
  }

  const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[sheet.name], {
    header: 1, blankrows: false, raw: true,
  });
  if (sheet.layout === "wide") return parseWide(rows, sheet.name, wideColumns(rows));

  let headerIdx = -1;
  let cols: Record<string, number> = {};
  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    const c = mapColumns(rows[i] ?? []);
    if (c.loadRef != null && c.quantity != null) {
      headerIdx = i;
      cols = c;
      break;
    }
  }
  if (headerIdx < 0) throw new Error("Could not find the heading row in the plan sheet.");

  const byRef = new Map<string, ParsedLoadPlan>();
  let skippedRows = 0;
  let statusRows = 0;

  for (let i = headerIdx + 1; i < rows.length; i++) {
    const row = rows[i] ?? [];
    const loadRef = norm(cols.loadRef != null ? row[cols.loadRef] : "");
    const qty = Number(cols.quantity != null ? row[cols.quantity] : 0);
    if (!loadRef || !isFinite(qty) || qty <= 0) {
      if (loadRef || row.some((v) => v != null && v !== "")) skippedRows++;
      continue;
    }
    // Lower parts of the sheet reuse the load column for current state
    // ("Retail", "Received-OK", "In Transit"); those rows are not planned loads.
    if (NON_LOAD_MARKERS.has(key(loadRef))) {
      statusRows++;
      continue;
    }

    let plan = byRef.get(loadRef);
    if (!plan) {
      plan = {
        loadRef,
        dispatchDate: toYmd(cols.dispatch != null ? row[cols.dispatch] : null),
        planGroup: norm(cols.plan != null ? row[cols.plan] : "") || null,
        status: norm(cols.status != null ? row[cols.status] : "") || null,
        lines: [],
        totalQty: 0,
      };
      byRef.set(loadRef, plan);
    }

    plan.lines.push({
      option: normalizeVehicleCategory(norm(cols.option != null ? row[cols.option] : "")) || null,
      modelName: norm(cols.model != null ? row[cols.model] : ""),
      variantName: norm(cols.variant != null ? row[cols.variant] : ""),
      colourName: norm(cols.colour != null ? row[cols.colour] : ""),
      quantity: qty,
    });
    plan.totalQty += qty;
  }

  // Merge duplicate model/variant/colour rows inside one load.
  const plans = Array.from(byRef.values()).map((p) => {
    const merged = new Map<string, LoadPlanLine>();
    for (const l of p.lines) {
      const k = `${key(l.modelName)}|${key(l.variantName)}|${key(l.colourName)}`;
      const cur = merged.get(k);
      if (cur) cur.quantity += l.quantity;
      else merged.set(k, { ...l });
    }
    return { ...p, lines: Array.from(merged.values()) };
  });

  plans.sort((a, b) => (a.dispatchDate ?? "").localeCompare(b.dispatchDate ?? "") || a.loadRef.localeCompare(b.loadRef));
  return { plans, sheetName: sheet.name, layout: "flat", skippedRows, statusRows };
}

// ---------------------------------------------------------------------------
// Catalogue matching
// ---------------------------------------------------------------------------

export interface CatalogRef {
  id: string;
  name: string;
}

/**
 * Plan sheets truncate colour names to 20 characters ("PEARL DEEP GROUND GR"),
 * so an exact match is tried first and a prefix match second.
 */
export function buildNameLookup(rows: CatalogRef[]) {
  const exact = new Map<string, string>();
  const list: { k: string; id: string }[] = [];
  for (const r of rows) {
    const k = key(r.name);
    if (!k) continue;
    const cur = exact.get(k);
    if (!cur || r.id < cur) exact.set(k, r.id);
    list.push({ k, id: r.id });
  }
  list.sort((a, b) => a.k.localeCompare(b.k) || a.id.localeCompare(b.id));

  return (name: string | null | undefined): string | null => {
    const k = key(name ?? "");
    if (!k) return null;
    const hit = exact.get(k);
    if (hit) return hit;
    // Truncated file name is a prefix of exactly one catalogue name.
    const matches = list.filter((r) => r.k.startsWith(k) || k.startsWith(r.k));
    if (matches.length === 0) return null;
    const uniqueIds = new Set(matches.map((m) => m.id));
    return uniqueIds.size === 1 ? matches[0].id : null;
  };
}

/** Stable key used to line a plan line up with stock by model + variant + colour. */
export function comboKey(model: string | null | undefined, variant: string | null | undefined, colour: string | null | undefined) {
  return `${key(model)}|${key(variant)}|${key(colour)}`;
}
