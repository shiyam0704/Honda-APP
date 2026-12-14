/**
 * Duplicate detection for lead-app uploads.
 *
 * An incoming row is never inserted twice. It is matched to an existing
 * enquiry by (1) Enquiry #, or (2) mobile (last 10 digits) + model interest.
 * Rows whose mobile already exists in Capture Leads or on an invoice are
 * flagged so they can be linked instead of counted as fresh demand.
 */
import { normMobile, normName } from "./lead-enquiries";

export interface ExistingEnquiry {
  id: string;
  enquiry_no: string;
  mobile_norm: string | null;
  mobile: string | null;
  model_name: string | null;
  enquiry_date: string | null;
  raw: unknown;
  /** Every other imported column, so an upload can be diffed against storage. */
  [key: string]: unknown;
}


export interface MatchableRow {
  enquiry_no: string;
  mobile_norm?: string | null;
  mobile?: string | null;
  model_name?: string | null;
}

export type MatchKind = "new" | "enquiry_no" | "mobile_model";

export interface Classified<T> {
  row: T;
  kind: MatchKind;
  existing: ExistingEnquiry | null;
  /** Matching internal lead / invoice, when this customer is already in sales. */
  salesLeadId: string | null;
  inSales: boolean;
}

/** `9876543210|activa6g` — null when there is no usable mobile. */
export function pairKey(mobile: string | null | undefined, model: string | null | undefined): string | null {
  const m = mobile ?? null;
  const digits = m && m.length === 10 ? m : normMobile(m);
  if (!digits) return null;
  return `${digits}|${normName(model)}`;
}

export interface ExistingIndex {
  byNo: Map<string, ExistingEnquiry>;
  byPair: Map<string, ExistingEnquiry>;
}

export function buildExistingIndex(rows: ExistingEnquiry[]): ExistingIndex {
  const byNo = new Map<string, ExistingEnquiry>();
  const byPair = new Map<string, ExistingEnquiry>();
  for (const r of rows) {
    byNo.set(r.enquiry_no, r);
    const key = pairKey(r.mobile_norm ?? r.mobile, r.model_name);
    if (key && !byPair.has(key)) byPair.set(key, r);
  }
  return { byNo, byPair };
}

export interface SalesIndex {
  /** mobile(10) -> internal lead id (null when only an invoice matched). */
  leads: Map<string, string>;
  invoices: Set<string>;
}

export function classifyRows<T extends MatchableRow>(
  rows: T[],
  index: ExistingIndex,
  sales?: SalesIndex,
): Classified<T>[] {
  // Rows already consumed inside this same file must not both write the same row.
  const usedIds = new Set<string>();
  const out: Classified<T>[] = [];

  for (const row of rows) {
    let existing = index.byNo.get(row.enquiry_no) ?? null;
    let kind: MatchKind = existing ? "enquiry_no" : "new";

    if (!existing) {
      const key = pairKey(row.mobile_norm ?? row.mobile, row.model_name);
      const hit = key ? index.byPair.get(key) : undefined;
      if (hit && !usedIds.has(hit.id)) {
        existing = hit;
        kind = "mobile_model";
      }
    }
    if (existing) usedIds.add(existing.id);

    const digits = normMobile(row.mobile_norm ?? row.mobile);
    const salesLeadId = digits ? (sales?.leads.get(digits) ?? null) : null;
    const inSales = !!salesLeadId || (!!digits && !!sales?.invoices.has(digits));

    out.push({ row, kind, existing, salesLeadId, inSales });
  }

  return out;
}

/** Drops null/undefined/empty values so a sparse file never wipes stored data. */
export function stripEmpty<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === null || v === undefined || v === "") continue;
    out[k] = v;
  }
  return out;
}

/** Keeps previously imported columns when the new file carries fewer of them. */
export function mergeRaw(prev: unknown, next: Record<string, unknown>): Record<string, unknown> {
  const base = prev && typeof prev === "object" && !Array.isArray(prev) ? (prev as Record<string, unknown>) : {};
  return { ...base, ...next };
}

/** Earlier of two ISO timestamps (either may be missing). */
export function earliestDate(a: string | null, b: string | null): string | null {
  if (!a) return b;
  if (!b) return a;
  return new Date(a).getTime() <= new Date(b).getTime() ? a : b;
}

/** Comparable form of a stored/incoming value: dates lose their time part,
 * text is trimmed and case-folded, so formatting noise is not a "change". */
function cmp(v: unknown): string | number | boolean | null {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number" || typeof v === "boolean") return v;
  const s = String(v).trim();
  if (!s) return null;
  // 2026-08-24 / 2026-08-24T00:00:00+00:00 -> 2026-08-24
  const iso = s.match(/^(\d{4}-\d{2}-\d{2})(?:[T ]|$)/);
  if (iso) return iso[1];
  return s.toLowerCase();
}

/**
 * Only the fields whose incoming value actually differs from what is stored.
 * Empty incoming values are skipped so a sparse file never wipes stored data.
 */
export function diffFields(
  existing: Record<string, unknown>,
  incoming: Record<string, unknown>,
  opts?: { allowZero?: string[] },
): Record<string, unknown> {
  const zeroOk = new Set(opts?.allowZero ?? []);
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(incoming)) {
    if (k === "id" || k === "raw" || k === "workspace_id" || k === "enquiry_no") continue;
    const empty = v === null || v === undefined || v === "";
    if (empty && !(zeroOk.has(k) && v !== undefined && v !== "")) continue;
    if (cmp(v) === cmp(existing[k])) continue;
    out[k] = v;
  }
  return out;
}
