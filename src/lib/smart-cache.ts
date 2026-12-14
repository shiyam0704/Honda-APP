import { useEffect, useState } from "react";
import type { QueryClient } from "@tanstack/react-query";
import { effectiveScope, type Scope } from "@/lib/scope";
import type { EnquiryRow } from "@/lib/lead-enquiries.types";
import { clearAllProductImageCaches } from "@/lib/product-image-cache";
import { clearAllScopedPageState } from "@/hooks/use-page-state";
import { resetPrefetchedRoutes } from "@/lib/route-prefetch";

export const DEFAULT_BUSINESS_TZ = "Asia/Kolkata";

/* ── 1. Module Cache Policy Registry (Per-Module TTLs & Triggers) ─────────── */

export type CacheModuleKey =
  | "lead_enquiries"
  | "follow_up_analytics"
  | "bookings"
  | "allocations"
  | "invoices"
  | "insurances"
  | "registrations"
  | "physical_stock"
  | "full_fitting"
  | "in_transit"
  | "future_stock"
  | "historical_reports"
  | "product_master"
  | "employee_master"
  | "dealer_branch_master";

export interface ModuleCachePolicy {
  module: CacheModuleKey;
  label: string;
  staleTimeMs: number;
  gcTimeMs: number;
  persistent: boolean;
  triggerSummary: string;
  queryKeyPrefixes: readonly string[];
}

const MIN = 60_000;

export const MODULE_CACHE_POLICY: Record<CacheModuleKey, ModuleCachePolicy> = {
  lead_enquiries: {
    module: "lead_enquiries",
    label: "Lead Enquiries",
    staleTimeMs: Infinity, // Version-checked via lightweight metadata; stays valid until upload/edit/manual refresh
    gcTimeMs: Infinity,
    persistent: true,
    triggerSummary:
      "Successful upload, enquiry edit, follow-up update, status change, delete, or version bump",
    queryKeyPrefixes: ["lead-enquiries", "lead-enquiries-meta", "lead-enquiry-imports"],
  },
  follow_up_analytics: {
    module: "follow_up_analytics",
    label: "Follow-up Analytics",
    staleTimeMs: Infinity, // Derived from lead_enquiries + reactive business date (todayYmd)
    gcTimeMs: 60 * MIN,
    persistent: true,
    triggerSummary: "Lead update or application business date change (midnight rollover)",
    queryKeyPrefixes: ["flow-dash:lead-analytics", "lead-enquiries"],
  },
  bookings: {
    module: "bookings",
    label: "Booking",
    staleTimeMs: 2 * MIN,
    gcTimeMs: 15 * MIN,
    persistent: false,
    triggerSummary: "Booking creation, cancellation, or status update",
    queryKeyPrefixes: ["sales_bookings", "booking-counts", "pipeline-stages", "flow-dash"],
  },
  allocations: {
    module: "allocations",
    label: "Allocation",
    staleTimeMs: 2 * MIN,
    gcTimeMs: 15 * MIN,
    persistent: false,
    triggerSummary: "Allocation or vehicle fitting status update",
    queryKeyPrefixes: [
      "sales_allocations",
      "allocations-active",
      "allocation-counts",
      "pipeline-stages",
      "flow-dash",
    ],
  },
  invoices: {
    module: "invoices",
    label: "Invoice",
    staleTimeMs: 2 * MIN,
    gcTimeMs: 15 * MIN,
    persistent: false,
    triggerSummary: "Invoice creation, retail upload, or status update",
    queryKeyPrefixes: [
      "sales_invoices",
      "retail-recon-invoices",
      "lead-recon-invoices",
      "duration-invoices",
      "pipeline-stages",
      "flow-dash",
    ],
  },
  insurances: {
    module: "insurances",
    label: "Insurance",
    staleTimeMs: 15 * MIN,
    gcTimeMs: 60 * MIN,
    persistent: false,
    triggerSummary: "Insurance policy creation, upload, or status update",
    queryKeyPrefixes: [
      "sales_insurances",
      "insurance-invoices",
      "insurance-units",
      "invoice-insurances",
      "retail-insurances",
      "ins-recon-policies",
      "flow-dash",
    ],
  },
  registrations: {
    module: "registrations",
    label: "Registration",
    staleTimeMs: 15 * MIN,
    gcTimeMs: 60 * MIN,
    persistent: false,
    triggerSummary: "RTO registration creation, upload, or status update",
    queryKeyPrefixes: [
      "sales_registrations",
      "registration-invoices",
      "registration-units",
      "retail-registrations",
      "flow-dash",
    ],
  },
  physical_stock: {
    module: "physical_stock",
    label: "Physical Stock",
    staleTimeMs: 2 * MIN,
    gcTimeMs: 15 * MIN,
    persistent: false,
    triggerSummary: "Stock upload, transfer, audit, or vehicle status update",
    queryKeyPrefixes: [
      "vehicle_units",
      "vehicle_units-stock",
      "stocks",
      "stock-recon-units",
      "aged-units",
      "spot-units",
      "flow-dash",
    ],
  },
  full_fitting: {
    module: "full_fitting",
    label: "Full Fitting",
    staleTimeMs: 2 * MIN,
    gcTimeMs: 15 * MIN,
    persistent: false,
    triggerSummary: "Vehicle fitting status or allocation update",
    queryKeyPrefixes: ["vehicle_units", "vehicle_units-stock", "vehicle_unit", "flow-dash"],
  },
  in_transit: {
    module: "in_transit",
    label: "In Transit",
    staleTimeMs: 2 * MIN,
    gcTimeMs: 15 * MIN,
    persistent: false,
    triggerSummary: "Dispatch upload or stock receipt update",
    queryKeyPrefixes: ["vehicle_units", "vehicle_units-stock", "stocks", "flow-dash"],
  },
  future_stock: {
    module: "future_stock",
    label: "Future Stock",
    staleTimeMs: 5 * MIN,
    gcTimeMs: 30 * MIN,
    persistent: false,
    triggerSummary: "Load plan upload, expected arrival update, or stock receipt",
    queryKeyPrefixes: ["load_plans", "flow-dash"],
  },
  historical_reports: {
    module: "historical_reports",
    label: "Historical Reports",
    staleTimeMs: 15 * MIN,
    gcTimeMs: 60 * MIN,
    persistent: false,
    triggerSummary: "Historical data correction or monthly archive update",
    queryKeyPrefixes: ["sales-archive", "archive-mgmt", "flow-dash"],
  },
  product_master: {
    module: "product_master",
    label: "Product Master",
    staleTimeMs: 30 * MIN,
    gcTimeMs: 60 * MIN,
    persistent: false,
    triggerSummary: "Product, category, model, variant, or colour master update",
    queryKeyPrefixes: [
      "products",
      "categories",
      "categories-detailed",
      "vehicle_models",
      "vehicle_models_full",
      "vehicle_variants",
      "colour_groups",
      "colours",
      "flow-dash:masters",
    ],
  },
  employee_master: {
    module: "employee_master",
    label: "Employee Master",
    staleTimeMs: 30 * MIN,
    gcTimeMs: 60 * MIN,
    persistent: false,
    triggerSummary: "Employee creation, edit, or bulk import",
    queryKeyPrefixes: [
      "employees",
      "current-employee",
      "my-placement",
      "departments",
      "emp-lookups",
      "lead-employees",
      "flow-dash:masters",
    ],
  },
  dealer_branch_master: {
    module: "dealer_branch_master",
    label: "Dealer & Branch Master",
    staleTimeMs: 30 * MIN,
    gcTimeMs: 60 * MIN,
    persistent: false,
    triggerSummary: "Location master or user permission update",
    queryKeyPrefixes: [
      "locations",
      "locations-hierarchy",
      "operational_locations",
      "financiers",
      "hypothecations",
      "insurance_agencies",
      "lead-locations",
      "flow-dash:masters",
    ],
  },
};

/** Applies per-module staleTime / gcTime defaults to a TanStack QueryClient. */
export function applyModuleQueryDefaults(queryClient: QueryClient): void {
  const seen = new Set<string>();
  for (const policy of Object.values(MODULE_CACHE_POLICY)) {
    for (const prefix of policy.queryKeyPrefixes) {
      if (prefix === "flow-dash" || seen.has(prefix)) continue;
      seen.add(prefix);
      queryClient.setQueryDefaults([prefix], {
        staleTime: policy.staleTimeMs,
        gcTime: policy.gcTimeMs,
      });
    }
  }
  // Flow Dashboard raw dataset queries stay cached for 2 min (instant client-side filter switches!)
  queryClient.setQueryDefaults(["flow-dash", "raw"], {
    staleTime: 2 * MIN,
    gcTime: 15 * MIN,
  });
  queryClient.setQueryDefaults(["flow-dash", "masters"], {
    staleTime: 30 * MIN,
    gcTime: 60 * MIN,
  });
  queryClient.setQueryDefaults(["flow-dash", "future-plans"], {
    staleTime: 5 * MIN,
    gcTime: 30 * MIN,
  });
}

/**
 * Surgically invalidates all query keys belonging to one or more modules.
 * For `lead_enquiries`, also resets the version-check cooldown so fresh server data is pulled immediately.
 */
export async function invalidateModuleCache(
  queryClient: QueryClient,
  modules: CacheModuleKey | CacheModuleKey[],
  wsId?: string,
): Promise<void> {
  const list = Array.isArray(modules) ? modules : [modules];
  const prefixes = new Set<string>();
  for (const mod of list) {
    const policy = MODULE_CACHE_POLICY[mod];
    if (!policy) continue;
    for (const p of policy.queryKeyPrefixes) prefixes.add(p);
    if (mod === "lead_enquiries" || mod === "follow_up_analytics") {
      markLeadVersionDirty(wsId);
      prefixes.add("flow-dash");
    }
  }
  await Promise.all(
    Array.from(prefixes).map((prefix) =>
      queryClient.invalidateQueries({
        queryKey: wsId ? [prefix, wsId] : [prefix],
        exact: false,
      }),
    ),
  );
  // Also invalidate compound keys whose wsId is at a nested position (e.g. ["flow-dash", "raw", wsId])
  if (wsId && prefixes.has("flow-dash")) {
    await queryClient.invalidateQueries({ queryKey: ["flow-dash"], exact: false });
  }
  if (wsId && prefixes.has("lead-enquiries")) {
    await queryClient.invalidateQueries({ queryKey: ["lead-enquiries"], exact: false });
  }
}

/* ── 2. Scoped Security Key & One-Way Non-PII Mobile Token ────────────────── */

export interface CacheSecurityContext {
  workspaceId: string;
  userId?: string | null;
  scope?: Scope | null;
}

/**
 * Builds an isolated cache partition key combining Company (workspace), User ID,
 * and effective Dealer / Branch / Employee access scope.
 * Prevents cross-company, cross-dealer, or cross-user cache leakage.
 */
export function buildScopeCacheKey(ctx: CacheSecurityContext): string {
  const eff = effectiveScope(ctx.scope);
  return [
    ctx.workspaceId,
    ctx.userId || "anon",
    eff.level,
    eff.dealerId ?? "*",
    eff.branchId ?? "*",
    eff.employeeId ?? "*",
  ].join("|");
}

/**
 * Non-reversible 64-bit FNV-1a token for matching normalized mobile numbers in
 * aggregated retail reconciliation without storing raw phone numbers on disk.
 */
export function hashMobileToken(
  mobileNorm: string | null | undefined,
  workspaceId: string,
): string | null {
  const clean = (mobileNorm ?? "").trim();
  if (!clean) return null;
  if (clean.startsWith("h:")) return clean;
  const input = `${workspaceId}:${clean}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `h:${(h1 >>> 0).toString(16).padStart(8, "0")}${(h2 >>> 0).toString(16).padStart(8, "0")}`;
}

/** Strips personal customer information before persisting Lead analytics rows to browser storage. */
export function stripLeadPiiForPersistence(rows: EnquiryRow[], workspaceId: string): EnquiryRow[] {
  return rows.map((r) => ({
    ...r,
    customer_name: null,
    mobile: null,
    mobile_norm: hashMobileToken(r.mobile_norm, workspaceId),
    address_line1: null,
    address_line2: null,
  }));
}

export function isSanitizedLeadRow(row: EnquiryRow | undefined): boolean {
  if (!row) return false;
  return (
    row.customer_name === null &&
    row.mobile === null &&
    (row.mobile_norm === null || row.mobile_norm.startsWith("h:"))
  );
}

/* ── 3. Persistent IndexedDB Cache (PII-Stripped Lead Datasets + Summaries) ─ */

const IDB_NAME = "smart-honda-cache-v2";
const IDB_VERSION = 1;
const STORE_LEADS = "lead_datasets";
const STORE_SUMMARIES = "agg_summaries";
const LEGACY_LS_PREFIX = "lead-enquiries-cache:";

export interface LeadDatasetMeta {
  version: string;
  lastUploadAt: string | null;
  lastUploadFile: string | null;
  lastUploadRows: number | null;
  lastRowUpdatedAt: string | null;
  totalCount: number;
  cachedAt: string;
  /** True when the cached payload is PII-stripped (disk-safe analytics snapshot). */
  piiStripped: boolean;
}

export interface PersistedLeadDataset {
  cacheKey: string;
  workspaceId: string;
  meta: LeadDatasetMeta;
  rows: EnquiryRow[];
}

export interface PersistedSummaryEntry<T = unknown> {
  cacheKey: string;
  workspaceId: string;
  version: string;
  businessDate: string;
  savedAt: string;
  payload: T;
}

// In-memory mirrors for synchronous zero-latency reads & SSR/test compatibility
const memoryLeadCache = new Map<string, PersistedLeadDataset>();
const memorySummaryCache = new Map<string, PersistedSummaryEntry>();
const lastVersionCheckMs = new Map<string, number>();

export const VERSION_CHECK_COOLDOWN_MS = 5 * MIN;

export function markLeadVersionDirty(wsId?: string): void {
  if (!wsId) {
    lastVersionCheckMs.clear();
    return;
  }
  lastVersionCheckMs.delete(wsId);
}

export function shouldCheckLeadVersion(wsId: string, force = false): boolean {
  if (force) return true;
  const last = lastVersionCheckMs.get(wsId);
  if (last == null) return true;
  return Date.now() - last >= VERSION_CHECK_COOLDOWN_MS;
}

export function recordLeadVersionChecked(wsId: string): void {
  lastVersionCheckMs.set(wsId, Date.now());
}

/** Removes any legacy unscoped `lead-enquiries-cache:v1:*` keys from localStorage (which previously held PII). */
export function purgeLegacyLeadLocalStorage(): void {
  if (typeof window === "undefined") return;
  try {
    const toRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(LEGACY_LS_PREFIX)) toRemove.push(k);
    }
    for (const k of toRemove) window.localStorage.removeItem(k);
  } catch {
    // Ignore storage access restrictions
  }
}

let idbPromise: Promise<IDBDatabase | null> | null = null;

function openCacheDb(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || typeof window.indexedDB === "undefined") {
    return Promise.resolve(null);
  }
  if (idbPromise) return idbPromise;
  idbPromise = new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_LEADS)) {
          db.createObjectStore(STORE_LEADS, { keyPath: "cacheKey" });
        }
        if (!db.objectStoreNames.contains(STORE_SUMMARIES)) {
          db.createObjectStore(STORE_SUMMARIES, { keyPath: "cacheKey" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return idbPromise;
}

export function readMemoryLeadCache(cacheKey: string): PersistedLeadDataset | null {
  return memoryLeadCache.get(cacheKey) ?? null;
}

export async function readPersistentLeadCache(
  cacheKey: string,
): Promise<PersistedLeadDataset | null> {
  const mem = memoryLeadCache.get(cacheKey);
  if (mem) return mem;
  const db = await openCacheDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_LEADS, "readonly");
      const req = tx.objectStore(STORE_LEADS).get(cacheKey);
      req.onsuccess = () => {
        const val = (req.result as PersistedLeadDataset | undefined) ?? null;
        if (val) memoryLeadCache.set(cacheKey, val);
        resolve(val);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function writePersistentLeadCache(entry: PersistedLeadDataset): Promise<void> {
  // Always persist PII-stripped rows to IndexedDB; keep sanitized mirror in memoryLeadCache
  const sanitizedRows = entry.meta.piiStripped
    ? entry.rows
    : stripLeadPiiForPersistence(entry.rows, entry.workspaceId);
  const diskEntry: PersistedLeadDataset = {
    cacheKey: entry.cacheKey,
    workspaceId: entry.workspaceId,
    meta: { ...entry.meta, piiStripped: true },
    rows: sanitizedRows,
  };
  memoryLeadCache.set(entry.cacheKey, diskEntry);
  purgeLegacyLeadLocalStorage();

  const db = await openCacheDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_LEADS, "readwrite");
      tx.objectStore(STORE_LEADS).put(diskEntry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function readPersistentSummary<T>(
  cacheKey: string,
  expectedVersion: string,
  expectedBusinessDate: string,
): Promise<T | null> {
  const mem = memorySummaryCache.get(cacheKey);
  if (mem && mem.version === expectedVersion && mem.businessDate === expectedBusinessDate) {
    return mem.payload as T;
  }
  const db = await openCacheDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_SUMMARIES, "readonly");
      const req = tx.objectStore(STORE_SUMMARIES).get(cacheKey);
      req.onsuccess = () => {
        const val = req.result as PersistedSummaryEntry<T> | undefined;
        if (val && val.version === expectedVersion && val.businessDate === expectedBusinessDate) {
          memorySummaryCache.set(cacheKey, val);
          resolve(val.payload);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function writePersistentSummary<T>(entry: PersistedSummaryEntry<T>): Promise<void> {
  memorySummaryCache.set(entry.cacheKey, entry);
  const db = await openCacheDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_SUMMARIES, "readwrite");
      tx.objectStore(STORE_SUMMARIES).put(entry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

/**
 * Clears all locally persisted Smart Honda caches (IndexedDB + legacy localStorage + in-memory mirrors).
 * MUST be invoked on sign-out, auth identity change, or permission downgrade.
 */
export async function clearAllSmartCaches(): Promise<void> {
  memoryLeadCache.clear();
  memorySummaryCache.clear();
  lastVersionCheckMs.clear();
  purgeLegacyLeadLocalStorage();
  clearAllScopedPageState();
  resetPrefetchedRoutes();
  await clearAllProductImageCaches();

  const db = await openCacheDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction([STORE_LEADS, STORE_SUMMARIES], "readwrite");
      tx.objectStore(STORE_LEADS).clear();
      tx.objectStore(STORE_SUMMARIES).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

/* ── 4. Reactive Business Date Hook (Midnight Rollover Recalculation) ─────── */

export function currentBusinessDateYmd(
  timeZone: string | null | undefined = DEFAULT_BUSINESS_TZ,
  now = new Date(),
): string {
  const tz = timeZone || DEFAULT_BUSINESS_TZ;
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(now);
    const y = parts.find((p) => p.type === "year")?.value;
    const m = parts.find((p) => p.type === "month")?.value;
    const d = parts.find((p) => p.type === "day")?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // Fallback to local ISO date
  }
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Tracks the current calendar date (`YYYY-MM-DD`) in the company's configured business timezone.
 * Automatically updates across midnight or when returning to an open browser tab, forcing
 * time-dependent metrics (Overdue Follow-ups, Due Today, Not Touched 7+ Days) to recalculate
 * even when the underlying Lead dataset remains cached.
 */
export function useBusinessDate(timeZone: string | null | undefined = DEFAULT_BUSINESS_TZ): string {
  const [today, setToday] = useState(() => currentBusinessDateYmd(timeZone));

  useEffect(() => {
    const refresh = () => {
      const next = currentBusinessDateYmd(timeZone);
      setToday((prev) => (prev === next ? prev : next));
    };
    refresh();
    const timer = window.setInterval(refresh, 60_000);
    const onVis = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [timeZone]);

  return today;
}
