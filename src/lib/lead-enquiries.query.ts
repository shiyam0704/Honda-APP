import { useCallback, useEffect, useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { countRows, pagedSelect, selectMany, unwrap } from "@/services/database";
import { useWorkspace } from "@/hooks/use-workspace";
import type { Scope } from "@/lib/scope";
import type { EnquiryRow } from "@/lib/lead-enquiries.types";
import {
  buildScopeCacheKey,
  invalidateModuleCache,
  isSanitizedLeadRow,
  purgeLegacyLeadLocalStorage,
  readMemoryLeadCache,
  readPersistentLeadCache,
  recordLeadVersionChecked,
  shouldCheckLeadVersion,
  writePersistentLeadCache,
  type LeadDatasetMeta,
} from "@/lib/smart-cache";

export const ENQUIRY_COLUMNS =
  "id, enquiry_no, customer_name, mobile, mobile_norm, sales_cycle, enquiry_date, quotation_date, booking_date, invoiced_date, division_name, dealer_id, location_id, dse_name, dse_code, dse_employee_id, sales_team, enquiry_source, classification, purchase_type, financier, model_name, model_variant, colour_name, reason_for_closure, follow_up_count, last_follow_up_date, next_follow_up_date, enquiry_status, enquiry_type, address_line1, address_line2, captured_lead_id";

interface LeadVersionProbe {
  version: string;
  lastUploadAt: string | null;
  lastUploadFile: string | null;
  lastUploadRows: number | null;
  lastRowUpdatedAt: string | null;
  totalCount: number;
}

// In-flight deduplication for version probes and full downloads across all dashboards
const inflightVersionProbes = new Map<string, Promise<LeadVersionProbe>>();
const inflightFullFetches = new Map<string, Promise<EnquiryRow[]>>();
// Session-only RAM cache for full PII rows (NEVER persisted to localStorage or IndexedDB)
const sessionFullRowsRam = new Map<string, { version: string; rows: EnquiryRow[] }>();

/** Clears session-only RAM Lead rows (called automatically on sign-out via clearLeadRamCache). */
export function clearLeadRamCache(): void {
  sessionFullRowsRam.clear();
  inflightVersionProbes.clear();
  inflightFullFetches.clear();
}

/**
 * Lightweight "has lead data changed?" probe:
 * 2 single-row reads + 1 HEAD count instead of downloading thousands of enquiries.
 * Deduplicated across simultaneous dashboard mounts.
 */
export async function probeLeadVersion(wsId: string): Promise<LeadVersionProbe> {
  const existing = inflightVersionProbes.get(wsId);
  if (existing) return existing;

  const p = (async (): Promise<LeadVersionProbe> => {
    const [imp, upd, cnt] = await Promise.all([
      selectMany<{
        created_at: string;
        file_name: string | null;
        rows_read: number | null;
      }>({
        table: "lead_enquiry_imports",
        columns: "created_at, file_name, rows_read",
        filters: [{ op: "eq", column: "workspace_id", value: wsId }],
        orderBy: { column: "created_at", ascending: false },
        limit: 1,
      }),
      selectMany<{ updated_at: string }>({
        table: "lead_enquiries",
        columns: "updated_at",
        filters: [{ op: "eq", column: "workspace_id", value: wsId }],
        orderBy: { column: "updated_at", ascending: false },
        limit: 1,
      }),
      countRows({
        table: "lead_enquiries",
        filters: [{ op: "eq", column: "workspace_id", value: wsId }],
      }),
    ]);

    const latestImp = imp.data?.[0];
    const lastUploadAt = latestImp?.created_at ?? null;
    const lastRowUpdatedAt = upd.data?.[0]?.updated_at ?? null;
    const totalCount = cnt.data ?? 0;
    const version = [lastUploadAt ?? "", lastRowUpdatedAt ?? "", totalCount].join("|");

    recordLeadVersionChecked(wsId);
    return {
      version,
      lastUploadAt,
      lastUploadFile: latestImp?.file_name ?? null,
      lastUploadRows: latestImp?.rows_read ?? null,
      lastRowUpdatedAt,
      totalCount,
    };
  })();

  inflightVersionProbes.set(wsId, p);
  try {
    return await p;
  } finally {
    inflightVersionProbes.delete(wsId);
  }
}

async function downloadAllEnquiriesDeduped(wsId: string): Promise<EnquiryRow[]> {
  const existing = inflightFullFetches.get(wsId);
  if (existing) return existing;

  const p = (async () => {
    const rows = unwrap(
      await pagedSelect<EnquiryRow>({
        table: "lead_enquiries",
        columns: ENQUIRY_COLUMNS,
        filters: [{ op: "eq", column: "workspace_id", value: wsId }],
        orderBy: { column: "id", ascending: true },
        label: "lead enquiries",
      }),
    );
    rows.sort((a, b) => (b.enquiry_date ?? "").localeCompare(a.enquiry_date ?? ""));
    return rows;
  })();

  inflightFullFetches.set(wsId, p);
  try {
    return await p;
  } finally {
    inflightFullFetches.delete(wsId);
  }
}

export interface LeadQueryPayload {
  rows: EnquiryRow[];
  meta: LeadDatasetMeta;
}

export interface FetchLeadOptions {
  userId?: string | null;
  scope?: Scope | null;
  /**
   * When false (analytics dashboards), reuses PII-stripped IndexedDB rows with ZERO full-table download
   * whenever the lightweight version matches.
   * When true (Lead Data table, Duration table, Lead drill-down), hydrates full rows into session RAM only.
   */
  includePii?: boolean;
  /** Force a fresh lightweight version check even within cooldown. */
  forceCheck?: boolean;
}

/**
 * Shared persistent Lead loader used by ALL Lead dashboards AND the Flow Dashboard.
 * - Reuses session RAM first, then PII-stripped IndexedDB cache.
 * - Never writes customer PII to localStorage or IndexedDB.
 * - Only downloads full rows when version changes (upload/edit/delete) or when a PII table needs them in RAM.
 */
export async function fetchSharedLeadEnquiries(
  wsId: string,
  opts: FetchLeadOptions = {},
): Promise<LeadQueryPayload> {
  purgeLegacyLeadLocalStorage();
  const cacheKey = buildScopeCacheKey({
    workspaceId: wsId,
    userId: opts.userId,
    scope: opts.scope,
  });

  const cached = await readPersistentLeadCache(cacheKey);
  const ram = sessionFullRowsRam.get(cacheKey);
  const needCheck = !cached || shouldCheckLeadVersion(wsId, opts.forceCheck);

  // Fast path: within cooldown and we already have a valid dataset for this mode
  if (!needCheck && cached) {
    if (!opts.includePii) {
      return {
        rows: ram && ram.version === cached.meta.version ? ram.rows : cached.rows,
        meta: cached.meta,
      };
    }
    if (ram && ram.version === cached.meta.version) {
      return {
        rows: ram.rows,
        meta: { ...cached.meta, piiStripped: false },
      };
    }
  }

  const probe = await probeLeadVersion(wsId);

  // Version unchanged! Reuse existing cache without downloading the full table
  if (cached && cached.meta.version === probe.version) {
    const refreshedMeta: LeadDatasetMeta = {
      ...cached.meta,
      lastUploadAt: probe.lastUploadAt,
      lastUploadFile: probe.lastUploadFile,
      lastUploadRows: probe.lastUploadRows,
      lastRowUpdatedAt: probe.lastRowUpdatedAt,
      totalCount: probe.totalCount,
      cachedAt: new Date().toISOString(),
    };
    if (!opts.includePii) {
      await writePersistentLeadCache({
        cacheKey,
        workspaceId: wsId,
        meta: { ...refreshedMeta, piiStripped: true },
        rows: cached.rows,
      });
      return {
        rows: ram && ram.version === probe.version ? ram.rows : cached.rows,
        meta: refreshedMeta,
      };
    }
    if (ram && ram.version === probe.version) {
      return {
        rows: ram.rows,
        meta: { ...refreshedMeta, piiStripped: false },
      };
    }
  }

  // Either version changed (new upload / edit / delete) OR full PII rows are required in RAM for the first time this session
  const fullRows = await downloadAllEnquiriesDeduped(wsId);
  const meta: LeadDatasetMeta = {
    version: probe.version,
    lastUploadAt: probe.lastUploadAt,
    lastUploadFile: probe.lastUploadFile,
    lastUploadRows: probe.lastUploadRows,
    lastRowUpdatedAt: probe.lastRowUpdatedAt,
    totalCount: fullRows.length,
    cachedAt: new Date().toISOString(),
    piiStripped: false,
  };

  sessionFullRowsRam.set(cacheKey, { version: probe.version, rows: fullRows });
  // Persist PII-stripped copy to IndexedDB (stripLeadPiiForPersistence runs inside writePersistentLeadCache)
  await writePersistentLeadCache({
    cacheKey,
    workspaceId: wsId,
    meta,
    rows: fullRows,
  });

  return { rows: fullRows, meta };
}

export interface UseLeadEnquiriesOptions {
  /** Set true on screens that display customer name / phone (e.g. Lead Data, Duration, Drill-down). Default false (zero full-table download on refresh!). */
  includePii?: boolean;
}

/**
 * Persistent, scope-isolated Lead Enquiries hook shared across Leads Dashboard,
 * Leads Executive, Leads Duration, Lead Data, My Dashboard, and Flow Dashboard.
 *
 * - Hydrates cached data immediately after browser refresh (zero spinner, never zeroes counts while syncing).
 * - Preserves valid cached data across page navigation and filter switches.
 * - Exposes `meta` (last upload time, last cache refresh, version) and `refreshNow()`.
 */
export function useLeadEnquiries(wsId: string | undefined, opts: UseLeadEnquiriesOptions = {}) {
  const { user, scope } = useWorkspace();
  const qc = useQueryClient();
  const includePii = opts.includePii ?? false;

  const cacheKey = wsId ? buildScopeCacheKey({ workspaceId: wsId, userId: user?.id, scope }) : "";

  // Hydrate IndexedDB asynchronously on cold browser refresh so dashboards paint in <50ms without spinners
  const [hydrated, setHydrated] = useState<LeadQueryPayload | undefined>(() => {
    if (!cacheKey) return undefined;
    const ram = sessionFullRowsRam.get(cacheKey);
    const mem = readMemoryLeadCache(cacheKey);
    if (ram && mem && ram.version === mem.meta.version) {
      return { rows: ram.rows, meta: { ...mem.meta, piiStripped: false } };
    }
    if (mem && !includePii) {
      return { rows: mem.rows, meta: mem.meta };
    }
    return undefined;
  });

  useEffect(() => {
    if (!cacheKey) return;
    let alive = true;
    const ram = sessionFullRowsRam.get(cacheKey);
    readPersistentLeadCache(cacheKey).then((disk) => {
      if (!alive || !disk) return;
      if (ram && ram.version === disk.meta.version) {
        setHydrated({ rows: ram.rows, meta: { ...disk.meta, piiStripped: false } });
      } else if (!includePii) {
        setHydrated({ rows: disk.rows, meta: disk.meta });
      }
    });
    return () => {
      alive = false;
    };
  }, [cacheKey, includePii]);

  const query = useQuery<LeadQueryPayload>({
    queryKey: ["lead-enquiries", wsId, cacheKey, includePii ? "full" : "analytics"],
    enabled: !!wsId,
    placeholderData: (prev) => prev ?? hydrated ?? keepPreviousData(prev),
    staleTime: Infinity, // Stays cached until explicit invalidation, upload, edit, or manual Refresh
    gcTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: () =>
      fetchSharedLeadEnquiries(wsId!, {
        userId: user?.id,
        scope,
        includePii,
      }),
  });

  const refreshNow = useCallback(async () => {
    if (!wsId) return;
    await invalidateModuleCache(qc, ["lead_enquiries", "follow_up_analytics"], wsId);
    await query.refetch();
  }, [wsId, qc, query]);

  const payload = query.data ?? hydrated;
  const rows = payload?.rows;
  const meta = payload?.meta ?? null;
  const hasSanitizedOnly = includePii && !!rows?.length && isSanitizedLeadRow(rows[0]);

  return {
    ...query,
    data: rows,
    meta,
    refreshNow,
    hasCachedData: !!payload,
    isRefreshing: query.isFetching && !!payload,
    hasSanitizedOnly,
  };
}
