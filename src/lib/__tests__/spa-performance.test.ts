import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import {
  applyModuleQueryDefaults,
  MODULE_CACHE_POLICY,
} from "@/lib/smart-cache";
import {
  prefetchRoutePath,
  resetPrefetchedRoutes,
  shouldPrefetchOnConnection,
} from "@/lib/route-prefetch";
import {
  buildPageStateKey,
  clearAllScopedPageState,
  readScopedPageState,
  writeScopedPageState,
} from "@/hooks/use-page-state";

describe("SPA navigation & performance optimisations", () => {
  beforeEach(() => {
    resetPrefetchedRoutes();
    clearAllScopedPageState();
  });

  afterEach(() => {
    resetPrefetchedRoutes();
    clearAllScopedPageState();
  });

  it("respects saveData and slow 2G connections before prefetching routes", () => {
    expect(shouldPrefetchOnConnection({ connection: { saveData: true, effectiveType: "4g" } })).toBe(false);
    expect(shouldPrefetchOnConnection({ connection: { saveData: false, effectiveType: "2g" } })).toBe(false);
    expect(shouldPrefetchOnConnection({ connection: { saveData: false, effectiveType: "slow-2g" } })).toBe(false);
    expect(shouldPrefetchOnConnection({ connection: { saveData: false, effectiveType: "4g" } })).toBe(true);
    expect(shouldPrefetchOnConnection({ connection: undefined })).toBe(true);
  });

  it("deduplicates route preloads per session and allows reset on logout", () => {
    const preloadRoute = vi.fn().mockResolvedValue(undefined);
    const fakeRouter = { preloadRoute } as unknown as Parameters<typeof prefetchRoutePath>[0];

    prefetchRoutePath(fakeRouter, "/c/honda/products");
    prefetchRoutePath(fakeRouter, "/c/honda/products");
    expect(preloadRoute).toHaveBeenCalledTimes(1);

    resetPrefetchedRoutes();
    prefetchRoutePath(fakeRouter, "/c/honda/products");
    expect(preloadRoute).toHaveBeenCalledTimes(2);
  });

  it("configures 30-minute master cache defaults for locations, employees, categories, and settings masters", () => {
    const qc = new QueryClient();
    applyModuleQueryDefaults(qc);

    expect(MODULE_CACHE_POLICY.product_master.queryKeyPrefixes).toContain("categories");
    expect(MODULE_CACHE_POLICY.product_master.queryKeyPrefixes).toContain("categories-detailed");
    expect(MODULE_CACHE_POLICY.employee_master.queryKeyPrefixes).toContain("current-employee");
    expect(MODULE_CACHE_POLICY.employee_master.queryKeyPrefixes).toContain("departments");
    expect(MODULE_CACHE_POLICY.dealer_branch_master.queryKeyPrefixes).toContain("locations-hierarchy");
    expect(MODULE_CACHE_POLICY.dealer_branch_master.queryKeyPrefixes).toContain("financiers");

    expect(qc.getQueryDefaults(["locations-hierarchy"]).staleTime).toBe(30 * 60_000);
    expect(qc.getQueryDefaults(["current-employee"]).staleTime).toBe(30 * 60_000);
    expect(qc.getQueryDefaults(["categories"]).staleTime).toBe(30 * 60_000);
  });

  it("isolates saved page state by workspace + user and clears all state on logout", () => {
    const kA = buildPageStateKey("ws-honda", "user-1", "products-details");
    const kB = buildPageStateKey("ws-honda", "user-2", "products-details");
    const kOtherWs = buildPageStateKey("ws-other", "user-1", "products-details");

    expect(kA).not.toBe(kB);
    expect(kA).not.toBe(kOtherWs);
    expect(buildPageStateKey(undefined, "user-1", "products-details")).toBeNull();

    writeScopedPageState(kA, { q: "activa", view: "table" });
    expect(readScopedPageState<{ q: string; view: string }>(kA)).toEqual({ q: "activa", view: "table" });
    expect(readScopedPageState(kB)).toBeNull();

    clearAllScopedPageState();
    expect(readScopedPageState(kA)).toBeNull();
  });
});
