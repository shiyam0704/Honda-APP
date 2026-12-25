import {
  createFileRoute,
  Outlet,
  Link,
  useNavigate,
  useRouter,
  useRouterState,
} from "@tanstack/react-router";
import {
  LogOut,
  Sparkles,
  PanelLeftClose,
  PanelLeftOpen,
  MoreHorizontal,
  ShieldOff,
  User,
  Building2,
  type LucideIcon,
} from "lucide-react";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { checkWorkspaceAccess } from "@/lib/access.functions";
import { useWorkspace } from "@/hooks/use-workspace";
import { useCurrentEmployee } from "@/hooks/use-current-employee";
import {
  NAV_ENTRIES,
  firstAllowedPath,
  requiredPermissionForPath,
  resolvePermission,
} from "@/lib/nav";
import { workspaceLogoSrc } from "@/lib/logo";
import { listLocationsByIds, signOutUser } from "@/services/database";
import { clearAllSmartCaches } from "@/lib/smart-cache";
import { clearLeadRamCache } from "@/lib/lead-enquiries.query";
import {
  prefetchProductsAndThumbnails,
  useIdleProductImagePreload,
} from "@/lib/product-image-preloader";
import { prefetchRoutePath, scheduleIdleRoutePrefetch } from "@/lib/route-prefetch";
import { WorkspaceAppearance } from "@/components/app/WorkspaceAppearance";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/app/EmptyState";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetTrigger,
} from "@/components/ui/sheet";

export const Route = createFileRoute("/c/$slug")({
  head: ({ params }) => {
    const slug = params.slug;
    return {
      links: [
        { rel: "manifest", href: `/c/${encodeURIComponent(slug)}/manifest.webmanifest` },
        {
          rel: "apple-touch-icon",
          href: `/api/public/app-icon?slug=${encodeURIComponent(slug)}&size=192`,
        },
        { rel: "icon", href: `/api/public/app-icon?slug=${encodeURIComponent(slug)}&size=192` },
      ],
      meta: [
        { name: "theme-color", content: "#dc2626" },
        { name: "apple-mobile-web-app-capable", content: "yes" },
        { name: "apple-mobile-web-app-status-bar-style", content: "black-translucent" },
      ],
    };
  },
  component: WorkspaceShell,
});

const COLLAPSE_KEY = "swp:sidebar-collapsed";

interface SidebarNavItem {
  to: string;
  label: string;
  icon: LucideIcon;
}

/** Top-level memoised company mark — stays mounted across all internal route transitions. */
const CompanyMark = memo(function CompanyMark({
  logoSrc,
  className = "h-9 w-9 rounded-xl",
}: {
  logoSrc: string | null;
  className?: string;
}) {
  return (
    <div className={`flex items-center justify-center overflow-hidden shrink-0 ${className}`}>
      {logoSrc ? (
        <img
          src={logoSrc}
          alt="Company logo"
          decoding="async"
          className="h-full w-full object-contain"
        />
      ) : (
        <Sparkles className="h-5 w-5" />
      )}
    </div>
  );
});

/**
 * Top-level memoised persistent sidebar — never unmounts on internal route changes,
 * preserving scroll position, logo image, and hover/focus intent prefetching.
 */
const SidebarBody = memo(function SidebarBody({
  mini = false,
  logoSrc,
  primaryLabel,
  secondaryLabel,
  navItems,
  pathname,
  displayName,
  email,
  designation,
  onNavigate,
  onPrefetchNav,
  onLogout,
}: {
  mini?: boolean;
  logoSrc: string | null;
  primaryLabel: string;
  secondaryLabel: string;
  navItems: readonly SidebarNavItem[];
  pathname: string;
  displayName: string;
  email: string | null | undefined;
  designation: string | null;
  onNavigate?: () => void;
  onPrefetchNav: (to: string) => void;
  onLogout: () => void;
}) {
  return (
    <div className="flex h-full flex-col">
      <div
        className={`flex items-center gap-2 border-b border-sidebar-border ${mini ? "px-2 py-4 justify-center" : "px-4 py-4"}`}
      >
        <CompanyMark logoSrc={logoSrc} className="h-9 w-9 rounded-xl" />

        {!mini && (
          <div className="min-w-0">
            <div className="font-display font-bold text-sm truncate">{primaryLabel}</div>
            {secondaryLabel && (
              <div className="text-[11px] text-muted-foreground truncate">{secondaryLabel}</div>
            )}
          </div>
        )}
      </div>
      <nav
        className={`flex-1 space-y-0.5 overflow-y-auto scrollbar-thin ${mini ? "p-1.5" : "p-2"}`}
      >
        {navItems.map((n) => {
          const Icon = n.icon;
          const active = pathname === n.to || pathname.startsWith(n.to + "/");
          return (
            <Link
              key={n.to}
              to={n.to}
              preload="intent"
              onClick={onNavigate}
              onMouseEnter={() => onPrefetchNav(n.to)}
              onFocus={() => onPrefetchNav(n.to)}
              title={mini ? n.label : undefined}
              className={`flex items-center rounded-lg text-sm transition-colors ${
                mini ? "justify-center px-2 py-2" : "gap-2.5 px-3 py-2"
              } ${
                active
                  ? "bg-gradient-primary text-white shadow-glow"
                  : "text-sidebar-foreground hover:bg-sidebar-accent"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              {!mini && <span className="truncate">{n.label}</span>}
            </Link>
          );
        })}
      </nav>
      <div className={`border-t border-sidebar-border space-y-1 ${mini ? "p-1.5" : "p-3"}`}>
        {!mini && (
          <div className="px-2 py-1">
            <div className="text-xs font-medium truncate">{displayName}</div>
            <div className="text-[10px] text-muted-foreground truncate">{email}</div>
            {designation && (
              <div className="text-[10px] text-muted-foreground truncate">{designation}</div>
            )}
          </div>
        )}
        <button
          type="button"
          onClick={onLogout}
          title={mini ? "Sign out" : undefined}
          className={`w-full flex items-center rounded-lg text-sm text-muted-foreground hover:bg-sidebar-accent ${
            mini ? "justify-center px-2 py-2" : "gap-2 px-3 py-2"
          }`}
        >
          <LogOut className="h-4 w-4 shrink-0" />
          {!mini && <span>Sign out</span>}
        </button>
      </div>
    </div>
  );
});

function WorkspaceShell() {
  const { slug: slugParam } = Route.useParams();
  const { currentWorkspace, hasModule, hasPermission, loading, user, role, ready } = useWorkspace();
  const [openMobile, setOpenMobile] = useState(false);
  const [openProfile, setOpenProfile] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const currentEmployee = useCurrentEmployee(currentWorkspace?.id).data;
  const displayName = currentEmployee?.name ?? user?.email ?? "Account";
  const designation = currentEmployee?.designation ?? null;

  const location = useRouterState({ select: (s) => s.location });
  const pathname = location.pathname;
  const navigate = useNavigate();
  const router = useRouter();
  const qc = useQueryClient();
  const loggingOutRef = useRef(false);

  const can = useCallback(
    (key: string) => resolvePermission(key, hasPermission, role),
    [hasPermission, role],
  );

  // After login, preload the first screen of product thumbnails during browser idle time
  useIdleProductImagePreload(
    qc,
    currentWorkspace?.id,
    !!currentWorkspace && hasModule("products") && can("products.view"),
  );

  // When the workspace can't be resolved client-side (RLS hides non-member companies),
  // ask the server whether the company exists and whether this user may access it.
  const access = useQuery({
    queryKey: ["ws-access", user?.id, slugParam],
    enabled: !!user?.id && !loading && !currentWorkspace,
    queryFn: async () => await checkWorkspaceAccess({ data: { slug: slugParam } }),
  });

  // Reuse dealer_id / location_id from `useCurrentEmployee` (eliminating duplicate employee query)
  const placementIds = useMemo(
    () =>
      [currentEmployee?.dealer_id, currentEmployee?.location_id].filter(Boolean) as string[],
    [currentEmployee?.dealer_id, currentEmployee?.location_id],
  );

  const placement = useQuery({
    queryKey: ["my-placement", currentWorkspace?.id, placementIds.join(",")],
    enabled: !!currentWorkspace?.id && placementIds.length > 0,
    staleTime: 30 * 60_000,
    gcTime: 60 * 60_000,
    queryFn: async (): Promise<{ dealer: string | null; branch: string | null }> => {
      const { data: locs } = await listLocationsByIds(currentWorkspace!.id, placementIds, "id, name");
      const nameOf = (id?: string | null) =>
        id ? ((locs ?? []).find((l) => l.id === id)?.name ?? null) : null;
      return {
        dealer: nameOf(currentEmployee?.dealer_id),
        branch: nameOf(currentEmployee?.location_id),
      };
    },
  });

  const navItems = useMemo<SidebarNavItem[]>(
    () =>
      NAV_ENTRIES.filter((n) => (n.module ? hasModule(n.module) : true) && can(n.perm)).map(
        (n) => ({ to: `/c/${slugParam}${n.path}`, label: n.label, icon: n.icon }),
      ),
    [slugParam, hasModule, can],
  );

  // Gently prefetch top 4 allowed route JS chunks during browser idle time (code bundles only)
  useEffect(() => {
    if (!currentWorkspace?.id || navItems.length === 0) return;
    const priorityPaths = navItems
      .filter((n) => n.to !== pathname)
      .slice(0, 4)
      .map((n) => n.to);
    return scheduleIdleRoutePrefetch(router, priorityPaths, 4);
    // Intentionally run once per workspace login rather than re-running on every route change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router, currentWorkspace?.id]);

  useEffect(() => {
    try {
      const v = sessionStorage.getItem(COLLAPSE_KEY);
      if (v === "1") setCollapsed(true);
    } catch {
      /* ignore */
    }
  }, []);

  // Not signed in on a company URL → send to that company's sign-in page, not platform admin,
  // remembering the page they were trying to reach.
  useEffect(() => {
    if (ready && !user && !loggingOutRef.current) {
      navigate({
        to: "/c/$slug/auth",
        params: { slug: slugParam },
        search: { redirect: pathname + (location.searchStr ?? "") },
        replace: true,
      });
    }
  }, [ready, user, slugParam, pathname, location.searchStr, navigate]);

  // Landing on the company root or on a Dashboard the role can't see → go to the
  // first page this user is allowed to open.
  useEffect(() => {
    if (loading || !currentWorkspace) return;
    const base = `/c/${slugParam}`;
    const atLanding =
      pathname === base || pathname === base + "/" || pathname === base + "/dashboard";
    if (!atLanding) return;
    const perm = requiredPermissionForPath(pathname, slugParam);
    if (perm && resolvePermission(perm, hasPermission, role)) return;
    const target = firstAllowedPath(slugParam, hasPermission, hasModule, role);
    if (target !== pathname) navigate({ to: target, replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, currentWorkspace, pathname, slugParam, navigate, role]);

  const toggleCollapsed = useCallback(() => {
    setCollapsed((c) => {
      const next = !c;
      try {
        sessionStorage.setItem(COLLAPSE_KEY, next ? "1" : "0");
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  const handlePrefetchNav = useCallback(
    (to: string) => {
      prefetchRoutePath(router, to);
      if (to.endsWith("/products") && currentWorkspace?.id) {
        void prefetchProductsAndThumbnails(qc, currentWorkspace.id, 30);
      }
    },
    [router, qc, currentWorkspace?.id],
  );

  const logout = useCallback(async () => {
    loggingOutRef.current = true;
    await qc.cancelQueries();
    qc.clear();
    clearLeadRamCache();
    await clearAllSmartCaches();
    await signOutUser();
    navigate({ to: "/", replace: true });
  }, [qc, navigate]);

  const closeMobileMenu = useCallback(() => setOpenMobile(false), []);

  if (loading || (ready && !user))
    return <div className="p-8 text-sm text-muted-foreground">Loading workspace…</div>;

  if (!currentWorkspace) {
    if (access.isLoading || access.isPending) {
      return <div className="p-8 text-sm text-muted-foreground">Checking your access…</div>;
    }
    const info = access.data;
    const missing = !info || !info.workspaceExists;
    const others = info?.otherWorkspaces ?? [];
    return (
      <div className="min-h-dvh flex items-center justify-center p-6">
        <div className="max-w-md w-full">
          <EmptyState
            icon={Building2}
            title={missing ? "Company not found" : "No access to this company"}
            description={
              missing
                ? `No company is registered at /c/${slugParam}. Check the link with your admin.`
                : `Your account doesn't have access to ${info?.workspaceName ?? slugParam}. Ask your administrator to add you.`
            }
            action={
              <div className="flex flex-col items-center gap-2">
                {others.map((o) => (
                  <Button
                    key={o.slug}
                    variant="outline"
                    onClick={() => navigate({ to: "/c/$slug/dashboard", params: { slug: o.slug } })}
                  >
                    Go to {o.name}
                  </Button>
                ))}
                <Button variant="outline" onClick={logout}>
                  <LogOut className="h-4 w-4" /> Sign out
                </Button>
              </div>
            }
          />
        </div>
      </div>
    );
  }

  const requiredPerm = requiredPermissionForPath(pathname, slugParam);
  const pageAllowed = !requiredPerm || can(requiredPerm);

  const logoSrc = workspaceLogoSrc(currentWorkspace);
  const primaryLabel = placement.data?.dealer ?? currentWorkspace.name;
  const secondaryLabel =
    placement.data?.branch ?? (placement.data?.dealer ? "" : "Smart Work Plus");

  const mobileBarItems = navItems.slice(0, 4);
  const mobileMoreItems = navItems.slice(4);

  return (
    <div className="min-h-dvh flex bg-background text-foreground">
      <WorkspaceAppearance />

      {/* Persistent Desktop Sidebar */}
      <aside
        className={`hidden md:flex shrink-0 flex-col border-r border-sidebar-border bg-sidebar transition-[width] duration-200 sticky top-0 h-dvh ${
          collapsed ? "w-16" : "w-60"
        }`}
      >
        <SidebarBody
          mini={collapsed}
          logoSrc={logoSrc}
          primaryLabel={primaryLabel}
          secondaryLabel={secondaryLabel}
          navItems={navItems}
          pathname={pathname}
          displayName={displayName}
          email={user?.email}
          designation={designation}
          onPrefetchNav={handlePrefetchNav}
          onLogout={logout}
        />
      </aside>

      {/* Main Content Area — Only <Outlet /> swaps on internal navigation */}
      <div className="flex-1 min-w-0 flex flex-col min-h-dvh">
        {/* Top Utility Strip (Desktop Collapse Toggle + Mobile Header) */}
        <header className="sticky top-0 z-30 flex h-12 items-center justify-between border-b border-border/60 bg-background/85 backdrop-blur px-3 sm:px-4">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={toggleCollapsed}
              className="hidden md:inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            >
              {collapsed ? (
                <PanelLeftOpen className="h-4 w-4" />
              ) : (
                <PanelLeftClose className="h-4 w-4" />
              )}
            </button>
            <div className="flex items-center gap-2 md:hidden min-w-0">
              <CompanyMark logoSrc={logoSrc} className="h-7 w-7 rounded-lg" />
              <span className="font-display font-bold text-sm truncate">{primaryLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 md:hidden">
            <Sheet open={openProfile} onOpenChange={setOpenProfile}>
              <SheetTrigger asChild>
                <button
                  type="button"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border/70 text-muted-foreground hover:text-foreground"
                  aria-label="Account profile"
                >
                  <User className="h-4 w-4" />
                </button>
              </SheetTrigger>
              <SheetContent side="right" className="w-72">
                <SheetHeader>
                  <SheetTitle>{displayName}</SheetTitle>
                  <SheetDescription>{user?.email}</SheetDescription>
                </SheetHeader>
                <div className="mt-4 space-y-3">
                  {designation && (
                    <div className="text-xs text-muted-foreground">Role: {designation}</div>
                  )}
                  <Button variant="outline" className="w-full gap-2" onClick={logout}>
                    <LogOut className="h-4 w-4" /> Sign out
                  </Button>
                </div>
              </SheetContent>
            </Sheet>
          </div>
        </header>

        <main className="flex-1 min-w-0 pb-16 md:pb-0">
          {pageAllowed ? (
            <Outlet />
          ) : (
            <div className="p-6 max-w-md mx-auto mt-10">
              <EmptyState
                icon={ShieldOff}
                title="Access restricted"
                description="Your role does not have permission to view this page."
                action={
                  <Button
                    variant="outline"
                    onClick={() =>
                      navigate({
                        to: firstAllowedPath(slugParam, hasPermission, hasModule, role),
                        replace: true,
                      })
                    }
                  >
                    Go to allowed page
                  </Button>
                }
              />
            </div>
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="fixed bottom-0 inset-x-0 z-30 flex md:hidden items-center justify-around border-t border-border/70 bg-background/95 backdrop-blur px-1 py-1.5">
        {mobileBarItems.map((n) => {
          const Icon = n.icon;
          const active = pathname === n.to || pathname.startsWith(n.to + "/");
          return (
            <Link
              key={n.to}
              to={n.to}
              preload="intent"
              onTouchStart={() => handlePrefetchNav(n.to)}
              className={`flex flex-col items-center gap-0.5 rounded-lg px-2 py-1 text-[10px] font-medium ${
                active ? "text-primary" : "text-muted-foreground"
              }`}
            >
              <Icon className="h-4 w-4" />
              <span className="truncate max-w-[64px]">{n.label}</span>
            </Link>
          );
        })}

        {mobileMoreItems.length > 0 && (
          <Sheet open={openMobile} onOpenChange={setOpenMobile}>
            <SheetTrigger asChild>
              <button
                type="button"
                className="flex flex-col items-center gap-0.5 rounded-lg px-2 py-1 text-[10px] font-medium text-muted-foreground"
              >
                <MoreHorizontal className="h-4 w-4" />
                <span>More</span>
              </button>
            </SheetTrigger>
            <SheetContent side="left" className="w-64 p-0">
              <SheetHeader className="sr-only">
                <SheetTitle>Navigation</SheetTitle>
                <SheetDescription>Company navigation menu</SheetDescription>
              </SheetHeader>
              <SidebarBody
                logoSrc={logoSrc}
                primaryLabel={primaryLabel}
                secondaryLabel={secondaryLabel}
                navItems={navItems}
                pathname={pathname}
                displayName={displayName}
                email={user?.email}
                designation={designation}
                onNavigate={closeMobileMenu}
                onPrefetchNav={handlePrefetchNav}
                onLogout={logout}
              />
            </SheetContent>
          </Sheet>
        )}
      </nav>
    </div>
  );
}
