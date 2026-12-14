import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { applyModuleQueryDefaults } from "@/lib/smart-cache";
import { routeTree } from "./routeTree.gen";

export const getRouter = () => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        // Default 2 min staleTime for operational datasets; per-module policies below override
        // Lead (persistent version-gated), Insurance/Registration (15m), Masters (30m).
        staleTime: 2 * 60_000,
        gcTime: 15 * 60_000,
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
        retry: 1,
      },
    },
  });
  applyModuleQueryDefaults(queryClient);

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    // Prefetch code-split route JS chunks on hover/focus for instant menu navigation
    defaultPreload: "intent",
    defaultPreloadDelay: 60,
    defaultPreloadStaleTime: 30_000,
    defaultGcTime: 10 * 60_000,
  });

  return router;
};
