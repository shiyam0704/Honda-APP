import * as XLSX from "xlsx";
import { fromSerial } from "@/lib/retail-recon";

export interface SupplierRow {
  frame_number: string;
  engine_number: string;
  product_name: string;
  model_name: string;
  model_category: string;
  model_variant: string;
  colour_name: string;
  model_code: string;
  type_code: string;
  colour_code: string;
  mtoc: string;
  hsn_code: string;
  key_no: string;
  vehicle_status: string;
  physical_status: string;
  manufacturing_date: string;
  mrn_date: string;
  dispatch_date: string;
  actual_delivery_date: string;
  hmsi_load_ref: string;
  hmsi_invoice_no: string;
  truck_number: string;
  transporter_code: string;
  transporter_name: string;
  plant_code: string;
  selling_dealer_code: string;
  selling_dealer_name: string;
  inventory_location: string;
  emission_norms: string;
  reference_no: string;
  purchase_order_no: string;
  gr_no: string;
  gr_date: string;
  /** Opening-stock master file columns */
  exe_name: string;
  customer_name: string;
  fitting_status: string;
  booking_date: string;
  booking_status: string;
  sub_status: string;
  sold_date: string;
  location_text: string;
  raw: Record<string, string>;
}


const HEADER_ALIASES: Record<keyof Omit<SupplierRow, "raw">, string[]> = {
  frame_number: ["Frame #", "Frame No", "Frame Number", "Frame No.", "Chassis No", "Frame", "Frame#", "FrameNo", "Chassis", "Chassis #", "Chassis No.", "Chassis Number"],
  engine_number: ["Engine No/Motor No", "Engine No", "Engine Number", "Motor No"],
  product_name: ["Product Name", "SKU", "Material Code"],
  model_name: ["Model Name"],
  model_category: ["Model Category"],
  model_variant: ["Model Variant"],
  colour_name: ["Color", "Colour"],
  model_code: ["Model Code"],
  type_code: ["Type Code"],
  colour_code: ["Color Code", "Colour Code"],
  mtoc: ["MTOC"],
  hsn_code: ["HSN Code"],
  key_no: ["Key No"],
  vehicle_status: ["Vehicle Status", "VECHICLE STATUS", "Vehicle Stauts"],
  physical_status: ["Physical Status"],
  manufacturing_date: ["Manufacturing Date", "Mfg Date"],
  mrn_date: ["MRN Date"],
  dispatch_date: ["Dispatch Date"],
  actual_delivery_date: ["Actual Delivery Date"],
  hmsi_load_ref: ["HMSI Load Reference No", "HMSI Load Ref"],
  hmsi_invoice_no: ["HMSI Invoice No"],
  truck_number: ["Truck Number"],
  transporter_code: ["Transporter Code"],
  transporter_name: ["Transporter Name"],
  plant_code: ["Plant Code"],
  selling_dealer_code: ["Selling Dealer Code"],
  selling_dealer_name: ["Selling Dealer Name"],
  inventory_location: ["Inventory Location"],
  emission_norms: ["Emission Norms"],
  reference_no: ["Reference No.", "Reference Number", "Reference No"],
  purchase_order_no: ["Purchase Order No.", "Purchase Order No"],
  gr_no: ["GR No.", "GR No"],
  gr_date: ["GR Date"],
  exe_name: ["EXE.NAME", "EXE NAME", "Executive", "Executive Name", "Sales Executive", "EXE"],
  customer_name: ["CUSTOMER NAME", "Customer Name", "Customer"],
  fitting_status: ["FITTING", "Fitting", "FITTING STATUS", "Fitting Status", "FULL FITTING"],
  booking_date: ["BOOKING DATE", "Booking Date", "BOOKED DATE"],
  booking_status: ["BOOKING STATUS", "Booking Status", "STATUS", "Status"],
  sub_status: ["SUB STATUS", "Sub Status", "SUB-STATUS", "ONE MORE STATUS", "One More Status"],
  sold_date: ["SOLD DATE", "Sold Date", "INVOICE DATE", "Billing Date"],
  location_text: ["LOCATION", "Location", "Branch", "Stock Location"],
};

/** Reads "FULL FITTING(S)" / "UNFITTING" style text into a normalised fitting value. */
export function fittingPhrase(value: string | null | undefined): string | null {
  const v = (value ?? "").trim().toUpperCase();
  if (!v) return null;
  if (/^(FULL\s*FITTING(S)?|FITTED|FITTING)$/.test(v)) return "Full Fitting";
  if (/^(UN\s*FITTING|UNFITTING|UNFITTED|NOT\s*FITTED|NO\s*FITTING)$/.test(v)) return "Unfitted";
  return null;
}



/**
 * Uploaded files are always day-first (dd-mm-yyyy). No order guessing: a file
 * whose days all happen to be 12 or lower must still read as day-first.
 */
export function parseDate(v: string | undefined): string {
  if (!v) return "";
  const s = String(v).trim();
  // dd/mm/yyyy or dd-mm-yyyy, optionally followed by a time
  const m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/);
  if (m) {
    const [, p1, p2, yy] = m;
    let dd = p1;
    let mm = p2;
    // A value above 12 can only be a day — trust it over the assumed order.
    if (Number(mm) > 12 && Number(dd) <= 12) { const t = dd; dd = mm; mm = t; }
    const yyyy = yy.length === 2 ? `20${yy}` : yy;
    return `${yyyy}-${mm.padStart(2, "0")}-${dd.padStart(2, "0")}`;
  }
  // ISO already
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  return "";
}

function pickHeader(headers: string[], aliases: string[]): number {
  const lower = headers.map((h) => h.trim().toLowerCase());
  for (const a of aliases) {
    const idx = lower.indexOf(a.trim().toLowerCase());
    if (idx >= 0) return idx;
  }
  return -1;
}

export async function parseSupplierFile(file: File): Promise<{ rows: SupplierRow[]; headers: string[] }> {
  const buf = await file.arrayBuffer();
  // Detect encoding (UTF-16 LE BOM)
  const bytes = new Uint8Array(buf);
  const isUtf16Le = bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe;
  const isUtf16Be = bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff;

  const lowerName = file.name.toLowerCase();
  let matrix: string[][];

  if (lowerName.endsWith(".xlsx") || lowerName.endsWith(".xls")) {
    // cellDates keeps real Excel dates as Date objects, so a day/month order can
    // never be guessed wrong for them.
    const wb = XLSX.read(buf, { type: "array", cellDates: true });
    const ws = wb.Sheets[wb.SheetNames[0]];
    const rawMatrix = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: "", raw: true }) as unknown[][];
    // Only date columns get serial conversion, so the device clock cannot shift
    // a date and ordinary numbers are left untouched.
    const head = (rawMatrix[0] ?? []).map((h) => String(h ?? "").toLowerCase());
    const dateCol = head.map((h) => h.includes("date"));
    const isoOf = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    matrix = rawMatrix.map((row) =>
      row.map((c, i) => {
        if (c instanceof Date && !isNaN(c.getTime())) return isoOf(c);
        if (dateCol[i] && typeof c === "number") return fromSerial(c);
        return String(c ?? "");
      }),
    );

  } else {
    let text: string;
    if (isUtf16Le || isUtf16Be) {
      text = new TextDecoder(isUtf16Le ? "utf-16le" : "utf-16be").decode(buf);
    } else {
      text = new TextDecoder("utf-8").decode(buf);
    }
    // Strip BOM
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    const lines = text.split(/\r?\n/).filter((l) => l.length > 0);
    const delim = lines[0].includes("\t") ? "\t" : ",";
    matrix = lines.map((line) => parseDelimited(line, delim));
  }

  if (matrix.length === 0) return { rows: [], headers: [] };
  const headers = matrix[0].map((h) => String(h).trim());
  const indices = {} as Record<keyof Omit<SupplierRow, "raw">, number>;
  (Object.keys(HEADER_ALIASES) as (keyof Omit<SupplierRow, "raw">)[]).forEach((k) => {
    indices[k] = pickHeader(headers, HEADER_ALIASES[k]);
  });

  const rows: SupplierRow[] = [];
  for (let i = 1; i < matrix.length; i++) {
    const cells = matrix[i];
    if (!cells || cells.length === 0) continue;
    const get = (k: keyof Omit<SupplierRow, "raw">) => {
      const idx = indices[k];
      if (idx < 0) return "";
      const raw = cells[idx];
      if (raw == null) return "";
      return String(raw).replace(/^"|"$/g, "").trim();
    };
    const frame = get("frame_number");
    if (!frame) continue;
    const raw: Record<string, string> = {};
    headers.forEach((h, idx) => {
      const v = cells[idx];
      raw[h] = v == null ? "" : String(v).replace(/^"|"$/g, "").trim();
    });
    rows.push({
      frame_number: frame,
      engine_number: get("engine_number"),
      product_name: get("product_name"),
      model_name: get("model_name"),
      model_category: get("model_category"),
      model_variant: get("model_variant"),
      colour_name: get("colour_name"),
      model_code: get("model_code"),
      type_code: get("type_code"),
      colour_code: get("colour_code"),
      mtoc: get("mtoc"),
      hsn_code: get("hsn_code"),
      key_no: get("key_no"),
      vehicle_status: get("vehicle_status"),
      physical_status: get("physical_status"),
      manufacturing_date: parseDate(get("manufacturing_date")),
      mrn_date: parseDate(get("mrn_date")),
      dispatch_date: parseDate(get("dispatch_date")),
      actual_delivery_date: parseDate(get("actual_delivery_date")),
      hmsi_load_ref: get("hmsi_load_ref"),
      hmsi_invoice_no: get("hmsi_invoice_no"),
      truck_number: get("truck_number"),
      transporter_code: get("transporter_code"),
      transporter_name: get("transporter_name"),
      plant_code: get("plant_code"),
      selling_dealer_code: get("selling_dealer_code"),
      selling_dealer_name: get("selling_dealer_name"),
      inventory_location: get("inventory_location"),
      emission_norms: get("emission_norms"),
      reference_no: get("reference_no"),
      purchase_order_no: get("purchase_order_no"),
      gr_no: get("gr_no"),
      gr_date: parseDate(get("gr_date")),
      exe_name: get("exe_name"),
      // "FULL FITTINGS" often arrives in the customer column — read it as a fitting, not a customer.
      customer_name: fittingPhrase(get("customer_name")) ? "" : get("customer_name"),
      fitting_status: fittingPhrase(get("fitting_status")) ?? fittingPhrase(get("customer_name")) ?? "",
      booking_date: parseDate(get("booking_date")),
      booking_status: get("booking_status"),
      sub_status: get("sub_status"),
      sold_date: parseDate(get("sold_date")),
      location_text: get("location_text"),
      raw,

    });
  }

  return { rows, headers };
}

function parseDelimited(line: string, delim: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQ) {
      if (ch === '"') {
        if (line[i + 1] === '"') { cur += '"'; i++; }
        else inQ = false;
      } else cur += ch;
    } else {
      if (ch === '"') inQ = true;
      else if (ch === delim) { out.push(cur); cur = ""; }
      else cur += ch;
    }
  }
  out.push(cur);
  return out.map((s) => s.trim());
}
