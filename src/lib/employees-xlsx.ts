import * as XLSX from "xlsx";
import {
  extractSheetRowsSmartFromWorkbook,
  normalizeHeaderKey,
  readSheetRowsSmart,
  writeWorkbook,
  type ColumnMappingField,
  type ImportContext,
  type ImportError,
  type ImportResult,
  type ImportSkippedRow,
  type SmartSheetResult,
} from "@/components/app/ImportExportBar";
import {
  createDepartment,
  createEmployee,
  createEmployeesBatch,
  createLocation,
  listDepartments,
  listEmployees,
  listLocations,
  updateEmployee,
  type DbClient,
} from "@/services/database";
import { ROLES, ASSIGNABLE_ROLES } from "@/lib/roles";

export interface EmployeeExportRow extends Record<string, unknown> {
  Name: string;
  Email: string;
  Phone: string;
  Designation: string;
  Department: string;
  Dealer: string;
  Branch: string;
  Joined: string;
  Active: string;
  Role: string;
  "Login Password": string;
}

export const EMPLOYEE_COLUMNS: (keyof EmployeeExportRow)[] = [
  "Name", "Email", "Phone", "Designation", "Department", "Dealer", "Branch", "Joined", "Active",
  "Role", "Login Password",
];

export type EmployeeFieldKey =
  | "name"
  | "phone"
  | "email"
  | "designation"
  | "department"
  | "dealer"
  | "dealer_code"
  | "branch"
  | "branch_code"
  | "joined"
  | "active"
  | "role"
  | "password"
  | "code";

export const EMPLOYEE_MAPPING_FIELDS: readonly ColumnMappingField[] = [
  { key: "name", label: "Employee Name", required: true },
  { key: "phone", label: "Phone Number" },
  { key: "email", label: "Email Address" },
  { key: "designation", label: "Designation" },
  { key: "department", label: "Department" },
  { key: "dealer", label: "Dealer Name" },
  { key: "dealer_code", label: "Dealer Code" },
  { key: "branch", label: "Branch Name" },
  { key: "branch_code", label: "Branch Code" },
  { key: "joined", label: "Joining Date" },
  { key: "active", label: "Status / Active" },
  { key: "role", label: "Login Role" },
  { key: "password", label: "Login Password" },
  { key: "code", label: "Employee Code (ref only)" },
];

export const EMPLOYEE_PREFERRED_SHEETS = [
  "Employees",
  "Employee",
  "Executive",
  "Executives",
  "Staff",
  "Staff Directory",
  "Employee List",
];

/** Serial-number columns that are always ignored automatically (never used as employee IDs). */
const IGNORED_SERIAL_HEADERS = new Set(
  [
    "s no",
    "sno",
    "sl no",
    "slno",
    "sr no",
    "srno",
    "serial no",
    "serial number",
    "serial",
    "no",
    "row",
    "row no",
  ].map((h) => normalizeHeaderKey(h)),
);

/** Accepted column header aliases (normalized via normalizeHeaderKey). */
export const EMPLOYEE_HEADER_ALIASES: Record<EmployeeFieldKey, readonly string[]> = {
  name: [
    "name",
    "employee name",
    "executive name",
    "staff name",
    "full name",
    "employee full name",
    "emp name",
    "executive",
    "employee",
    "staff",
  ],
  phone: [
    "phone",
    "phone number",
    "phone no",
    "mobile",
    "mobile number",
    "mobile no",
    "contact number",
    "contact no",
    "contact",
    "telephone",
    "ph",
    "ph no",
    "whatsapp",
    "whatsapp no",
  ],
  code: [
    "employee code",
    "employee id",
    "staff code",
    "executive code",
    "emp code",
    "emp id",
    "code",
  ],
  email: ["email", "email id", "email address", "e mail", "work email", "mail", "mail id"],
  designation: ["designation", "job title", "title", "position", "role title"],
  department: ["department", "department name", "dept", "dept name"],
  dealer: ["dealer", "dealer name", "dealership", "dealership name"],
  dealer_code: ["dealer code", "dealership code"],
  branch: ["branch", "branch name", "location", "location name", "showroom", "showroom name"],
  branch_code: ["branch code", "location code"],
  joined: ["joined", "joining date", "joined date", "date of joining", "doj", "join date"],
  active: ["active", "status", "employment status", "is active"],
  role: ["role", "login role", "app role", "access role"],
  password: ["login password", "password", "initial password"],
};

export const EMPLOYEE_HEADER_ALIAS_GROUPS: string[][] = [
  [...EMPLOYEE_HEADER_ALIASES.name],
  [...EMPLOYEE_HEADER_ALIASES.phone],
  [...EMPLOYEE_HEADER_ALIASES.email],
  [...EMPLOYEE_HEADER_ALIASES.designation],
  [...EMPLOYEE_HEADER_ALIASES.department],
  [...EMPLOYEE_HEADER_ALIASES.dealer],
  [...EMPLOYEE_HEADER_ALIASES.dealer_code],
  [...EMPLOYEE_HEADER_ALIASES.branch],
  [...EMPLOYEE_HEADER_ALIASES.branch_code],
  [...EMPLOYEE_HEADER_ALIASES.joined],
  [...EMPLOYEE_HEADER_ALIASES.active],
  [...EMPLOYEE_HEADER_ALIASES.role],
  [...EMPLOYEE_HEADER_ALIASES.code],
];

const NORMALIZED_ALIAS_TO_FIELD = new Map<string, EmployeeFieldKey>();
for (const [field, aliases] of Object.entries(EMPLOYEE_HEADER_ALIASES) as [EmployeeFieldKey, readonly string[]][]) {
  for (const alias of aliases) {
    NORMALIZED_ALIAS_TO_FIELD.set(normalizeHeaderKey(alias), field);
  }
}

/**
 * Automatically maps an Excel header label to an EmployeeFieldKey or "ignore".
 * Serial number columns (S.NO, Sl No, Sr No, Serial Number, etc.) always map to "ignore".
 */
export function autoMapEmployeeColumn(header: string): EmployeeFieldKey | "ignore" {
  const norm = normalizeHeaderKey(header);
  if (!norm || IGNORED_SERIAL_HEADERS.has(norm)) return "ignore";
  return NORMALIZED_ALIAS_TO_FIELD.get(norm) ?? "ignore";
}

/** Accepted role spellings → app_role key. Admin cannot be granted via import. */
const ROLE_ALIASES = new Map<string, string>();
for (const r of ASSIGNABLE_ROLES) {
  ROLE_ALIASES.set(r.key.toLowerCase(), r.key);
  ROLE_ALIASES.set(r.label.toLowerCase(), r.key);
  ROLE_ALIASES.set(r.label.toLowerCase().replace(/\s+/g, ""), r.key);
}
export const ROLE_VALUE_HINT = ASSIGNABLE_ROLES.map((r) => r.label).join(" / ");

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface ExistingEmployeeRecord {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  designation?: string | null;
  department_id?: string | null;
  dealer_id?: string | null;
  location_id?: string | null;
  joined_at?: string | null;
  active?: boolean;
}

export interface EmployeeLocationLookup {
  id: string;
  name: string;
  code?: string | null;
  kind: "dealer" | "branch";
  parent_id: string | null;
}

interface Lookups {
  departments: { id: string; name: string }[];
  locations: EmployeeLocationLookup[];
}

export function exportEmployees(
  employees: {
    name: string; email: string | null; phone: string | null; designation: string | null;
    department_id: string | null; dealer_id: string | null; location_id: string | null;
    joined_at: string | null; active: boolean;
  }[],
  lookups: Lookups & { roleByEmail?: Map<string, string> },
) {
  const depName = new Map(lookups.departments.map((d) => [d.id, d.name.trim()]));
  const locName = new Map(lookups.locations.map((l) => [l.id, l.name.trim()]));
  const roleLabel = new Map(ROLES.map((r) => [r.key as string, r.label]));
  const rows: EmployeeExportRow[] = employees.map((e) => {
    const roleKey = e.email ? lookups.roleByEmail?.get(e.email.toLowerCase()) : undefined;
    return {
      Name: e.name,
      Email: e.email ?? "",
      Phone: e.phone ?? "",
      Designation: e.designation ?? "",
      Department: e.department_id ? depName.get(e.department_id) ?? "" : "",
      Dealer: e.dealer_id ? locName.get(e.dealer_id) ?? "" : "",
      Branch: e.location_id ? locName.get(e.location_id) ?? "" : "",
      Joined: e.joined_at ?? "",
      Active: e.active ? "Yes" : "No",
      Role: roleKey ? roleLabel.get(roleKey) ?? roleKey : "",
      "Login Password": "",
    };
  });
  writeWorkbook(
    `employees-${new Date().toISOString().slice(0, 10)}.xlsx`,
    [{ name: "Employees", rows, header: EMPLOYEE_COLUMNS as string[] }],
  );
}

export function downloadEmployeeTemplate() {
  const example: EmployeeExportRow = {
    Name: "Jane Doe",
    Email: "jane@example.com",
    Phone: "9876543210",
    Designation: "Sales Executive",
    Department: "Sales",
    Dealer: "Main Dealer",
    Branch: "Downtown Branch",
    Joined: "2024-01-15",
    Active: "Yes",
    Role: "Executive",
    "Login Password": "Welcome@123",
  };
  const guide: EmployeeExportRow = {
    Name: "(delete these two sample rows before importing)",
    Email: "",
    Phone: "",
    Designation: "",
    Department: "",
    Dealer: "",
    Branch: "",
    Joined: "",
    Active: "Yes / No",
    Role: ROLE_VALUE_HINT,
    "Login Password": "min 6 chars — required only for new logins",
  };
  writeWorkbook("employees-template.xlsx", [
    { name: "Employees", rows: [example, guide], header: EMPLOYEE_COLUMNS as string[] },
  ]);
}

function parseActiveValue(v: unknown): { provided: boolean; value: boolean; valid: boolean } {
  const s = String(v ?? "").trim().toLowerCase();
  if (!s) return { provided: false, value: true, valid: true };
  if (["yes", "y", "true", "1", "active", "enabled"].includes(s)) {
    return { provided: true, value: true, valid: true };
  }
  if (["no", "n", "false", "0", "inactive", "disabled"].includes(s)) {
    return { provided: true, value: false, valid: true };
  }
  return { provided: true, value: true, valid: false };
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function isValidYmd(year: number, month: number, day: number): boolean {
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
}

/**
 * Parses Excel serial dates, Date objects, YYYY-MM-DD, DD-MM-YYYY, DD/MM/YYYY,
 * DD.MM.YYYY, and human dates (e.g. "15 Jan 2024") without local-timezone day drift.
 */
export function normalizeEmployeeDate(v: unknown): string | null {
  if (v === null || v === undefined || v === "") return null;

  if (v instanceof Date && !Number.isNaN(v.getTime())) {
    return `${v.getFullYear()}-${pad2(v.getMonth() + 1)}-${pad2(v.getDate())}`;
  }

  if (typeof v === "number" && Number.isFinite(v) && v > 1 && v < 100000) {
    const parsed = XLSX.SSF.parse_date_code(v);
    if (parsed && isValidYmd(parsed.y, parsed.m, parsed.d)) {
      return `${parsed.y}-${pad2(parsed.m)}-${pad2(parsed.d)}`;
    }
    return null;
  }

  const s = String(v).trim();
  if (!s) return null;

  if (/^\d{4,5}(\.\d+)?$/.test(s)) {
    const num = Number(s);
    if (num > 1 && num < 100000) {
      const parsed = XLSX.SSF.parse_date_code(num);
      if (parsed && isValidYmd(parsed.y, parsed.m, parsed.d)) {
        return `${parsed.y}-${pad2(parsed.m)}-${pad2(parsed.d)}`;
      }
    }
  }

  const iso = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s].*)?$/);
  if (iso) {
    const [, y, m, d] = iso;
    const yn = Number(y), mn = Number(m), dn = Number(d);
    return isValidYmd(yn, mn, dn) ? `${yn}-${pad2(mn)}-${pad2(dn)}` : null;
  }

  const dmy = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
  if (dmy) {
    let a = Number(dmy[1]);
    let b = Number(dmy[2]);
    let y = Number(dmy[3]);
    if (y < 100) y += y >= 70 ? 1900 : 2000;
    if (b > 12 && a <= 12) {
      const tmp = a;
      a = b;
      b = tmp;
    }
    return isValidYmd(y, b, a) ? `${y}-${pad2(b)}-${pad2(a)}` : null;
  }

  const fallback = new Date(s);
  if (!Number.isNaN(fallback.getTime())) {
    const y = fallback.getFullYear();
    const m = fallback.getMonth() + 1;
    const d = fallback.getDate();
    return isValidYmd(y, m, d) ? `${y}-${pad2(m)}-${pad2(d)}` : null;
  }

  return null;
}

function normalizeTextCell(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "number") {
    if (!Number.isFinite(v)) return "";
    return Number.isInteger(v)
      ? String(v)
      : v.toLocaleString("en-US", { useGrouping: false, maximumFractionDigits: 0 });
  }
  return String(v).replace(/\u00A0/g, " ").trim();
}

/**
 * Normalizes phone numbers from Excel numeric or text cells:
 * - Prevents scientific notation (e.g. 9.87654E+09)
 * - Preserves leading zeros on text cells
 * - Trims whitespace and normalizes spaces/hyphens/country-code formatting
 */
export function normalizePhoneCell(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "number") {
    if (!Number.isFinite(v)) return "";
    return Math.round(v).toLocaleString("en-US", { useGrouping: false, maximumFractionDigits: 0 });
  }
  const trimmed = String(v).replace(/\u00A0/g, " ").trim();
  if (!trimmed) return "";

  // Handle Excel scientific notation exported as text (e.g. "9.87654321E+09")
  if (/^\d+(?:\.\d+)?e\+\d+$/i.test(trimmed)) {
    const num = Number(trimmed);
    if (Number.isFinite(num)) {
      return Math.round(num).toLocaleString("en-US", { useGrouping: false, maximumFractionDigits: 0 });
    }
  }
  // Remove trailing ".0" from integer phone numbers stringified as floats
  if (/^\d+\.0+$/.test(trimmed)) {
    return trimmed.replace(/\.0+$/, "");
  }
  return trimmed.replace(/\s+/g, " ");
}

/** Validates an optional phone number (allows +, spaces, hyphens, parentheses; 7–15 digits). */
export function validatePhoneNumber(phone: string): string | null {
  if (!phone) return null;
  if (!/^[+\d\s\-().]+$/.test(phone)) {
    return `Invalid phone number "${phone}" — only digits, spaces, hyphens, and + are allowed`;
  }
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 7 || digits.length > 15) {
    return `Invalid phone number "${phone}" — expected 7 to 15 digits`;
  }
  return null;
}

function phoneDigits(phone: string | null | undefined): string {
  return (phone ?? "").replace(/\D/g, "");
}

function normLookupKey(s: string | null | undefined): string {
  return (s ?? "").replace(/\u00A0/g, " ").trim().toLowerCase().replace(/\s+/g, " ");
}

/** Loose alphanumeric-and-space normalization for matching punctuation/hyphen/spacing variants safely. */
function normLooseLocationKey(s: string | null | undefined): string {
  return normLookupKey(s)
    .replace(/[._/\\–—-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeLocationCode(code: string): string {
  return code
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, "")
    .slice(0, 16);
}

/**
 * Priority-based workspace location matcher:
 * 1. Exact code match (case-insensitive, trimmed)
 * 2. Exact name match (case-sensitive / trimmed)
 * 3. Normalized name match (case-insensitive, collapsed spaces, punctuation/hyphen normalized)
 * 4. Combined "CODE - NAME" / "NAME (CODE)" format
 */
export function matchLocation(
  raw: string,
  candidates: readonly EmployeeLocationLookup[],
  codeHint?: string,
): EmployeeLocationLookup | null {
  const codeNeedle = normLookupKey(codeHint);
  const rawNeedle = normLookupKey(raw);
  const rawTrimmed = raw.replace(/\u00A0/g, " ").trim();

  // 1. Exact code match via explicit code hint
  if (codeNeedle) {
    const byHintCode = candidates.find((loc) => {
      const c = normLookupKey(loc.code);
      return c && c === codeNeedle;
    });
    if (byHintCode) return byHintCode;
  }

  if (!rawNeedle) return null;

  // 1b. Exact code match via primary value (e.g. "Dealer" column containing dealer code "TST-DLR")
  const byCode = candidates.find((loc) => {
    const c = normLookupKey(loc.code);
    return c && c === rawNeedle;
  });
  if (byCode) return byCode;

  // 2. Exact trimmed name match
  const byExactName = candidates.find((loc) => loc.name.replace(/\u00A0/g, " ").trim() === rawTrimmed);
  if (byExactName) return byExactName;

  // 3. Normalized name match (case-insensitive, collapsed whitespace)
  const byNormName = candidates.find((loc) => normLookupKey(loc.name) === rawNeedle);
  if (byNormName) return byNormName;

  // 3b. Loose formatting match (hyphens/dots/underscores/extra spaces)
  const looseNeedle = normLooseLocationKey(raw);
  if (looseNeedle) {
    const looseMatches = candidates.filter((loc) => normLooseLocationKey(loc.name) === looseNeedle);
    if (looseMatches.length === 1) return looseMatches[0];
  }

  // 4. Combined code + name format
  for (const loc of candidates) {
    const nameKey = normLookupKey(loc.name);
    const codeKey = normLookupKey(loc.code);
    if (codeKey && nameKey) {
      if (
        rawNeedle === `${codeKey} - ${nameKey}` ||
        rawNeedle === `${codeKey} — ${nameKey}` ||
        rawNeedle === `${nameKey} (${codeKey})` ||
        rawNeedle === `${codeKey} (${nameKey})`
      ) {
        return loc;
      }
    }
  }
  return null;
}

/**
 * Generates a readable, unique uppercase location code (max 16 chars) compatible with
 * public.locations.code (NOT NULL) and locations_workspace_code_unique.
 */
export function generateSuggestedLocationCode(
  name: string,
  usedCodes: Set<string>,
  parentCode?: string | null,
): string {
  const words = name
    .trim()
    .replace(/[^A-Za-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);

  let base = "";
  if (parentCode) {
    const pClean = normalizeLocationCode(parentCode).slice(0, 6);
    const tailWords = words.filter((w) => !/^(honda|motors|automobiles|auto|dealer|branch)$/i.test(w));
    const distinctWord = tailWords.length > 0 ? tailWords[tailWords.length - 1] : words[words.length - 1] ?? "BR";
    const suffix = distinctWord.replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 5) || "BR";
    base = normalizeLocationCode(`${pClean}-${suffix}`);
  } else if (words.length > 1) {
    base = normalizeLocationCode(words.map((w) => w[0]).join(""));
    if (base.length < 2) {
      base = normalizeLocationCode(words.join("").slice(0, 4));
    }
  } else if (words.length === 1) {
    base = normalizeLocationCode(words[0].slice(0, 4));
  }
  if (!base) base = parentCode ? `${normalizeLocationCode(parentCode).slice(0, 6)}-BR` : "DLR";

  if (!usedCodes.has(base)) {
    usedCodes.add(base);
    return base;
  }

  // Try extending suffix from the distinguishing word before appending digits
  if (parentCode && words.length > 0) {
    const pClean = normalizeLocationCode(parentCode).slice(0, 5);
    const lastWord = words[words.length - 1].replace(/[^A-Za-z0-9]/g, "").toUpperCase();
    for (let len = 4; len <= Math.min(lastWord.length, 9); len++) {
      const candidate = normalizeLocationCode(`${pClean}-${lastWord.slice(0, len)}`);
      if (candidate && !usedCodes.has(candidate)) {
        usedCodes.add(candidate);
        return candidate;
      }
    }
  }

  for (let n = 2; n < 1000; n++) {
    const suffix = String(n);
    const candidate = `${base.slice(0, 16 - suffix.length)}${suffix}`;
    if (!usedCodes.has(candidate)) {
      usedCodes.add(candidate);
      return candidate;
    }
  }
  const fallback = `LOC${Date.now().toString().slice(-6)}`;
  usedCodes.add(fallback);
  return fallback;
}

/** Resolves effective header -> EmployeeFieldKey mapping from explicit user mapping or auto-aliases. */
function resolveFieldColumnMap(
  headers: readonly string[],
  explicitColumnMap?: Record<string, string>,
): { fieldToHeaders: Map<EmployeeFieldKey, string[]>; duplicateFields: EmployeeFieldKey[] } {
  const fieldToHeaders = new Map<EmployeeFieldKey, string[]>();

  if (explicitColumnMap && Object.keys(explicitColumnMap).length > 0) {
    for (const h of headers) {
      const target = explicitColumnMap[h];
      if (!target || target === "ignore") continue;
      const key = target as EmployeeFieldKey;
      const list = fieldToHeaders.get(key) ?? [];
      list.push(h);
      fieldToHeaders.set(key, list);
    }
  } else {
    for (const h of headers) {
      const target = autoMapEmployeeColumn(h);
      if (target === "ignore") continue;
      if (!fieldToHeaders.has(target)) {
        fieldToHeaders.set(target, [h]);
      }
    }
  }

  const duplicateFields = Array.from(fieldToHeaders.entries())
    .filter(([, cols]) => cols.length > 1)
    .map(([field]) => field);

  return { fieldToHeaders, duplicateFields };
}

function getMappedCell(
  rawRow: Record<string, unknown>,
  fieldToHeaders: Map<EmployeeFieldKey, string[]>,
  field: EmployeeFieldKey,
): unknown {
  const cols = fieldToHeaders.get(field);
  if (!cols || cols.length === 0) return "";
  for (const col of cols) {
    const v = rawRow[col];
    if (v !== undefined && v !== null && String(v).trim() !== "") return v;
  }
  return "";
}

export interface PreparedEmployeeInsert {
  rowNumber: number;
  ref: string;
  payload: Record<string, unknown>;
}

export interface PreparedEmployeeUpdate {
  rowNumber: number;
  ref: string;
  id: string;
  patch: Record<string, unknown>;
}

export interface PreparedEmployeeLogin {
  rowNumber: number;
  email: string;
  role: string;
  password?: string;
  fullName: string;
  isNew: boolean;
}

export interface PreparedEmployeePlan {
  sheetName: string;
  headerRowNumber: number | null;
  totalRows: number;
  toInsert: PreparedEmployeeInsert[];
  toUpdate: PreparedEmployeeUpdate[];
  skippedRows: ImportSkippedRow[];
  errors: ImportError[];
  logins: PreparedEmployeeLogin[];
  statusMessage?: string;
}

/**
 * Pure, testable validation and row-mapping engine for employee imports.
 * Supports both automatic alias mapping and explicit user column mappings + defaults.
 * Every non-blank row resolves to exactly one outcome: insert, update, skip, or error.
 */
export function prepareEmployeeImport(
  parsed: SmartSheetResult,
  workspaceId: string,
  lookups: Lookups & {
    existing: ExistingEmployeeRecord[];
    memberRoleByEmail?: Map<string, string>;
    allowedRoles?: string[];
    canProvisionLogin?: boolean;
    columnMap?: Record<string, string>;
    defaults?: Record<string, string>;
  },
): PreparedEmployeePlan {
  const sheetName = parsed.sheetName ?? "Employees";
  const errors: ImportError[] = [];
  const skippedRows: ImportSkippedRow[] = [];
  const toInsert: PreparedEmployeeInsert[] = [];
  const toUpdate: PreparedEmployeeUpdate[] = [];
  const logins: PreparedEmployeeLogin[] = [];

  const { fieldToHeaders, duplicateFields } = resolveFieldColumnMap(parsed.headers, lookups.columnMap);

  if (duplicateFields.length > 0) {
    const labels = duplicateFields.map(
      (f) => EMPLOYEE_MAPPING_FIELDS.find((m) => m.key === f)?.label ?? f,
    );
    return {
      sheetName,
      headerRowNumber: parsed.headerRowNumber,
      totalRows: 0,
      toInsert,
      toUpdate,
      skippedRows,
      errors: [
        {
          rowNumber: parsed.headerRowNumber ?? 1,
          sheet: sheetName,
          field: labels.join(", "),
          error: `Duplicate column mapping for: ${labels.join(", ")}. Map each destination field only once.`,
        },
      ],
      logins,
      statusMessage: "Import failed. Conflicting column mappings.",
    };
  }

  if (!parsed.headerRowNumber || !fieldToHeaders.has("name")) {
    const foundHeaders = parsed.headers.length ? parsed.headers.join(", ") : "(none)";
    return {
      sheetName,
      headerRowNumber: parsed.headerRowNumber,
      totalRows: 0,
      toInsert,
      toUpdate,
      skippedRows,
      errors: [
        {
          rowNumber: parsed.headerRowNumber ?? 1,
          sheet: sheetName,
          field: "Name",
          error: `Missing required "Name" column header. Detected columns: ${foundHeaders}`,
        },
      ],
      logins,
      statusMessage: "Import failed. Missing required column headers.",
    };
  }

  if (parsed.rows.length === 0) {
    return {
      sheetName,
      headerRowNumber: parsed.headerRowNumber,
      totalRows: 0,
      toInsert,
      toUpdate,
      skippedRows,
      errors: [
        {
          rowNumber: 0,
          sheet: sheetName,
          error: "No employee data rows found below the header row.",
        },
      ],
      logins,
      statusMessage: "No employee data found.",
    };
  }

  const depByName = new Map(lookups.departments.map((d) => [normLookupKey(d.name), d]));
  const depById = new Map(lookups.departments.map((d) => [d.id, d]));
  const dealers = lookups.locations.filter((l) => l.kind === "dealer");
  const branches = lookups.locations.filter((l) => l.kind === "branch");
  const dealerById = new Map(dealers.map((d) => [d.id, d]));
  const branchById = new Map(branches.map((b) => [b.id, b]));

  // Validate optional default selections (never fabricate; use only verified workspace IDs)
  const defaultDepartmentId = lookups.defaults?.department_id && depById.has(lookups.defaults.department_id)
    ? lookups.defaults.department_id
    : null;
  const defaultBranch = lookups.defaults?.location_id ? branchById.get(lookups.defaults.location_id) ?? null : null;
  const defaultDealer = lookups.defaults?.dealer_id
    ? dealerById.get(lookups.defaults.dealer_id) ?? null
    : defaultBranch?.parent_id
      ? dealerById.get(defaultBranch.parent_id) ?? null
      : null;
  const defaultDealerId = defaultDealer?.id ?? null;
  const defaultBranchId =
    defaultBranch && (!defaultDealerId || defaultBranch.parent_id === defaultDealerId)
      ? defaultBranch.id
      : null;
  const defaultDesignation = (lookups.defaults?.designation ?? "").trim() || null;

  const existingByEmail = new Map<string, ExistingEmployeeRecord>();
  const existingByNamePhone = new Map<string, ExistingEmployeeRecord>();
  for (const e of lookups.existing) {
    if (e.email) existingByEmail.set(e.email.trim().toLowerCase(), e);
    existingByNamePhone.set(`${normLookupKey(e.name)}::${phoneDigits(e.phone)}`, e);
  }
  const memberRoleByEmail = lookups.memberRoleByEmail ?? new Map<string, string>();

  const seenEmails = new Set<string>();
  const seenNamePhone = new Set<string>();
  let totalRows = 0;

  for (const row of parsed.rows) {
    const { rowNumber, raw } = row;
    const empCode = normalizeTextCell(getMappedCell(raw, fieldToHeaders, "code"));
    const name = normalizeTextCell(getMappedCell(raw, fieldToHeaders, "name"));
    const email = normalizeTextCell(getMappedCell(raw, fieldToHeaders, "email"));
    const phone = normalizePhoneCell(getMappedCell(raw, fieldToHeaders, "phone"));

    // Skip template instruction row gracefully if user forgot to remove it
    if (/^\(delete these .*sample rows/i.test(name)) {
      totalRows++;
      skippedRows.push({
        rowNumber,
        sheet: sheetName,
        ref: name,
        reason: "Template guide row skipped automatically",
      });
      continue;
    }

    // If a row only contains a serial number (e.g. pre-numbered blank rows in Excel: S.NO = 11, name/phone empty),
    // skip it cleanly rather than throwing spurious errors on blank template rows.
    const anyMappedValue = Array.from(fieldToHeaders.keys()).some((field) => {
      const v = getMappedCell(raw, fieldToHeaders, field);
      return String(v ?? "").trim() !== "";
    });
    if (!anyMappedValue) continue;

    totalRows++;
    const ref = [empCode, name || email || phone].filter(Boolean).join(" · ") || `Row ${rowNumber}`;
    const fail = (field: string, error: string) =>
      errors.push({ rowNumber, sheet: sheetName, ref, field, error });

    if (!name) {
      fail("Name", "Name is required");
      continue;
    }

    const phoneErr = validatePhoneNumber(phone);
    if (phoneErr) {
      fail("Phone", phoneErr);
      continue;
    }

    const emailKey = email.toLowerCase();
    if (email && !EMAIL_RE.test(email)) {
      fail("Email", `Invalid email address "${email}"`);
      continue;
    }
    if (emailKey && seenEmails.has(emailKey)) {
      fail("Email", `Duplicate email "${email}" in this file`);
      continue;
    }

    const namePhoneKey = `${normLookupKey(name)}::${phoneDigits(phone)}`;
    if (!emailKey && seenNamePhone.has(namePhoneKey)) {
      fail("Name", `Duplicate employee "${name}"${phone ? ` (${phone})` : ""} in this file`);
      continue;
    }

    const depRaw = normalizeTextCell(getMappedCell(raw, fieldToHeaders, "department"));
    let departmentId: string | null = defaultDepartmentId;
    if (depRaw) {
      const d = depByName.get(normLookupKey(depRaw));
      if (!d) {
        fail("Department", `Department "${depRaw}" not found in this company`);
        continue;
      }
      departmentId = d.id;
    }

    const dealerRaw = normalizeTextCell(getMappedCell(raw, fieldToHeaders, "dealer"));
    const dealerCodeRaw = normalizeTextCell(getMappedCell(raw, fieldToHeaders, "dealer_code"));
    const branchRaw = normalizeTextCell(getMappedCell(raw, fieldToHeaders, "branch"));
    const branchCodeRaw = normalizeTextCell(getMappedCell(raw, fieldToHeaders, "branch_code"));
    const effectiveDealerInput = dealerRaw || dealerCodeRaw;
    const effectiveBranchInput = branchRaw || branchCodeRaw;
    let dealerId: string | null = defaultDealerId;
    let branchId: string | null = defaultBranchId;

    if (effectiveDealerInput) {
      const d = matchLocation(dealerRaw || dealerCodeRaw, dealers, dealerCodeRaw);
      if (!d) {
        fail("Dealer", `Dealer "${effectiveDealerInput}" not found in this company`);
        continue;
      }
      dealerId = d.id;
      if (branchId && branchById.get(branchId)?.parent_id !== dealerId) {
        branchId = null;
      }
    }
    if (effectiveBranchInput) {
      const scopedBranches = dealerId ? branches.filter((b) => b.parent_id === dealerId) : branches;
      let b = matchLocation(branchRaw || branchCodeRaw, scopedBranches, branchCodeRaw);
      if (!b && !dealerId) {
        b = matchLocation(branchRaw || branchCodeRaw, branches, branchCodeRaw);
      } else if (!b && dealerId) {
        const anyBranch = matchLocation(branchRaw || branchCodeRaw, branches, branchCodeRaw);
        if (anyBranch && anyBranch.parent_id !== dealerId) {
          fail("Branch", `Branch "${effectiveBranchInput}" does not belong to dealer "${effectiveDealerInput || (dealerById.get(dealerId)?.name ?? "")}"`);
          continue;
        }
      }
      if (!b) {
        fail("Branch", `Branch "${effectiveBranchInput}" not found in this company`);
        continue;
      }
      if (dealerId && b.parent_id !== dealerId) {
        fail("Branch", `Branch "${effectiveBranchInput}" does not belong to dealer "${effectiveDealerInput || (dealerById.get(dealerId)?.name ?? "")}"`);
        continue;
      }
      branchId = b.id;
      if (!dealerId) dealerId = b.parent_id;
    }

    const joinedRaw = getMappedCell(raw, fieldToHeaders, "joined");
    const joinedProvided = String(joinedRaw ?? "").trim() !== "";
    const joined = normalizeEmployeeDate(joinedRaw);
    if (joinedProvided && !joined) {
      fail("Joined", `Invalid date "${String(joinedRaw).trim()}". Use YYYY-MM-DD or DD-MM-YYYY.`);
      continue;
    }

    const activeParsed = parseActiveValue(getMappedCell(raw, fieldToHeaders, "active"));
    if (!activeParsed.valid) {
      fail("Active", `Invalid Active/Status value "${String(getMappedCell(raw, fieldToHeaders, "active")).trim()}". Use Yes or No.`);
      continue;
    }

    // ---- Login (role + password) — only when explicitly requested via Role column ----
    const roleRaw = normalizeTextCell(getMappedCell(raw, fieldToHeaders, "role"));
    const passwordRaw = normalizeTextCell(getMappedCell(raw, fieldToHeaders, "password"));
    let pendingLogin: PreparedEmployeeLogin | null = null;
    if (roleRaw) {
      const roleKey = ROLE_ALIASES.get(roleRaw.toLowerCase());
      if (!roleKey) {
        fail("Role", `Role "${roleRaw}" is not valid. Use one of: ${ROLE_VALUE_HINT}`);
        continue;
      }
      if (lookups.allowedRoles && !lookups.allowedRoles.includes(roleKey)) {
        fail("Role", `You can only assign roles below your own level — "${roleRaw}" is not allowed`);
        continue;
      }
      if (!emailKey) {
        fail("Email", "Email is required to create a login for this role");
        continue;
      }
      if (!lookups.canProvisionLogin) {
        fail("Role", "You do not have permission to create logins — remove the Role column value");
        continue;
      }
      const isNew = !memberRoleByEmail.has(emailKey);
      if (isNew && passwordRaw.length < 6) {
        fail("Login Password", "Login Password (min 6 chars) is required to create a new login");
        continue;
      }
      if (!isNew && passwordRaw.length > 0 && passwordRaw.length < 6) {
        fail("Login Password", "Login Password must be at least 6 characters, or leave it blank");
        continue;
      }
      if (isNew || memberRoleByEmail.get(emailKey) !== roleKey || passwordRaw.length >= 6) {
        pendingLogin = {
          rowNumber,
          email: emailKey,
          role: roleKey,
          password: passwordRaw || undefined,
          fullName: name,
          isNew,
        };
      }
    }

    if (emailKey) seenEmails.add(emailKey);
    seenNamePhone.add(namePhoneKey);
    if (pendingLogin) logins.push(pendingLogin);

    const designationRaw = normalizeTextCell(getMappedCell(raw, fieldToHeaders, "designation"));
    const designation = designationRaw || defaultDesignation;
    const existing =
      (emailKey ? existingByEmail.get(emailKey) : undefined) ??
      existingByNamePhone.get(namePhoneKey);

    if (existing) {
      // Preserve existing non-empty values when optional cells are omitted/blank
      const nextName = name;
      const nextEmail = email || existing.email || null;
      const nextPhone = phone || existing.phone || null;
      const nextDesignation = designationRaw || existing.designation || defaultDesignation || null;
      const nextDepartmentId = depRaw ? departmentId : (existing.department_id ?? defaultDepartmentId ?? null);
      const nextDealerId = dealerRaw || branchRaw ? dealerId : (existing.dealer_id ?? defaultDealerId ?? null);
      const nextBranchId = branchRaw ? branchId : (existing.location_id ?? defaultBranchId ?? null);
      const nextJoinedAt = joinedProvided ? joined : (existing.joined_at ?? null);
      const nextActive = activeParsed.provided ? activeParsed.value : (existing.active ?? true);

      const changed =
        nextName !== existing.name ||
        (nextEmail ?? null) !== (existing.email ?? null) ||
        (nextPhone ?? null) !== (existing.phone ?? null) ||
        (nextDesignation ?? null) !== (existing.designation ?? null) ||
        (nextDepartmentId ?? null) !== (existing.department_id ?? null) ||
        (nextDealerId ?? null) !== (existing.dealer_id ?? null) ||
        (nextBranchId ?? null) !== (existing.location_id ?? null) ||
        (nextJoinedAt ?? null) !== (existing.joined_at ?? null) ||
        nextActive !== (existing.active ?? true);

      if (!changed) {
        skippedRows.push({
          rowNumber,
          sheet: sheetName,
          ref,
          reason: "No changes — employee already exists with matching details",
        });
        continue;
      }

      toUpdate.push({
        rowNumber,
        ref,
        id: existing.id,
        patch: {
          name: nextName,
          email: nextEmail,
          phone: nextPhone,
          designation: nextDesignation,
          department_id: nextDepartmentId,
          dealer_id: nextDealerId,
          location_id: nextBranchId,
          joined_at: nextJoinedAt,
          active: nextActive,
        },
      });
    } else {
      toInsert.push({
        rowNumber,
        ref,
        payload: {
          workspace_id: workspaceId,
          name,
          email: email || null,
          phone: phone || null,
          designation: designation || null,
          department_id: departmentId,
          dealer_id: dealerId,
          location_id: branchId,
          joined_at: joined,
          active: activeParsed.value,
        },
      });
    }
  }

  if (totalRows === 0) {
    return {
      sheetName,
      headerRowNumber: parsed.headerRowNumber,
      totalRows: 0,
      toInsert,
      toUpdate,
      skippedRows,
      errors: [
        {
          rowNumber: 0,
          sheet: sheetName,
          error: "No employee data rows found below the header row.",
        },
      ],
      logins,
      statusMessage: "No employee data found.",
    };
  }

  return {
    sheetName,
    headerRowNumber: parsed.headerRowNumber,
    totalRows,
    toInsert,
    toUpdate,
    skippedRows,
    errors,
    logins,
  };
}

/** Convenience helper for testing against an in-memory XLSX workbook. */
export function parseEmployeesFromWorkbook(
  wb: XLSX.WorkBook,
  workspaceId: string,
  lookups: Lookups & {
    existing: ExistingEmployeeRecord[];
    memberRoleByEmail?: Map<string, string>;
    allowedRoles?: string[];
    canProvisionLogin?: boolean;
    explicitSheetName?: string;
    explicitHeaderRowNumber?: number | null;
    columnMap?: Record<string, string>;
    defaults?: Record<string, string>;
  },
): PreparedEmployeePlan {
  const parsed = extractSheetRowsSmartFromWorkbook(wb, {
    preferredSheetNames: EMPLOYEE_PREFERRED_SHEETS,
    explicitSheetName: lookups.explicitSheetName,
    explicitHeaderRowNumber: lookups.explicitHeaderRowNumber,
    headerAliases: EMPLOYEE_HEADER_ALIAS_GROUPS,
    raw: true,
  });
  return prepareEmployeeImport(parsed, workspaceId, lookups);
}

export interface EmployeeImportResult extends ImportResult {
  loginsCreated: number;
  loginsUpdated: number;
}

export async function importEmployees(
  file: File,
  workspaceId: string,
  lookups: Lookups & {
    existing: ExistingEmployeeRecord[];
    /** email (lowercase) → current app role, for members that already have a login */
    memberRoleByEmail?: Map<string, string>;
    /** Role keys the importing user may assign (roles below their own level). */
    allowedRoles?: string[];
    /** Present only when the current user may manage logins. */
    provisionLogin?: (args: { email: string; role: string; password?: string; fullName?: string }) => Promise<void>;
  },
  context?: ImportContext,
): Promise<EmployeeImportResult> {
  const parsed = await readSheetRowsSmart(file, {
    preferredSheetNames: EMPLOYEE_PREFERRED_SHEETS,
    explicitSheetName: context?.sheetName,
    explicitHeaderRowNumber: context?.headerRowNumber,
    headerAliases: EMPLOYEE_HEADER_ALIAS_GROUPS,
    raw: true,
  });

  // Fetch fresh workspace employees from Supabase so duplicate detection never relies on stale cache
  const freshExistingRes = await listEmployees<ExistingEmployeeRecord>(workspaceId, {
    columns: "id, name, email, phone, designation, department_id, dealer_id, location_id, joined_at, active",
  });
  const existingList = freshExistingRes.ok && freshExistingRes.data ? freshExistingRes.data : lookups.existing;

  const plan = prepareEmployeeImport(parsed, workspaceId, {
    ...lookups,
    existing: existingList,
    canProvisionLogin: Boolean(lookups.provisionLogin),
    columnMap: context?.columnMap,
    defaults: context?.defaults,
  });

  const errors = [...plan.errors];
  const skippedRows = [...plan.skippedRows];

  if (import.meta.env.DEV) {
    console.debug("[EmployeeImport] parsed", {
      fileName: file.name,
      fileType: file.type,
      fileSize: file.size,
      sheetNames: parsed.sheetNames,
      selectedSheet: parsed.sheetName,
      headerRowNumber: parsed.headerRowNumber,
      detectedHeaders: parsed.headers,
      totalRows: plan.totalRows,
      plannedInserts: plan.toInsert.length,
      plannedUpdates: plan.toUpdate.length,
      plannedSkips: skippedRows.length,
      validationErrors: errors.length,
    });
  }

  let inserted = 0;
  let updated = 0;
  const INSERT_CHUNK = 100;

  for (let start = 0; start < plan.toInsert.length; start += INSERT_CHUNK) {
    const slice = plan.toInsert.slice(start, start + INSERT_CHUNK);
    const res = await createEmployeesBatch(slice.map((item) => item.payload));
    if (res.ok && res.data && res.data.length === slice.length) {
      inserted += res.data.length;
    } else {
      for (const item of slice) {
        const singleRes = await createEmployee(item.payload);
        if (singleRes.ok && singleRes.data?.id) {
          inserted++;
        } else {
          errors.push({
            rowNumber: item.rowNumber,
            sheet: plan.sheetName,
            ref: item.ref,
            error: singleRes.error?.message ?? res.error?.message ?? "Failed to insert employee",
          });
        }
      }
    }
  }

  for (const item of plan.toUpdate) {
    const res = await updateEmployee(item.id, item.patch, undefined, workspaceId);
    if (res.ok && res.data?.id) {
      updated++;
    } else {
      errors.push({
        rowNumber: item.rowNumber,
        sheet: plan.sheetName,
        ref: item.ref,
        error: res.error?.message ?? "Failed to update employee",
      });
    }
  }

  let loginsCreated = 0;
  let loginsUpdated = 0;
  for (const l of plan.logins) {
    if (!lookups.provisionLogin) continue;
    try {
      await lookups.provisionLogin({
        email: l.email, role: l.role, password: l.password, fullName: l.fullName,
      });
      if (l.isNew) loginsCreated++;
      else loginsUpdated++;
    } catch (e) {
      errors.push({
        rowNumber: l.rowNumber,
        sheet: plan.sheetName,
        ref: l.email,
        field: "Login",
        error: `Login not set up: ${e instanceof Error ? e.message : "unknown error"}`,
      });
    }
  }

  if (import.meta.env.DEV) {
    console.debug("[EmployeeImport] completed", {
      totalRows: plan.totalRows,
      inserted,
      updated,
      skipped: skippedRows.length,
      errors: errors.length,
      loginsCreated,
      loginsUpdated,
    });
  }

  return {
    totalRows: plan.totalRows,
    inserted,
    updated,
    skipped: skippedRows.length,
    skippedRows,
    errors,
    statusMessage: plan.statusMessage,
    loginsCreated,
    loginsUpdated,
  };
}

// ============================================================================
// Interactive Employee Import Preview, Missing Masters Resolution & Execution
// ============================================================================

export type EmployeeMasterType = "dealer" | "branch" | "department";

export interface EmployeeManualMasterMappings {
  dealer: Record<string, string>;
  branch: Record<string, string>;
  department: Record<string, string>;
}

export function emptyEmployeeManualMappings(): EmployeeManualMasterMappings {
  return { dealer: {}, branch: {}, department: {} };
}

export interface EmployeeRowEdit {
  name?: string;
  email?: string;
  phone?: string;
  designation?: string;
  department?: string;
  dealer?: string;
  dealer_code?: string;
  branch?: string;
  branch_code?: string;
  joined?: string;
  active?: string;
  role?: string;
  password?: string;
}

export interface EmployeeMissingMaster {
  key: string;
  type: EmployeeMasterType;
  value: string;
  sourceCode?: string;
  suggestedCode?: string;
  parentKey?: string;
  parentLabel?: string;
  parentId?: string | null;
  affectedRows: number;
  cannotCreateReason?: string;
}

export type EmployeePreviewStatus =
  | "new"
  | "update"
  | "existing"
  | "duplicate"
  | "missing_master"
  | "invalid";

export interface EmployeeAutoResolvedField {
  field: "dealer" | "branch" | "department";
  label: string;
  reason: string;
}

export interface EmployeePreviewItem {
  rowNumber: number;
  ref: string;
  status: EmployeePreviewStatus;
  rawValues: EmployeeRowEdit & { code?: string };
  effectiveValues: EmployeeRowEdit & { code?: string };
  resolvedIds: {
    department_id: string | null;
    dealer_id: string | null;
    location_id: string | null;
  };
  resolvedLabels: {
    department: string;
    dealer: string;
    branch: string;
  };
  autoResolved: EmployeeAutoResolvedField[];
  missingRefs: Array<{
    type: EmployeeMasterType;
    key: string;
    value: string;
    parentLabel?: string;
  }>;
  invalidFields: string[];
  errorReason?: string;
  suggestedDealer?: { id: string; name: string; code?: string | null; reason: string };
  payload?: Record<string, unknown>;
  existingId?: string;
  patch?: Record<string, unknown>;
  pendingLogin?: PreparedEmployeeLogin | null;
}

export interface EmployeePreviewSummary {
  totalRows: number;
  uniqueEmployees: number;
  newCount: number;
  updateCount: number;
  existingCount: number;
  duplicateRows: number;
  missingMasterCount: number;
  invalidCount: number;
}

export interface PreparedEmployeePreview {
  sheetName: string;
  headerRowNumber: number | null;
  headers: string[];
  summary: EmployeePreviewSummary;
  missingMasters: EmployeeMissingMaster[];
  items: EmployeePreviewItem[];
  plan: PreparedEmployeePlan;
  fatalError?: string;
}

export function dealerMasterKey(raw: string, codeHint?: string): string {
  const k = normLookupKey(raw) || normLookupKey(codeHint);
  return `dealer:${k}`;
}

export function branchMasterKey(parentKeyOrId: string, raw: string, codeHint?: string): string {
  const k = normLookupKey(raw) || normLookupKey(codeHint);
  return `branch:${parentKeyOrId || "unassigned"}::${k}`;
}

export function departmentMasterKey(raw: string): string {
  return `department:${normLookupKey(raw)}`;
}

export async function parseEmployeeImportFile(
  file: File,
  opts?: { explicitSheetName?: string; explicitHeaderRowNumber?: number | null },
): Promise<SmartSheetResult> {
  return readSheetRowsSmart(file, {
    preferredSheetNames: EMPLOYEE_PREFERRED_SHEETS,
    explicitSheetName: opts?.explicitSheetName,
    explicitHeaderRowNumber: opts?.explicitHeaderRowNumber,
    headerAliases: EMPLOYEE_HEADER_ALIAS_GROUPS,
    raw: true,
  });
}

function findUniqueBranchByNameAcrossWorkspace(
  raw: string,
  codeHint: string,
  branches: readonly EmployeeLocationLookup[],
): { match: EmployeeLocationLookup | null; ambiguousMatches: EmployeeLocationLookup[] } {
  const codeNeedle = normLookupKey(codeHint);
  const rawNeedle = normLookupKey(raw);
  const looseNeedle = normLooseLocationKey(raw);
  const matches = branches.filter((b) => {
    const bc = normLookupKey(b.code);
    const bn = normLookupKey(b.name);
    if (codeNeedle && bc === codeNeedle) return true;
    if (rawNeedle && (bc === rawNeedle || bn === rawNeedle)) return true;
    if (looseNeedle && normLooseLocationKey(b.name) === looseNeedle) return true;
    return false;
  });
  if (matches.length === 1) return { match: matches[0], ambiguousMatches: [] };
  if (matches.length > 1) return { match: null, ambiguousMatches: matches };
  return { match: null, ambiguousMatches: [] };
}

/**
 * Builds an interactive preview for Employee Bulk Import, paralleling Product Bulk Import:
 * - Automatically resolves dealers, branches, and departments within the authenticated company
 * - Infers parent dealer from unique existing branch when dealer column is blank
 * - Collects deduplicated missing masters (Dealers, Branches, Departments) with unique suggested codes
 * - Surfaces row-level validation errors with original values preserved and inline edits supported
 */
export function prepareEmployeeImportPreview(
  parsed: SmartSheetResult,
  workspaceId: string,
  lookups: Lookups & {
    existing: ExistingEmployeeRecord[];
    memberRoleByEmail?: Map<string, string>;
    allowedRoles?: string[];
    canProvisionLogin?: boolean;
    columnMap?: Record<string, string>;
    defaults?: Record<string, string>;
    manualMappings?: EmployeeManualMasterMappings;
    rowEdits?: Record<number, EmployeeRowEdit>;
  },
): PreparedEmployeePreview {
  const sheetName = parsed.sheetName ?? "Employees";
  const manual = lookups.manualMappings ?? emptyEmployeeManualMappings();
  const rowEdits = lookups.rowEdits ?? {};
  const emptySummary: EmployeePreviewSummary = {
    totalRows: 0,
    uniqueEmployees: 0,
    newCount: 0,
    updateCount: 0,
    existingCount: 0,
    duplicateRows: 0,
    missingMasterCount: 0,
    invalidCount: 0,
  };

  const { fieldToHeaders, duplicateFields } = resolveFieldColumnMap(parsed.headers, lookups.columnMap);
  if (duplicateFields.length > 0) {
    const labels = duplicateFields.map(
      (f) => EMPLOYEE_MAPPING_FIELDS.find((m) => m.key === f)?.label ?? f,
    );
    const errMsg = `Duplicate column mapping for: ${labels.join(", ")}. Map each destination field only once.`;
    return {
      sheetName,
      headerRowNumber: parsed.headerRowNumber,
      headers: parsed.headers,
      summary: emptySummary,
      missingMasters: [],
      items: [],
      fatalError: errMsg,
      plan: {
        sheetName,
        headerRowNumber: parsed.headerRowNumber,
        totalRows: 0,
        toInsert: [],
        toUpdate: [],
        skippedRows: [],
        errors: [{ rowNumber: parsed.headerRowNumber ?? 1, sheet: sheetName, field: labels.join(", "), error: errMsg }],
        logins: [],
        statusMessage: errMsg,
      },
    };
  }

  if (!parsed.headerRowNumber || !fieldToHeaders.has("name")) {
    const foundHeaders = parsed.headers.length ? parsed.headers.join(", ") : "(none)";
    const errMsg = `Missing required "Name" column header. Detected columns: ${foundHeaders}`;
    return {
      sheetName,
      headerRowNumber: parsed.headerRowNumber,
      headers: parsed.headers,
      summary: emptySummary,
      missingMasters: [],
      items: [],
      fatalError: errMsg,
      plan: {
        sheetName,
        headerRowNumber: parsed.headerRowNumber,
        totalRows: 0,
        toInsert: [],
        toUpdate: [],
        skippedRows: [],
        errors: [{ rowNumber: parsed.headerRowNumber ?? 1, sheet: sheetName, field: "Name", error: errMsg }],
        logins: [],
        statusMessage: errMsg,
      },
    };
  }

  const depByName = new Map(lookups.departments.map((d) => [normLookupKey(d.name), d]));
  const depById = new Map(lookups.departments.map((d) => [d.id, d]));
  const dealers = lookups.locations.filter((l) => l.kind === "dealer");
  const branches = lookups.locations.filter((l) => l.kind === "branch");
  const dealerById = new Map(dealers.map((d) => [d.id, d]));
  const branchById = new Map(branches.map((b) => [b.id, b]));

  const defaultDepartmentId =
    lookups.defaults?.department_id && depById.has(lookups.defaults.department_id)
      ? lookups.defaults.department_id
      : null;
  const defaultBranch = lookups.defaults?.location_id ? branchById.get(lookups.defaults.location_id) ?? null : null;
  const defaultDealer = lookups.defaults?.dealer_id
    ? dealerById.get(lookups.defaults.dealer_id) ?? null
    : defaultBranch?.parent_id
      ? dealerById.get(defaultBranch.parent_id) ?? null
      : null;
  const defaultDealerId = defaultDealer?.id ?? null;
  const defaultBranchId =
    defaultBranch && (!defaultDealerId || defaultBranch.parent_id === defaultDealerId)
      ? defaultBranch.id
      : null;
  const defaultDesignation = (lookups.defaults?.designation ?? "").trim() || null;

  const existingByEmail = new Map<string, ExistingEmployeeRecord>();
  const existingByNamePhone = new Map<string, ExistingEmployeeRecord>();
  for (const e of lookups.existing) {
    if (e.email) existingByEmail.set(e.email.trim().toLowerCase(), e);
    existingByNamePhone.set(`${normLookupKey(e.name)}::${phoneDigits(e.phone)}`, e);
  }
  const memberRoleByEmail = lookups.memberRoleByEmail ?? new Map<string, string>();

  const usedCodes = new Set<string>(
    lookups.locations
      .map((l) => (l.code ? normalizeLocationCode(l.code) : ""))
      .filter(Boolean),
  );
  const missingMap = new Map<string, EmployeeMissingMaster>();
  const registerMissing = (entry: Omit<EmployeeMissingMaster, "affectedRows">) => {
    const existingMissing = missingMap.get(entry.key);
    if (existingMissing) {
      existingMissing.affectedRows++;
      if (!existingMissing.sourceCode && entry.sourceCode) existingMissing.sourceCode = entry.sourceCode;
      if (!existingMissing.parentId && entry.parentId) existingMissing.parentId = entry.parentId;
    } else {
      missingMap.set(entry.key, { ...entry, affectedRows: 1 });
    }
  };

  const seenEmails = new Set<string>();
  const seenNamePhone = new Set<string>();
  const items: EmployeePreviewItem[] = [];
  const toInsert: PreparedEmployeeInsert[] = [];
  const toUpdate: PreparedEmployeeUpdate[] = [];
  const skippedRows: ImportSkippedRow[] = [];
  const errors: ImportError[] = [];
  const logins: PreparedEmployeeLogin[] = [];

  for (const row of parsed.rows) {
    const { rowNumber, raw } = row;
    const rawValues: EmployeeRowEdit & { code?: string } = {
      code: normalizeTextCell(getMappedCell(raw, fieldToHeaders, "code")),
      name: normalizeTextCell(getMappedCell(raw, fieldToHeaders, "name")),
      email: normalizeTextCell(getMappedCell(raw, fieldToHeaders, "email")),
      phone: normalizePhoneCell(getMappedCell(raw, fieldToHeaders, "phone")),
      designation: normalizeTextCell(getMappedCell(raw, fieldToHeaders, "designation")),
      department: normalizeTextCell(getMappedCell(raw, fieldToHeaders, "department")),
      dealer: normalizeTextCell(getMappedCell(raw, fieldToHeaders, "dealer")),
      dealer_code: normalizeTextCell(getMappedCell(raw, fieldToHeaders, "dealer_code")),
      branch: normalizeTextCell(getMappedCell(raw, fieldToHeaders, "branch")),
      branch_code: normalizeTextCell(getMappedCell(raw, fieldToHeaders, "branch_code")),
      joined: (() => {
        const j = getMappedCell(raw, fieldToHeaders, "joined");
        const norm = normalizeEmployeeDate(j);
        return norm ?? normalizeTextCell(j);
      })(),
      active: normalizeTextCell(getMappedCell(raw, fieldToHeaders, "active")),
      role: normalizeTextCell(getMappedCell(raw, fieldToHeaders, "role")),
      password: normalizeTextCell(getMappedCell(raw, fieldToHeaders, "password")),
    };

    if (/^\(delete these .*sample rows/i.test(rawValues.name ?? "")) {
      skippedRows.push({
        rowNumber,
        sheet: sheetName,
        ref: rawValues.name ?? `Row ${rowNumber}`,
        reason: "Template guide row skipped automatically",
      });
      continue;
    }

    const edit = rowEdits[rowNumber];
    const anyMappedValue =
      Boolean(edit) ||
      Array.from(fieldToHeaders.keys()).some((field) => {
        const v = getMappedCell(raw, fieldToHeaders, field);
        return String(v ?? "").trim() !== "";
      });
    if (!anyMappedValue) continue;

    const effectiveValues: EmployeeRowEdit & { code?: string } = {
      ...rawValues,
      ...(edit ?? {}),
    };
    const name = normalizeTextCell(effectiveValues.name);
    const email = normalizeTextCell(effectiveValues.email);
    const phone = normalizePhoneCell(effectiveValues.phone);
    const empCode = normalizeTextCell(effectiveValues.code);
    const designationRaw = normalizeTextCell(effectiveValues.designation);
    const depRaw = normalizeTextCell(effectiveValues.department);
    const dealerRaw = normalizeTextCell(effectiveValues.dealer);
    const dealerCodeRaw = normalizeTextCell(effectiveValues.dealer_code);
    const branchRaw = normalizeTextCell(effectiveValues.branch);
    const branchCodeRaw = normalizeTextCell(effectiveValues.branch_code);
    const joinedRaw = effectiveValues.joined ?? "";
    const activeRaw = effectiveValues.active ?? "";
    const roleRaw = normalizeTextCell(effectiveValues.role);
    const passwordRaw = normalizeTextCell(effectiveValues.password);

    const ref = [empCode, name || email || phone].filter(Boolean).join(" · ") || `Row ${rowNumber}`;
    const invalidFields: string[] = [];
    const validationErrors: string[] = [];
    const autoResolved: EmployeeAutoResolvedField[] = [];
    const missingRefs: EmployeePreviewItem["missingRefs"] = [];
    let suggestedDealer: EmployeePreviewItem["suggestedDealer"] | undefined;

    if (!name) {
      invalidFields.push("Name");
      validationErrors.push("Name is required");
    }

    const phoneErr = validatePhoneNumber(phone);
    if (phoneErr) {
      invalidFields.push("Phone");
      validationErrors.push(phoneErr);
    }

    const emailKey = email.toLowerCase();
    if (email && !EMAIL_RE.test(email)) {
      invalidFields.push("Email");
      validationErrors.push(`Invalid email address "${email}"`);
    }

    const joinedProvided = String(joinedRaw).trim() !== "";
    const joined = normalizeEmployeeDate(joinedRaw);
    if (joinedProvided && !joined) {
      invalidFields.push("Joined");
      validationErrors.push(`Invalid date "${String(joinedRaw).trim()}". Use YYYY-MM-DD or DD-MM-YYYY.`);
    }

    const activeParsed = parseActiveValue(activeRaw);
    if (!activeParsed.valid) {
      invalidFields.push("Active");
      validationErrors.push(`Invalid Status/Active value "${activeRaw}". Use Yes or No.`);
    }

    let pendingLogin: PreparedEmployeeLogin | null = null;
    if (roleRaw) {
      const roleKey = ROLE_ALIASES.get(roleRaw.toLowerCase());
      if (!roleKey) {
        invalidFields.push("Role");
        validationErrors.push(`Role "${roleRaw}" is not valid. Use one of: ${ROLE_VALUE_HINT}`);
      } else if (lookups.allowedRoles && !lookups.allowedRoles.includes(roleKey)) {
        invalidFields.push("Role");
        validationErrors.push(`You can only assign roles below your own level — "${roleRaw}" is not allowed`);
      } else if (!emailKey) {
        invalidFields.push("Email");
        validationErrors.push("Email is required to create a login for this role");
      } else if (!lookups.canProvisionLogin) {
        invalidFields.push("Role");
        validationErrors.push("You do not have permission to create logins — remove the Role value");
      } else {
        const isNew = !memberRoleByEmail.has(emailKey);
        if (isNew && passwordRaw.length < 6) {
          invalidFields.push("Login Password");
          validationErrors.push("Login Password (min 6 chars) is required to create a new login");
        } else if (!isNew && passwordRaw.length > 0 && passwordRaw.length < 6) {
          invalidFields.push("Login Password");
          validationErrors.push("Login Password must be at least 6 characters, or leave it blank");
        } else if (isNew || memberRoleByEmail.get(emailKey) !== roleKey || passwordRaw.length >= 6) {
          pendingLogin = {
            rowNumber,
            email: emailKey,
            role: roleKey,
            password: passwordRaw || undefined,
            fullName: name,
            isNew,
          };
        }
      }
    }

    // ---- Master resolution: Department ----
    let departmentId: string | null = defaultDepartmentId;
    if (depRaw) {
      const depKey = departmentMasterKey(depRaw);
      const mappedDepId = manual.department[depKey];
      const depObj = (mappedDepId ? depById.get(mappedDepId) : null) ?? depByName.get(normLookupKey(depRaw)) ?? null;
      if (depObj) {
        departmentId = depObj.id;
      } else {
        missingRefs.push({ type: "department", key: depKey, value: depRaw });
        registerMissing({ key: depKey, type: "department", value: depRaw });
      }
    }

    // ---- Master resolution: Dealer & Branch ----
    const effectiveDealerInput = dealerRaw || dealerCodeRaw;
    const effectiveBranchInput = branchRaw || branchCodeRaw;
    let dealerId: string | null = defaultDealerId;
    let branchId: string | null = defaultBranchId;
    let unresolvedDealerKey: string | null = null;
    let unresolvedDealerLabel = effectiveDealerInput;

    if (effectiveDealerInput) {
      const dKey = dealerMasterKey(dealerRaw, dealerCodeRaw);
      const mappedDealerId = manual.dealer[dKey];
      const matchedDealer =
        (mappedDealerId ? dealerById.get(mappedDealerId) : null) ??
        matchLocation(dealerRaw || dealerCodeRaw, dealers, dealerCodeRaw);
      if (matchedDealer) {
        dealerId = matchedDealer.id;
        if (branchId && branchById.get(branchId)?.parent_id !== dealerId) {
          branchId = null;
        }
      } else {
        dealerId = null;
        branchId = null;
        unresolvedDealerKey = dKey;
        unresolvedDealerLabel = dealerRaw || dealerCodeRaw;
        const suggestedCode = dealerCodeRaw
          ? normalizeLocationCode(dealerCodeRaw)
          : undefined;
        missingRefs.push({ type: "dealer", key: dKey, value: unresolvedDealerLabel });
        registerMissing({
          key: dKey,
          type: "dealer",
          value: unresolvedDealerLabel,
          sourceCode: suggestedCode,
          suggestedCode: suggestedCode || undefined,
        });
      }
    }

    if (effectiveBranchInput) {
      const parentKeyForBranch = dealerId ?? unresolvedDealerKey ?? "unassigned";
      const bKey = branchMasterKey(parentKeyForBranch, branchRaw, branchCodeRaw);
      const mappedBranchId = manual.branch[bKey];
      const mappedBranch = mappedBranchId ? branchById.get(mappedBranchId) ?? null : null;

      if (mappedBranch && (!dealerId || mappedBranch.parent_id === dealerId)) {
        branchId = mappedBranch.id;
        if (!dealerId && mappedBranch.parent_id) {
          dealerId = mappedBranch.parent_id;
        }
      } else if (dealerId) {
        const scopedBranches = branches.filter((b) => b.parent_id === dealerId);
        const matchedBranch = matchLocation(branchRaw || branchCodeRaw, scopedBranches, branchCodeRaw);
        if (matchedBranch) {
          branchId = matchedBranch.id;
        } else {
          // Check if branch belongs to another dealer (hierarchy conflict, not a missing master)
          const otherBranch = matchLocation(branchRaw || branchCodeRaw, branches, branchCodeRaw);
          if (otherBranch && otherBranch.parent_id && otherBranch.parent_id !== dealerId) {
            const actualParent = dealerById.get(otherBranch.parent_id);
            invalidFields.push("Branch");
            validationErrors.push(
              `Branch "${effectiveBranchInput}" belongs to dealer "${actualParent?.name ?? "another dealer"}", not "${dealerById.get(dealerId)?.name ?? effectiveDealerInput}"`,
            );
            if (actualParent) {
              suggestedDealer = {
                id: actualParent.id,
                name: actualParent.name,
                code: actualParent.code,
                reason: `Branch "${otherBranch.name}" belongs to dealer "${actualParent.name}"`,
              };
            }
          } else {
            const parentDealer = dealerById.get(dealerId);
            const bSourceCode = branchCodeRaw ? normalizeLocationCode(branchCodeRaw) : undefined;
            missingRefs.push({
              type: "branch",
              key: bKey,
              value: branchRaw || branchCodeRaw,
              parentLabel: parentDealer?.name ?? unresolvedDealerLabel,
            });
            registerMissing({
              key: bKey,
              type: "branch",
              value: branchRaw || branchCodeRaw,
              sourceCode: bSourceCode,
              suggestedCode: bSourceCode || undefined,
              parentKey: dealerId,
              parentLabel: parentDealer?.name ?? unresolvedDealerLabel,
              parentId: dealerId,
            });
          }
        }
      } else if (unresolvedDealerKey) {
        // Parent dealer is also missing — register this branch under that missing dealer key
        const bSourceCode = branchCodeRaw ? normalizeLocationCode(branchCodeRaw) : undefined;
        missingRefs.push({
          type: "branch",
          key: bKey,
          value: branchRaw || branchCodeRaw,
          parentLabel: unresolvedDealerLabel,
        });
        registerMissing({
          key: bKey,
          type: "branch",
          value: branchRaw || branchCodeRaw,
          sourceCode: bSourceCode,
          suggestedCode: bSourceCode || undefined,
          parentKey: unresolvedDealerKey,
          parentLabel: unresolvedDealerLabel,
          parentId: null,
        });
      } else {
        // Dealer column blank — try automatic resolution via unique existing workspace branch!
        const { match: uniqueBranch, ambiguousMatches } = findUniqueBranchByNameAcrossWorkspace(
          branchRaw || branchCodeRaw,
          branchCodeRaw,
          branches,
        );
        if (uniqueBranch && uniqueBranch.parent_id) {
          branchId = uniqueBranch.id;
          dealerId = uniqueBranch.parent_id;
          const parentDealer = dealerById.get(uniqueBranch.parent_id);
          if (parentDealer) {
            autoResolved.push({
              field: "dealer",
              label: parentDealer.name,
              reason: `Derived from existing branch "${uniqueBranch.name}"`,
            });
          }
        } else if (ambiguousMatches.length > 1) {
          const parentNames = ambiguousMatches
            .map((b) => (b.parent_id ? dealerById.get(b.parent_id)?.name : null))
            .filter(Boolean);
          invalidFields.push("Dealer");
          validationErrors.push(
            `Branch "${effectiveBranchInput}" exists under multiple dealers (${parentNames.join(", ")}). Select a Dealer for this row.`,
          );
        } else {
          const bSourceCode = branchCodeRaw ? normalizeLocationCode(branchCodeRaw) : undefined;
          missingRefs.push({ type: "branch", key: bKey, value: branchRaw || branchCodeRaw });
          registerMissing({
            key: bKey,
            type: "branch",
            value: branchRaw || branchCodeRaw,
            sourceCode: bSourceCode,
            suggestedCode: bSourceCode || undefined,
            parentKey: "unassigned",
            parentId: null,
            cannotCreateReason: "Parent dealer is blank in Excel — map to an existing branch or choose a parent dealer",
          });
        }
      }
    }

    const resolvedLabels = {
      department: departmentId ? depById.get(departmentId)?.name ?? depRaw : depRaw,
      dealer: dealerId ? dealerById.get(dealerId)?.name ?? effectiveDealerInput : effectiveDealerInput,
      branch: branchId ? branchById.get(branchId)?.name ?? effectiveBranchInput : effectiveBranchInput,
    };

    // Duplicate detection within file (by email or name+phone)
    const namePhoneKey = `${normLookupKey(name)}::${phoneDigits(phone)}`;
    const isDuplicateInFile =
      (Boolean(emailKey) && seenEmails.has(emailKey)) ||
      (!emailKey && Boolean(name) && seenNamePhone.has(namePhoneKey));

    if (isDuplicateInFile) {
      const dupReason = emailKey && seenEmails.has(emailKey)
        ? `Duplicate email "${email}" in this file`
        : `Duplicate employee "${name}"${phone ? ` (${phone})` : ""} in this file`;
      skippedRows.push({ rowNumber, sheet: sheetName, ref, reason: dupReason });
      items.push({
        rowNumber,
        ref,
        status: "duplicate",
        rawValues,
        effectiveValues,
        resolvedIds: { department_id: departmentId, dealer_id: dealerId, location_id: branchId },
        resolvedLabels,
        autoResolved,
        missingRefs,
        invalidFields: [],
        errorReason: dupReason,
      });
      continue;
    }

    if (emailKey) seenEmails.add(emailKey);
    if (name) seenNamePhone.add(namePhoneKey);

    // Invalid row (validation error takes precedence)
    if (invalidFields.length > 0) {
      const errMsg = validationErrors.join("; ");
      errors.push({ rowNumber, sheet: sheetName, ref, field: invalidFields.join(", "), error: errMsg });
      items.push({
        rowNumber,
        ref,
        status: "invalid",
        rawValues,
        effectiveValues,
        resolvedIds: { department_id: departmentId, dealer_id: dealerId, location_id: branchId },
        resolvedLabels,
        autoResolved,
        missingRefs,
        invalidFields,
        errorReason: errMsg,
        suggestedDealer,
      });
      continue;
    }

    // Missing master row
    if (missingRefs.length > 0) {
      const missingMsg = missingRefs
        .map((m) => `${m.type === "dealer" ? "Dealer" : m.type === "branch" ? "Branch" : "Department"} "${m.value}" not found`)
        .join("; ");
      items.push({
        rowNumber,
        ref,
        status: "missing_master",
        rawValues,
        effectiveValues,
        resolvedIds: { department_id: departmentId, dealer_id: dealerId, location_id: branchId },
        resolvedLabels,
        autoResolved,
        missingRefs,
        invalidFields: [],
        errorReason: missingMsg,
      });
      continue;
    }

    // Ready valid row — classify as new, update, or existing (no change)
    if (pendingLogin) logins.push(pendingLogin);
    const designation = designationRaw || defaultDesignation;
    const existing =
      (emailKey ? existingByEmail.get(emailKey) : undefined) ??
      existingByNamePhone.get(namePhoneKey);

    if (existing) {
      const nextName = name;
      const nextEmail = email || existing.email || null;
      const nextPhone = phone || existing.phone || null;
      const nextDesignation = designationRaw || existing.designation || defaultDesignation || null;
      const nextDepartmentId = depRaw ? departmentId : (existing.department_id ?? defaultDepartmentId ?? null);
      const nextDealerId = effectiveDealerInput || effectiveBranchInput ? dealerId : (existing.dealer_id ?? defaultDealerId ?? null);
      const nextBranchId = effectiveBranchInput ? branchId : (existing.location_id ?? defaultBranchId ?? null);
      const nextJoinedAt = joinedProvided ? joined : (existing.joined_at ?? null);
      const nextActive = activeParsed.provided ? activeParsed.value : (existing.active ?? true);

      const changed =
        nextName !== existing.name ||
        (nextEmail ?? null) !== (existing.email ?? null) ||
        (nextPhone ?? null) !== (existing.phone ?? null) ||
        (nextDesignation ?? null) !== (existing.designation ?? null) ||
        (nextDepartmentId ?? null) !== (existing.department_id ?? null) ||
        (nextDealerId ?? null) !== (existing.dealer_id ?? null) ||
        (nextBranchId ?? null) !== (existing.location_id ?? null) ||
        (nextJoinedAt ?? null) !== (existing.joined_at ?? null) ||
        nextActive !== (existing.active ?? true);

      if (!changed) {
        skippedRows.push({
          rowNumber,
          sheet: sheetName,
          ref,
          reason: "Already exists with matching details",
        });
        items.push({
          rowNumber,
          ref,
          status: "existing",
          rawValues,
          effectiveValues,
          resolvedIds: { department_id: nextDepartmentId, dealer_id: nextDealerId, location_id: nextBranchId },
          resolvedLabels,
          autoResolved,
          missingRefs: [],
          invalidFields: [],
          existingId: existing.id,
          pendingLogin,
        });
        continue;
      }

      const patch = {
        name: nextName,
        email: nextEmail,
        phone: nextPhone,
        designation: nextDesignation,
        department_id: nextDepartmentId,
        dealer_id: nextDealerId,
        location_id: nextBranchId,
        joined_at: nextJoinedAt,
        active: nextActive,
      };
      toUpdate.push({ rowNumber, ref, id: existing.id, patch });
      items.push({
        rowNumber,
        ref,
        status: "update",
        rawValues,
        effectiveValues,
        resolvedIds: { department_id: nextDepartmentId, dealer_id: nextDealerId, location_id: nextBranchId },
        resolvedLabels,
        autoResolved,
        missingRefs: [],
        invalidFields: [],
        existingId: existing.id,
        patch,
        pendingLogin,
      });
    } else {
      const payload = {
        workspace_id: workspaceId,
        name,
        email: email || null,
        phone: phone || null,
        designation: designation || null,
        department_id: departmentId,
        dealer_id: dealerId,
        location_id: branchId,
        joined_at: joined,
        active: activeParsed.value,
      };
      toInsert.push({ rowNumber, ref, payload });
      items.push({
        rowNumber,
        ref,
        status: "new",
        rawValues,
        effectiveValues,
        resolvedIds: { department_id: departmentId, dealer_id: dealerId, location_id: branchId },
        resolvedLabels,
        autoResolved,
        missingRefs: [],
        invalidFields: [],
        payload,
        pendingLogin,
      });
    }
  }

  // Assign deterministic unique suggested codes to missing dealers first, then missing branches
  const missingList = Array.from(missingMap.values());
  const dealerSuggestedCodeByKey = new Map<string, string>();
  for (const d of dealers) {
    if (d.code) dealerSuggestedCodeByKey.set(d.id, normalizeLocationCode(d.code));
  }
  for (const m of missingList) {
    if (m.type === "dealer") {
      const code =
        m.sourceCode && !usedCodes.has(m.sourceCode)
          ? (usedCodes.add(m.sourceCode), m.sourceCode)
          : generateSuggestedLocationCode(m.value, usedCodes);
      m.suggestedCode = code;
      dealerSuggestedCodeByKey.set(m.key, code);
    }
  }
  for (const m of missingList) {
    if (m.type === "branch") {
      const pCode = m.parentKey ? dealerSuggestedCodeByKey.get(m.parentKey) ?? null : null;
      const code =
        m.sourceCode && !usedCodes.has(m.sourceCode)
          ? (usedCodes.add(m.sourceCode), m.sourceCode)
          : generateSuggestedLocationCode(m.value, usedCodes, pCode);
      m.suggestedCode = code;
    }
  }

  // Sort missing masters in dependency order: dealer -> branch -> department
  const typeOrder: Record<EmployeeMasterType, number> = { dealer: 0, branch: 1, department: 2 };
  missingList.sort(
    (a, b) => typeOrder[a.type] - typeOrder[b.type] || b.affectedRows - a.affectedRows || a.value.localeCompare(b.value),
  );

  const newCount = items.filter((i) => i.status === "new").length;
  const updateCount = items.filter((i) => i.status === "update").length;
  const existingCount = items.filter((i) => i.status === "existing").length;
  const duplicateRows = items.filter((i) => i.status === "duplicate").length;
  const missingMasterCount = items.filter((i) => i.status === "missing_master").length;
  const invalidCount = items.filter((i) => i.status === "invalid").length;

  const summary: EmployeePreviewSummary = {
    totalRows: items.length,
    uniqueEmployees: items.length - duplicateRows,
    newCount,
    updateCount,
    existingCount,
    duplicateRows,
    missingMasterCount,
    invalidCount,
  };

  return {
    sheetName,
    headerRowNumber: parsed.headerRowNumber,
    headers: parsed.headers,
    summary,
    missingMasters: missingList,
    items,
    plan: {
      sheetName,
      headerRowNumber: parsed.headerRowNumber,
      totalRows: items.length,
      toInsert,
      toUpdate,
      skippedRows,
      errors,
      logins,
    },
  };
}

export interface EmployeeMasterPlanItem {
  key: string;
  type: EmployeeMasterType;
  name: string;
  code?: string;
  parentKey?: string;
  parentLabel?: string;
  parentId?: string | null;
  affectedRows: number;
}

export interface EmployeeMasterResolutionPlan {
  dealersToCreate: EmployeeMasterPlanItem[];
  branchesToCreate: EmployeeMasterPlanItem[];
  departmentsToCreate: EmployeeMasterPlanItem[];
  blockedBranches: EmployeeMissingMaster[];
  codeConflicts: string[];
  totalToCreate: number;
  existingCounts: { dealers: number; branches: number; departments: number };
}

export function buildEmployeeMasterResolutionPlan(
  preview: PreparedEmployeePreview,
  locations: readonly EmployeeLocationLookup[],
  departments: readonly { id: string; name: string }[],
  customCodes?: Record<string, string>,
  customBranchParents?: Record<string, string>,
): EmployeeMasterResolutionPlan {
  const existingDealers = locations.filter((l) => l.kind === "dealer");
  const existingBranches = locations.filter((l) => l.kind === "branch");
  const existingByCode = new Map<string, EmployeeLocationLookup>();
  for (const l of locations) {
    const c = l.code ? normalizeLocationCode(l.code) : "";
    if (c) existingByCode.set(c, l);
  }
  const plannedCodes = new Map<string, string>(); // code -> label
  const codeConflicts: string[] = [];

  const dealersToCreate: EmployeeMasterPlanItem[] = [];
  const branchesToCreate: EmployeeMasterPlanItem[] = [];
  const departmentsToCreate: EmployeeMasterPlanItem[] = [];
  const blockedBranches: EmployeeMissingMaster[] = [];

  for (const m of preview.missingMasters) {
    if (m.type === "dealer") {
      const rawCode = customCodes?.[m.key] ?? m.suggestedCode ?? "";
      const code = normalizeLocationCode(rawCode);
      const alreadyExists = matchLocation(m.value, existingDealers, code);
      if (!alreadyExists) {
        if (!code) {
          codeConflicts.push(`Dealer "${m.value}" requires a location code`);
        } else if (existingByCode.has(code)) {
          codeConflicts.push(`Code "${code}" for dealer "${m.value}" is already used by "${existingByCode.get(code)?.name ?? "an existing location"}"`);
        } else if (plannedCodes.has(code)) {
          codeConflicts.push(`Duplicate code "${code}" used by both "${plannedCodes.get(code)}" and "${m.value}"`);
        } else {
          plannedCodes.set(code, m.value);
        }
      }
      dealersToCreate.push({
        key: m.key,
        type: "dealer",
        name: m.value,
        code,
        affectedRows: m.affectedRows,
      });
    } else if (m.type === "branch") {
      const overrideParentId = customBranchParents?.[m.key] || null;
      const matchedExistingParent = m.parentLabel
        ? matchLocation(m.parentLabel, existingDealers)
        : null;
      const effectiveParentId = m.parentId ?? overrideParentId ?? matchedExistingParent?.id ?? null;
      const hasPlannedParentDealer = Boolean(
        m.parentKey && m.parentKey.startsWith("dealer:") && preview.missingMasters.some((d) => d.key === m.parentKey),
      );
      if (!effectiveParentId && !hasPlannedParentDealer) {
        blockedBranches.push(m);
        continue;
      }
      const rawCode = customCodes?.[m.key] ?? m.suggestedCode ?? "";
      const code = normalizeLocationCode(rawCode);
      const scopedExistingBranches = effectiveParentId
        ? existingBranches.filter((b) => b.parent_id === effectiveParentId)
        : [];
      const alreadyExists = matchLocation(m.value, scopedExistingBranches, code);
      if (!alreadyExists) {
        if (!code) {
          codeConflicts.push(`Branch "${m.value}" requires a location code`);
        } else if (existingByCode.has(code)) {
          codeConflicts.push(`Code "${code}" for branch "${m.value}" is already used by "${existingByCode.get(code)?.name ?? "an existing location"}"`);
        } else if (plannedCodes.has(code)) {
          codeConflicts.push(`Duplicate code "${code}" used by both "${plannedCodes.get(code)}" and "${m.value}"`);
        } else {
          plannedCodes.set(code, m.value);
        }
      }
      branchesToCreate.push({
        key: m.key,
        type: "branch",
        name: m.value,
        code,
        parentKey: m.parentKey,
        parentLabel: m.parentLabel,
        parentId: effectiveParentId,
        affectedRows: m.affectedRows,
      });
    } else if (m.type === "department") {
      departmentsToCreate.push({
        key: m.key,
        type: "department",
        name: m.value,
        affectedRows: m.affectedRows,
      });
    }
  }

  return {
    dealersToCreate,
    branchesToCreate,
    departmentsToCreate,
    blockedBranches,
    codeConflicts,
    totalToCreate: dealersToCreate.length + branchesToCreate.length + departmentsToCreate.length,
    existingCounts: {
      dealers: locations.filter((l) => l.kind === "dealer").length,
      branches: locations.filter((l) => l.kind === "branch").length,
      departments: departments.length,
    },
  };
}

export interface EmployeeMasterResolutionResult {
  created: { dealers: number; branches: number; departments: number };
  reused: { dealers: number; branches: number; departments: number };
  failed: Array<{ type: EmployeeMasterType; name: string; error: string }>;
  refreshedLocations: EmployeeLocationLookup[];
  refreshedDepartments: { id: string; name: string }[];
}

/**
 * Safely creates or reuses all missing employee masters in strict dependency order:
 * 1. Dealers (public.locations kind='dealer')
 * 2. Branches (public.locations kind='branch', parent_id = dealer.id)
 * 3. Departments (public.departments)
 *
 * Idempotent: re-fetches live workspace records before each stage and handles concurrent
 * 23505 conflicts by re-querying and reusing the persisted record.
 */
export async function resolveEmployeeMissingMastersInOrder(args: {
  workspaceId: string;
  preview: PreparedEmployeePreview;
  locations: readonly EmployeeLocationLookup[];
  departments: readonly { id: string; name: string }[];
  customCodes?: Record<string, string>;
  customBranchParents?: Record<string, string>;
  canCreateLocations: boolean;
  canCreateDepartments: boolean;
  onStageProgress?: (stageLabel: string) => void;
  client?: DbClient;
}): Promise<EmployeeMasterResolutionResult> {
  const { workspaceId, preview, customCodes, customBranchParents, canCreateLocations, canCreateDepartments, onStageProgress, client } = args;
  const plan = buildEmployeeMasterResolutionPlan(
    preview,
    args.locations,
    args.departments,
    customCodes,
    customBranchParents,
  );

  const created = { dealers: 0, branches: 0, departments: 0 };
  const reused = { dealers: 0, branches: 0, departments: 0 };
  const failed: Array<{ type: EmployeeMasterType; name: string; error: string }> = [];

  if (plan.codeConflicts.length > 0) {
    return {
      created,
      reused,
      failed: plan.codeConflicts.map((c) => ({ type: "dealer", name: "Location Code", error: c })),
      refreshedLocations: [...args.locations],
      refreshedDepartments: [...args.departments],
    };
  }

  const fetchFreshLocations = async (): Promise<EmployeeLocationLookup[]> => {
    const res = await listLocations<EmployeeLocationLookup>(workspaceId, {
      columns: "id, name, code, kind, parent_id",
      client,
    });
    return res.ok && res.data ? res.data : [...args.locations];
  };

  const fetchFreshDepartments = async (): Promise<{ id: string; name: string }[]> => {
    const res = await listDepartments<{ id: string; name: string }>(workspaceId, "id, name", client);
    return res.ok && res.data ? res.data : [...args.departments];
  };

  let currentLocations = await fetchFreshLocations();
  let currentDepartments = await fetchFreshDepartments();
  const resolvedDealerIdByKey = new Map<string, string>();

  // Stage 1: Dealers
  if (plan.dealersToCreate.length > 0) {
    onStageProgress?.(`Resolving ${plan.dealersToCreate.length} dealer${plan.dealersToCreate.length === 1 ? "" : "s"}…`);
    if (!canCreateLocations) {
      for (const d of plan.dealersToCreate) {
        failed.push({ type: "dealer", name: d.name, error: "You do not have permission to create dealers (locations.manage required)." });
      }
    } else {
      for (const item of plan.dealersToCreate) {
        const existingDealers = currentLocations.filter((l) => l.kind === "dealer");
        const found = matchLocation(item.name, existingDealers, item.code);
        if (found) {
          resolvedDealerIdByKey.set(item.key, found.id);
          reused.dealers++;
          continue;
        }
        const code = normalizeLocationCode(item.code ?? "");
        const res = await createLocation(
          {
            workspace_id: workspaceId,
            kind: "dealer",
            parent_id: null,
            name: item.name.trim(),
            code,
            active: true,
          },
          client,
        );
        if (res.ok && res.data && typeof (res.data as { id?: string }).id === "string") {
          const newId = (res.data as { id: string }).id;
          resolvedDealerIdByKey.set(item.key, newId);
          currentLocations.push({ id: newId, name: item.name.trim(), code, kind: "dealer", parent_id: null });
          created.dealers++;
        } else if (res.error?.code === "23505") {
          currentLocations = await fetchFreshLocations();
          const retryMatch = matchLocation(
            item.name,
            currentLocations.filter((l) => l.kind === "dealer"),
            code,
          );
          if (retryMatch) {
            resolvedDealerIdByKey.set(item.key, retryMatch.id);
            reused.dealers++;
          } else {
            failed.push({ type: "dealer", name: item.name, error: res.error?.message ?? "Dealer code already exists in this company" });
          }
        } else {
          failed.push({ type: "dealer", name: item.name, error: res.error?.message ?? "Failed to create dealer" });
        }
      }
      currentLocations = await fetchFreshLocations();
    }
  }

  // Stage 2: Branches (depend on Dealers)
  if (plan.branchesToCreate.length > 0) {
    onStageProgress?.(`Resolving ${plan.branchesToCreate.length} branch${plan.branchesToCreate.length === 1 ? "" : "es"}…`);
    if (!canCreateLocations) {
      for (const b of plan.branchesToCreate) {
        failed.push({ type: "branch", name: b.name, error: "You do not have permission to create branches (locations.manage required)." });
      }
    } else {
      for (const item of plan.branchesToCreate) {
        const parentId =
          item.parentId ??
          (item.parentKey ? resolvedDealerIdByKey.get(item.parentKey) ?? null : null) ??
          (item.parentLabel
            ? matchLocation(item.parentLabel, currentLocations.filter((l) => l.kind === "dealer"))?.id ?? null
            : null);

        if (!parentId) {
          failed.push({
            type: "branch",
            name: item.name,
            error: `Parent dealer "${item.parentLabel ?? "(unassigned)"}" was not resolved`,
          });
          continue;
        }

        const scopedBranches = currentLocations.filter((l) => l.kind === "branch" && l.parent_id === parentId);
        const found = matchLocation(item.name, scopedBranches, item.code);
        if (found) {
          reused.branches++;
          continue;
        }

        const code = normalizeLocationCode(item.code ?? "");
        const res = await createLocation(
          {
            workspace_id: workspaceId,
            kind: "branch",
            parent_id: parentId,
            name: item.name.trim(),
            code,
            active: true,
          },
          client,
        );
        if (res.ok && res.data && typeof (res.data as { id?: string }).id === "string") {
          const newId = (res.data as { id: string }).id;
          currentLocations.push({ id: newId, name: item.name.trim(), code, kind: "branch", parent_id: parentId });
          created.branches++;
        } else if (res.error?.code === "23505") {
          currentLocations = await fetchFreshLocations();
          const retryMatch = matchLocation(
            item.name,
            currentLocations.filter((l) => l.kind === "branch" && l.parent_id === parentId),
            code,
          );
          if (retryMatch) {
            reused.branches++;
          } else {
            failed.push({ type: "branch", name: item.name, error: res.error?.message ?? "Branch code already exists in this company" });
          }
        } else {
          failed.push({ type: "branch", name: item.name, error: res.error?.message ?? "Failed to create branch" });
        }
      }
      currentLocations = await fetchFreshLocations();
    }
  }

  // Stage 3: Departments
  if (plan.departmentsToCreate.length > 0) {
    onStageProgress?.(`Resolving ${plan.departmentsToCreate.length} department${plan.departmentsToCreate.length === 1 ? "" : "s"}…`);
    if (!canCreateDepartments) {
      for (const dep of plan.departmentsToCreate) {
        failed.push({ type: "department", name: dep.name, error: "You do not have permission to create departments (departments.manage required)." });
      }
    } else {
      for (const item of plan.departmentsToCreate) {
        const found = currentDepartments.find((d) => normLookupKey(d.name) === normLookupKey(item.name));
        if (found) {
          reused.departments++;
          continue;
        }
        const res = await createDepartment(
          { workspace_id: workspaceId, name: item.name.trim() },
          client,
        );
        if (res.ok && res.data?.id) {
          currentDepartments.push({ id: res.data.id, name: item.name.trim() });
          created.departments++;
        } else if (res.error?.code === "23505") {
          currentDepartments = await fetchFreshDepartments();
          if (currentDepartments.some((d) => normLookupKey(d.name) === normLookupKey(item.name))) {
            reused.departments++;
          } else {
            failed.push({ type: "department", name: item.name, error: res.error?.message ?? "Department already exists" });
          }
        } else {
          failed.push({ type: "department", name: item.name, error: res.error?.message ?? "Failed to create department" });
        }
      }
      currentDepartments = await fetchFreshDepartments();
    }
  }

  return {
    created,
    reused,
    failed,
    refreshedLocations: currentLocations,
    refreshedDepartments: currentDepartments,
  };
}

export interface EmployeeExecutionResult {
  totalRows: number;
  inserted: number;
  updated: number;
  existing: number;
  skipped: number;
  failed: number;
  errors: ImportError[];
  loginsCreated: number;
  loginsUpdated: number;
}

/**
 * Executes a confirmed PreparedEmployeePreview against Supabase:
 * - Saves only valid ready rows (new inserts + changed updates)
 * - Re-checks fresh workspace employees to prevent duplicate inserts on re-import
 * - Awaits actual DB responses and reports accurate inserted/updated/existing/skipped/failed counts
 */
export async function executeEmployeeImportPlan(args: {
  workspaceId: string;
  preview: PreparedEmployeePreview;
  existing: readonly ExistingEmployeeRecord[];
  provisionLogin?: (args: { email: string; role: string; password?: string; fullName?: string }) => Promise<void>;
  client?: DbClient;
}): Promise<EmployeeExecutionResult> {
  const { workspaceId, preview, provisionLogin, client } = args;

  // Fresh duplicate guard from Supabase right before writing
  const freshRes = await listEmployees<ExistingEmployeeRecord>(workspaceId, {
    columns: "id, name, email, phone, designation, department_id, dealer_id, location_id, joined_at, active",
    client,
  });
  const liveExisting = freshRes.ok && freshRes.data ? freshRes.data : [...args.existing];
  const liveByEmail = new Map<string, ExistingEmployeeRecord>();
  const liveByNamePhone = new Map<string, ExistingEmployeeRecord>();
  for (const e of liveExisting) {
    if (e.email) liveByEmail.set(e.email.trim().toLowerCase(), e);
    liveByNamePhone.set(`${normLookupKey(e.name)}::${phoneDigits(e.phone)}`, e);
  }

  const toInsert: PreparedEmployeeInsert[] = [];
  const toUpdate: PreparedEmployeeUpdate[] = [...preview.plan.toUpdate];
  let existingCount = preview.summary.existingCount;

  for (const item of preview.plan.toInsert) {
    const emailKey = String(item.payload.email ?? "").trim().toLowerCase();
    const npKey = `${normLookupKey(String(item.payload.name ?? ""))}::${phoneDigits(String(item.payload.phone ?? ""))}`;
    const liveMatch = (emailKey ? liveByEmail.get(emailKey) : undefined) ?? liveByNamePhone.get(npKey);
    if (liveMatch) {
      // Already saved concurrently — do not insert a duplicate!
      existingCount++;
      continue;
    }
    toInsert.push(item);
  }

  const errors: ImportError[] = [];
  let inserted = 0;
  let updated = 0;
  const INSERT_CHUNK = 100;

  for (let start = 0; start < toInsert.length; start += INSERT_CHUNK) {
    const slice = toInsert.slice(start, start + INSERT_CHUNK);
    const res = await createEmployeesBatch(
      slice.map((s) => s.payload),
      client,
    );
    if (res.ok && res.data && res.data.length === slice.length) {
      inserted += res.data.length;
    } else {
      for (const item of slice) {
        const single = await createEmployee(item.payload, client);
        if (single.ok && single.data?.id) {
          inserted++;
        } else {
          errors.push({
            rowNumber: item.rowNumber,
            sheet: preview.sheetName,
            ref: item.ref,
            error: single.error?.message ?? res.error?.message ?? "Failed to insert employee",
          });
        }
      }
    }
  }

  for (const item of toUpdate) {
    const res = await updateEmployee(item.id, item.patch, client, workspaceId);
    if (res.ok && res.data?.id) {
      updated++;
    } else {
      errors.push({
        rowNumber: item.rowNumber,
        sheet: preview.sheetName,
        ref: item.ref,
        error: res.error?.message ?? "Failed to update employee",
      });
    }
  }

  let loginsCreated = 0;
  let loginsUpdated = 0;
  if (provisionLogin) {
    for (const l of preview.plan.logins) {
      try {
        await provisionLogin({
          email: l.email,
          role: l.role,
          password: l.password,
          fullName: l.fullName,
        });
        if (l.isNew) loginsCreated++;
        else loginsUpdated++;
      } catch (e) {
        errors.push({
          rowNumber: l.rowNumber,
          sheet: preview.sheetName,
          ref: l.email,
          field: "Login",
          error: `Login not set up: ${e instanceof Error ? e.message : "unknown error"}`,
        });
      }
    }
  }

  const skipped =
    preview.summary.duplicateRows +
    preview.summary.missingMasterCount +
    preview.summary.invalidCount;

  return {
    totalRows: preview.summary.totalRows,
    inserted,
    updated,
    existing: existingCount,
    skipped,
    failed: errors.length,
    errors,
    loginsCreated,
    loginsUpdated,
  };
}
