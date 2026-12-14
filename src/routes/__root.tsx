import type { ReactNode } from "react";
import { useEffect, useRef } from "react";
import {
  HeadContent,
  Link,
  Outlet,
  Scripts,
  createRootRouteWithContext,
  useRouter,
} from "@tanstack/react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "@/components/ui/sonner";
import { getAuthSession, getBrowserSupabaseConfigStatus, onAuthStateChange } from "@/services/database";
import { clearAllSmartCaches } from "@/lib/smart-cache";
import { clearLeadRamCache } from "@/lib/lead-enquiries.query";
import appCss from "@/styles.css?url";

function SupabaseConfigErrorScreen({ missing }: { missing: string[] }) {
  return (
    <div className="min-h-dvh flex items-center justify-center bg-background p-6 text-foreground">
      <div className="max-w-md w-full rounded-2xl border border-border bg-card p-6 space-y-3 shadow-lg">
        <h1 className="text-lg font-bold">Configuration required</h1>
        <p className="text-sm text-muted-foreground">
          Missing required Supabase environment variable(s):{" "}
          <span className="font-mono text-foreground">{missing.join(", ")}</span>.
        </p>
        <p className="text-xs text-muted-foreground">
          Configure these environment variables and restart the server.
        </p>
      </div>
    </div>
  );
}

function NotFoundComponent() {
  return (
    <div className="min-h-dvh flex items-center justify-center bg-background p-6 text-foreground">
      <div className="max-w-md w-full text-center space-y-3">
        <h1 className="text-2xl font-bold">Page not found</h1>
        <p className="text-sm text-muted-foreground">
          The page you are looking for does not exist or may have moved.
        </p>
        <div className="pt-2">
          <Link
            to="/"
            className="inline-flex h-9 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground hover:opacity-90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: { error: unknown; reset?: () => void }) {
  const msg = error instanceof Error ? error.message : "";
  return (
    <div className="min-h-dvh flex items-center justify-center bg-background p-6 text-foreground">
      <div className="max-w-md w-full text-center space-y-3">
        <h1 className="text-xl font-bold">This page didn&apos;t load</h1>
        <p className="text-sm text-muted-foreground">
          {msg || "Something went wrong on our end. You can try refreshing or head back home."}
        </p>
        <div className="flex items-center justify-center gap-2 pt-2">
          <button
            type="button"
            onClick={() => (reset ? reset() : window.location.reload())}
            className="inline-flex h-9 items-center justify-center rounded-lg bg-foreground px-4 text-sm font-medium text-background hover:opacity-90"
          >
            Try again
          </button>
          <Link
            to="/"
            className="inline-flex h-9 items-center justify-center rounded-lg border border-border px-4 text-sm font-medium text-foreground hover:bg-muted"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Smart Work Plus — Operations SaaS" },
      {
        name: "description",
        content:
          "Multi-company operations platform for locations, inventory, purchases, sales, and leads.",
      },
      { property: "og:title", content: "Smart Work Plus — Operations SaaS" },
      {
        property: "og:description",
        content:
          "Multi-company operations platform for locations, inventory, purchases, sales, and leads.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "Smart Work Plus — Operations SaaS" },
      {
        name: "twitter:description",
        content:
          "Multi-company operations platform for locations, inventory, purchases, sales, and leads.",
      },
      {
        property: "og:image",
        content:
          "https://storage.googleapis.com/gpt-engineer-file-uploads/attachments/og-images/3032c84a-37b1-42f1-bdc4-70150fe5d134",
      },
      {
        name: "twitter:image",
        content:
          "https://storage.googleapis.com/gpt-engineer-file-uploads/attachments/og-images/3032c84a-37b1-42f1-bdc4-70150fe5d134",
      },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "icon", type: "image/png", href: "/favicon.png" },
      { rel: "apple-touch-icon", href: "/app-icon-default-192.png" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const router = useRouter();
  const lastAuthIdentity = useRef<string | null>(null);
  const supabaseConfig = getBrowserSupabaseConfigStatus();

  useEffect(() => {
    if (!supabaseConfig.configured) return;
    // Seed initial user identity from local session so the initial SIGNED_IN handshake
    // on startup does not trigger a redundant full-cache invalidation.
    void getAuthSession().then(({ data }) => {
      if (lastAuthIdentity.current === null && data?.user?.id) {
        lastAuthIdentity.current = data.user.id;
      }
    });
    const { data: sub } = onAuthStateChange((event, session) => {
      if (event !== "SIGNED_IN" && event !== "SIGNED_OUT" && event !== "USER_UPDATED") return;
      const identity = session?.user.id ?? null;
      const prevIdentity = lastAuthIdentity.current;
      if (event !== "USER_UPDATED" && prevIdentity === identity) return;
      lastAuthIdentity.current = identity;
      if (event === "SIGNED_OUT" || (prevIdentity && prevIdentity !== identity)) {
        clearLeadRamCache();
        void clearAllSmartCaches();
        queryClient.clear();
        router.invalidate();
      } else if (event === "USER_UPDATED") {
        clearLeadRamCache();
        void clearAllSmartCaches();
        queryClient.invalidateQueries({ queryKey: ["ws-bundle"] });
        queryClient.invalidateQueries({ queryKey: ["current-employee"] });
      } else if (event === "SIGNED_IN" && prevIdentity === null && identity) {
        // Fresh sign-in from logged-out state — refresh workspace bundle only
        queryClient.invalidateQueries({ queryKey: ["ws-bundle"] });
      }
    });
    return () => {
      sub?.subscription?.unsubscribe();
    };
  }, [router, queryClient, supabaseConfig.configured]);

  if (!supabaseConfig.configured) {
    return (
      <ThemeProvider>
        <SupabaseConfigErrorScreen missing={supabaseConfig.missing} />
      </ThemeProvider>
    );
  }

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <Outlet />
        <Toaster position="top-right" richColors />
      </ThemeProvider>
    </QueryClientProvider>
  );
}
