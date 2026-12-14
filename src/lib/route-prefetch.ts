import type { AnyRouter } from "@tanstack/react-router";

interface NetworkInfoLike {
  saveData?: boolean;
  effectiveType?: string;
}

const preloadedPaths = new Set<string>();

/**
 * Returns false on data-saver or slow 2G connections so background prefetching
 * never degrades active page responsiveness on constrained mobile networks.
 */
export function shouldPrefetchOnConnection(nav?: { connection?: NetworkInfoLike }): boolean {
  const conn =
    nav?.connection ??
    (typeof navigator !== "undefined"
      ? (navigator as Navigator & { connection?: NetworkInfoLike }).connection
      : undefined);
  if (!conn) return true;
  if (conn.saveData) return false;
  if (conn.effectiveType === "slow-2g" || conn.effectiveType === "2g") return false;
  return true;
}

/**
 * Preloads a route's code-split JS bundle once per session via TanStack Router.
 * Lightweight and non-blocking; ignores errors silently.
 */
export function prefetchRoutePath(router: AnyRouter, to: string): void {
  if (!to || preloadedPaths.has(to)) return;
  if (!shouldPrefetchOnConnection()) return;
  preloadedPaths.add(to);
  void router.preloadRoute({ to }).catch(() => {
    preloadedPaths.delete(to);
  });
}

/**
 * Gently prefetches up to `maxRoutes` frequently visited route JS bundles during
 * browser idle time after login (code chunks only — never downloads heavy module data).
 */
export function scheduleIdleRoutePrefetch(
  router: AnyRouter,
  paths: readonly string[],
  maxRoutes = 4,
): () => void {
  if (typeof window === "undefined" || !shouldPrefetchOnConnection()) return () => {};
  const targets = Array.from(new Set(paths.filter(Boolean))).slice(0, maxRoutes);
  if (targets.length === 0) return () => {};

  let cancelled = false;
  let idleId: number | null = null;
  const ric = (window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    cancelIdleCallback?: (id: number) => void;
  }).requestIdleCallback;
  const cic = (window as Window & {
    cancelIdleCallback?: (id: number) => void;
  }).cancelIdleCallback;

  const timer = window.setTimeout(() => {
    if (cancelled) return;
    const runQueue = async () => {
      for (const path of targets) {
        if (cancelled) break;
        prefetchRoutePath(router, path);
        // Stagger prefetches gently so the main thread and network stay responsive
        await new Promise((r) => window.setTimeout(r, 250));
      }
    };
    if (ric) {
      idleId = ric(() => void runQueue(), { timeout: 4000 });
    } else {
      void runQueue();
    }
  }, 3000);

  return () => {
    cancelled = true;
    window.clearTimeout(timer);
    if (idleId !== null && cic) cic(idleId);
  };
}

export function resetPrefetchedRoutes(): void {
  preloadedPaths.clear();
}
