import { useEffect } from "react";
import type { QueryClient } from "@tanstack/react-query";
import { listProducts, TABLE_COLUMNS, unwrap } from "@/services/database";
import { preloadProductThumbnails } from "@/lib/product-image-cache";

interface ProductPhotoRow {
  id: string;
  photo_url: string | null;
}

const preloadedWorkspaces = new Set<string>();

/**
 * Prefetches the workspace product master list into TanStack Query cache (staleTime 30m)
 * and warms the first N product thumbnails (160×120px WebP) into Cache API at low concurrency.
 * Never preloads full-resolution originals and never blocks initial dashboard rendering.
 */
export async function prefetchProductsAndThumbnails(
  queryClient: QueryClient,
  wsId: string,
  thumbLimit = 28,
): Promise<void> {
  if (!wsId) return;
  try {
    const products = await queryClient.ensureQueryData<ProductPhotoRow[]>({
      queryKey: ["products", wsId],
      staleTime: 30 * 60_000,
      gcTime: 60 * 60_000,
      queryFn: async () =>
        unwrap(
          await listProducts<ProductPhotoRow>(wsId, {
            columns: TABLE_COLUMNS.products,
            orderBy: { column: "created_at", ascending: false },
          }),
        ),
    });
    const paths = products.map((p) => p.photo_url).filter((p): p is string => !!p);
    await preloadProductThumbnails(paths, thumbLimit);
  } catch {
    // Non-critical background prefetch — ignore transient errors
  }
}

/**
 * Schedules a one-time idle background preload of the first screen of product thumbnails
 * after the user logs in and the initial dashboard has settled.
 */
export function useIdleProductImagePreload(
  queryClient: QueryClient,
  wsId: string | undefined,
  enabled: boolean,
): void {
  useEffect(() => {
    if (!wsId || !enabled || typeof window === "undefined") return;
    if (preloadedWorkspaces.has(wsId)) return;

    let cancelled = false;
    let idleId: number | null = null;

    // Wait 2.5s so initial dashboard render & queries have 100% network priority
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      const run = () => {
        if (cancelled) return;
        preloadedWorkspaces.add(wsId);
        void prefetchProductsAndThumbnails(queryClient, wsId, 28);
      };
      if ("requestIdleCallback" in window) {
        idleId = (
          window as unknown as {
            requestIdleCallback: (cb: () => void, opts?: { timeout: number }) => number;
          }
        ).requestIdleCallback(run, { timeout: 5000 });
      } else {
        run();
      }
    }, 2500);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      if (idleId != null && "cancelIdleCallback" in window) {
        (window as unknown as { cancelIdleCallback: (id: number) => void }).cancelIdleCallback(
          idleId,
        );
      }
    };
  }, [queryClient, wsId, enabled]);
}
