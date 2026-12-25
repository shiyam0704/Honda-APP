import * as XLSX from "xlsx";
import { normMobile } from "@/lib/lead-enquiries";
import { buildEmployeeIndex, matchEmployee, type EmployeeLite } from "@/lib/employee-match";
import { insertOne, updateById, upsertMany } from "@/services/database";

export type CallFieldKey =
  | "uniqueId"
  | "callDate"
  | "salesperson"
  | "salespersonCode"
  | "salespersonPhone"
  | "customerName"
  | "customerPhone"
  | "callType"
  | "callStatus"
  | "duration"
  | "recordingUrl"
  | "notes";

export interface CallColumnMap {
  uniqueId: string;
  callDate: string;
  salesperson: string;
  salespersonCode: string;
  salespersonPhone: string;
  customerName: string;
  customerPhone: string;
  callType: string;
  callStatus: string;
  duration: string;
  recordingUrl: string;
  notes: string;
}

export const EMPTY_CALL_COLUMN_MAP: CallColumnMap = {
  uniqueId: "",
  callDate: "",
  salesperson: "",
  salespersonCode: "",
  salespersonPhone: "",
  customerName: "",
  customerPhone: "",
  callType: "",
  callStatus: "",
  duration: "",
  recordingUrl: "",
  notes: "",
};

export const CALL_FIELD_LABELS: Record<CallFieldKey, { label: string; required?: boolean }> = {
  uniqueId: { label: "UniqueId", required: true },
  callDate: { label: "Call Date / Time" },
  salesperson: { label: "Salesperson / Agent" },
  salespersonCode: { label: "Salesperson Code" },
  salespersonPhone: { label: "Salesperson Phone" },
  customerName: { label: "Customer Name" },
  customerPhone: { label: "Customer Phone" },
  callType: { label: "Call Type / Direction" },
  callStatus: { label: "Call Status / Disposition" },
  duration: { label: "Duration (sec / mm:ss)" },
  recordingUrl: { label: "Recording URL" },
  notes: { label: "Notes / Remarks" },
};

const FIELD_ALIASES: Record<CallFieldKey, string[]> = {
  uniqueId: [
    "uniqueid",
    "unique id",
    "unique_id",
    "call id",
    "callid",
    "call_id",
    "record id",
    "reference id",
    "ref id",
  ],
  callDate: [
    "call date",
    "call_date",
    "date",
    "start time",
    "starttime",
    "call time",
    "call_time",
    "date & time",
    "datetime",
    "created at",
    "created date",
    "timestamp",
  ],
  salesperson: [
    "salesperson",
    "sales person",
    "agent",
    "agent name",
    "executive",
    "dse",
    "dse name",
    "employee",
    "employee name",
    "caller",
    "caller name",
    "user",
    "user name",
    "staff",
  ],
  salespersonCode: [
    "salesperson code",
    "agent code",
    "dse code",
    "employee code",
    "emp code",
    "user id",
    "agent id",
  ],
  salespersonPhone: [
    "salesperson phone",
    "agent phone",
    "agent number",
    "caller number",
    "from number",
    "did",
    "extension",
  ],
  customerName: [
    "customer name",
    "client name",
    "lead name",
    "contact name",
    "prospect name",
    "name",
  ],
  customerPhone: [
    "customer phone",
    "customer number",
    "client number",
    "phone",
    "phone number",
    "mobile",
    "mobile number",
    "contact",
    "contact number",
    "destination",
    "callee",
    "to number",
    "dialed number",
  ],
  callType: ["call type", "type", "direction", "call direction", "inbound/outbound"],
  callStatus: ["call status", "status", "disposition", "outcome", "call result", "result"],
  duration: [
    "duration",
    "call duration",
    "talk time",
    "talktime",
    "duration (sec)",
    "duration seconds",
    "seconds",
  ],
  recordingUrl: ["recording", "recording url", "audio url", "call recording", "recording link"],
  notes: ["notes", "remarks", "comment", "comments", "description"],
};

function normHeader(h: unknown): string {
  return String(h ?? "")
    .trim()
    .toLowerCase()
    .replace(/[\r\n]+/g, " ")
    .replace(/\s+/g, " ");
}

export function detectCallColumnMap(headers: string[]): CallColumnMap {
  const map: CallColumnMap = { ...EMPTY_CALL_COLUMN_MAP };
  const normToOriginal = new Map<string, string>();
  for (const h of headers) {
    const n = normHeader(h);
    if (n && !normToOriginal.has(n)) normToOriginal.set(n, h);
  }

  for (const key of Object.keys(FIELD_ALIASES) as CallFieldKey[]) {
    const aliases = FIELD_ALIASES[key];
    // 1. Exact alias match
    for (const alias of aliases) {
      const hit = normToOriginal.get(alias);
      if (hit) {
        map[key] = hit;
        break;
      }
    }
    if (map[key]) continue;
    // 2. Partial contains match for UniqueId or multi-word headers
    for (const [normH, orig] of normToOriginal) {
      if (aliases.some((a) => a.length >= 4 && normH.includes(a))) {
        if (!Object.values(map).includes(orig)) {
          map[key] = orig;
          break;
        }
      }
    }
  }
  return map;
}

export interface ParsedCallSheet {
  headers: string[];
  rawRows: Record<string, string>[];
  detectedMap: CallColumnMap;
}

/**
 * Reads CSV, XLS, or XLSX into string-safe rows so large UniqueIds never lose precision.
 */
export function parseCallReportBuffer(buffer: ArrayBuffer): ParsedCallSheet {
  const wb = XLSX.read(buffer, { type: "array", raw: false, cellDates: false });
  const sheetName = wb.SheetNames[0];
  if (!sheetName) {
    throw new Error("The uploaded file contains no worksheets.");
  }
  const sheet = wb.Sheets[sheetName];
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    raw: false,
    defval: "",
    blankrows: false,
  });

  if (!matrix.length) {
    throw new Error("The uploaded file is empty.");
  }

  // Locate the best header row in the first 15 rows
  let headerRowIdx = 0;
  let bestScore = -1;
  const allAliases = new Set(Object.values(FIELD_ALIASES).flat());

  for (let i = 0; i < Math.min(15, matrix.length); i++) {
    const row = matrix[i] ?? [];
    const nonEmpty = row.map(normHeader).filter(Boolean);
    if (nonEmpty.length < 2) continue;
    const score = nonEmpty.reduce((acc, cell) => acc + (allAliases.has(cell) ? 3 : 1), 0);
    if (score > bestScore) {
      bestScore = score;
      headerRowIdx = i;
    }
  }

  const rawHeaders = (matrix[headerRowIdx] ?? []).map((c) => String(c ?? "").trim());
  const headers: string[] = [];
  const seenHeaders = new Map<string, number>();

  for (let i = 0; i < rawHeaders.length; i++) {
    let h = rawHeaders[i];
    if (!h) continue;
    const count = (seenHeaders.get(h) ?? 0) + 1;
    seenHeaders.set(h, count);
    if (count > 1) h = `${h} (${count})`;
    headers.push(h);
  }

  if (!headers.length) {
    throw new Error("No column headers could be detected in the uploaded file.");
  }

  // Map column index -> deduplicated header name
  const colToHeader = new Map<number, string>();
  const seenIdx = new Map<string, number>();
  for (let c = 0; c < rawHeaders.length; c++) {
    const base = rawHeaders[c];
    if (!base) continue;
    const count = (seenIdx.get(base) ?? 0) + 1;
    seenIdx.set(base, count);
    colToHeader.set(c, count > 1 ? `${base} (${count})` : base);
  }

  const rawRows: Record<string, string>[] = [];
  for (let r = headerRowIdx + 1; r < matrix.length; r++) {
    const row = matrix[r] ?? [];
    const obj: Record<string, string> = {};
    let hasValue = false;
    for (const [colIdx, header] of colToHeader.entries()) {
      const val = String(row[colIdx] ?? "").trim();
      obj[header] = val;
      if (val !== "") hasValue = true;
    }
    if (hasValue) rawRows.push(obj);
  }

  if (!rawRows.length) {
    throw new Error("The file has headers but no data rows.");
  }

  const detectedMap = detectCallColumnMap(headers);
  return { headers, rawRows, detectedMap };
}

export function parseCallDateValue(raw: string | null | undefined): {
  iso: string | null;
  ymd: string | null;
} {
  const s = String(raw ?? "").trim();
  if (!s) return { iso: null, ymd: null };

  // Excel serial number (e.g. 46015 or 46015.5)
  if (/^\d{5}(\.\d+)?$/.test(s)) {
    const serial = Number(s);
    if (serial > 20000 && serial < 80000) {
      const utcMs = Math.round((serial - 25569) * 86400 * 1000);
      const d = new Date(utcMs);
      if (!Number.isNaN(d.getTime())) {
        return { iso: d.toISOString(), ymd: d.toISOString().slice(0, 10) };
      }
    }
  }

  // DD/MM/YYYY or DD-MM-YYYY with optional time
  const dmy = s.match(
    /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:[T\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*(AM|PM))?)?$/i,
  );
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    const year = Number(dmy[3]);
    let hour = Number(dmy[4] ?? 0);
    const min = Number(dmy[5] ?? 0);
    const sec = Number(dmy[6] ?? 0);
    const ampm = dmy[7]?.toUpperCase();
    if (ampm === "PM" && hour < 12) hour += 12;
    if (ampm === "AM" && hour === 12) hour = 0;

    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      const d = new Date(Date.UTC(year, month - 1, day, hour, min, sec));
      if (!Number.isNaN(d.getTime())) {
        const ymd = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
        return { iso: d.toISOString(), ymd };
      }
    }
  }

  // Fallback native Date parse (handles YYYY-MM-DD, ISO timestamps, etc.)
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    return { iso: parsed.toISOString(), ymd: parsed.toISOString().slice(0, 10) };
  }

  return { iso: null, ymd: null };
}

export function parseDurationSeconds(raw: string | null | undefined): number | null {
  const s = String(raw ?? "").trim();
  if (!s) return null;
  if (/^\d+$/.test(s)) return Number(s);

  // HH:MM:SS or MM:SS
  const parts = s.split(":").map((p) => Number(p.trim()));
  if (parts.every((n) => Number.isFinite(n) && n >= 0)) {
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    if (parts.length === 2) return parts[0] * 60 + parts[1];
  }

  // e.g. "1m 25s" or "45s"
  const m = s.match(/(?:(\d+)\s*h)?\s*(?:(\d+)\s*m)?\s*(?:(\d+)\s*s)?/i);
  if (m && (m[1] || m[2] || m[3])) {
    return Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0);
  }
  return null;
}

export interface PreparedCallRecord {
  unique_id: string;
  call_date: string | null;
  call_date_ymd: string | null;
  salesperson_name: string | null;
  salesperson_code: string | null;
  salesperson_phone: string | null;
  customer_name: string | null;
  customer_phone: string | null;
  customer_phone_norm: string | null;
  call_type: string | null;
  call_status: string | null;
  duration_seconds: number | null;
  recording_url: string | null;
  notes: string | null;
  raw: Record<string, string>;
}

export interface PrepareCallRowsResult {
  validRows: PreparedCallRecord[];
  inFileDuplicates: number;
  invalidRows: number;
  dateFrom: string | null;
  dateTo: string | null;
}

export function prepareCallRows(
  rawRows: Record<string, string>[],
  map: CallColumnMap,
): PrepareCallRowsResult {
  if (!map.uniqueId) {
    throw new Error("UniqueId column mapping is required.");
  }

  const seenIds = new Set<string>();
  const validRows: PreparedCallRecord[] = [];
  let inFileDuplicates = 0;
  let invalidRows = 0;
  let dateFrom: string | null = null;
  let dateTo: string | null = null;

  const pick = (row: Record<string, string>, col: string): string | null => {
    if (!col) return null;
    const v = (row[col] ?? "").trim();
    return v === "" ? null : v;
  };

  for (const row of rawRows) {
    const uniqueId = pick(row, map.uniqueId);
    if (!uniqueId) {
      invalidRows++;
      continue;
    }
    if (seenIds.has(uniqueId)) {
      inFileDuplicates++;
      continue;
    }
    seenIds.add(uniqueId);

    const { iso, ymd } = parseCallDateValue(pick(row, map.callDate));
    if (iso) {
      if (!dateFrom || iso < dateFrom) dateFrom = iso;
      if (!dateTo || iso > dateTo) dateTo = iso;
    }

    const custPhone = pick(row, map.customerPhone);
    const custPhoneNorm = custPhone ? normMobile(custPhone) : null;

    validRows.push({
      unique_id: uniqueId,
      call_date: iso,
      call_date_ymd: ymd,
      salesperson_name: pick(row, map.salesperson),
      salesperson_code: pick(row, map.salespersonCode),
      salesperson_phone: pick(row, map.salespersonPhone),
      customer_name: pick(row, map.customerName),
      customer_phone: custPhone,
      customer_phone_norm: custPhoneNorm,
      call_type: pick(row, map.callType),
      call_status: pick(row, map.callStatus),
      duration_seconds: parseDurationSeconds(pick(row, map.duration)),
      recording_url: pick(row, map.recordingUrl),
      notes: pick(row, map.notes),
      raw: row,
    });
  }

  return { validRows, inFileDuplicates, invalidRows, dateFrom, dateTo };
}

export interface ImportCallProgress {
  processed: number;
  total: number;
  inserted: number;
  skipped: number;
}

export interface ImportCallResult {
  uploadId: string;
  rowsRead: number;
  rowsInserted: number;
  rowsSkipped: number;
  rowsInvalid: number;
}

export async function importCallRecordsInChunks(opts: {
  workspaceId: string;
  userId?: string | null;
  fileName: string;
  fileSize: number;
  rawRowsCount: number;
  prepared: PrepareCallRowsResult;
  employees: EmployeeLite[];
  onProgress?: (p: ImportCallProgress) => void;
}): Promise<ImportCallResult> {
  const { workspaceId, userId, fileName, fileSize, rawRowsCount, prepared, employees, onProgress } = opts;

  const uploadCreate = await insertOne<{ id: string }>({
    table: "call_record_uploads",
    values: {
      workspace_id: workspaceId,
      file_name: fileName,
      file_size: fileSize,
      rows_read: rawRowsCount,
      rows_inserted: 0,
      rows_skipped: prepared.inFileDuplicates,
      rows_invalid: prepared.invalidRows,
      date_from: prepared.dateFrom,
      date_to: prepared.dateTo,
      status: "processing",
      uploaded_by: userId ?? null,
    },
    returning: "id",
  });

  if (uploadCreate.error || !uploadCreate.data) {
    throw new Error(uploadCreate.error?.message || "Failed to create upload log.");
  }

  const uploadId = uploadCreate.data.id;
  const empIndex = buildEmployeeIndex(employees);

  let inserted = 0;
  let skipped = prepared.inFileDuplicates;
  const total = prepared.validRows.length;
  const chunkSize = 500;

  try {
    for (let i = 0; i < total; i += chunkSize) {
      const slice = prepared.validRows.slice(i, i + chunkSize).map((r) => {
        const emp = r.salesperson_name ? matchEmployee(r.salesperson_name, empIndex) : null;
        return {
          workspace_id: workspaceId,
          upload_id: uploadId,
          unique_id: r.unique_id,
          call_date: r.call_date,
          call_date_ymd: r.call_date_ymd,
          salesperson_name: r.salesperson_name,
          salesperson_code: r.salesperson_code,
          salesperson_phone: r.salesperson_phone,
          employee_id: emp?.id ?? null,
          customer_name: r.customer_name,
          customer_phone: r.customer_phone,
          customer_phone_norm: r.customer_phone_norm,
          call_type: r.call_type,
          call_status: r.call_status,
          duration_seconds: r.duration_seconds,
          recording_url: r.recording_url,
          notes: r.notes,
          raw: r.raw,
        };
      });

      const res = await upsertMany<{ id: string }>({
        table: "call_records",
        rows: slice,
        onConflict: "workspace_id,unique_id",
        ignoreDuplicates: true,
        returning: "id",
        chunkSize,
      });

      if (res.error) {
        throw new Error(res.error.message);
      }

      const newlyInserted = res.data?.length ?? 0;
      inserted += newlyInserted;
      skipped += slice.length - newlyInserted;

      onProgress?.({
        processed: Math.min(i + slice.length, total),
        total,
        inserted,
        skipped,
      });
    }

    await updateById({
      table: "call_record_uploads",
      id: uploadId,
      workspaceId,
      patch: {
        rows_inserted: inserted,
        rows_skipped: skipped,
        status: "completed",
      },
    });

    return {
      uploadId,
      rowsRead: rawRowsCount,
      rowsInserted: inserted,
      rowsSkipped: skipped,
      rowsInvalid: prepared.invalidRows,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await updateById({
      table: "call_record_uploads",
      id: uploadId,
      workspaceId,
      patch: {
        rows_inserted: inserted,
        rows_skipped: skipped,
        status: "failed",
        error_message: msg,
      },
    });
    throw err;
  }
}
