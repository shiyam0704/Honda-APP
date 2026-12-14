import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useParams } from "@tanstack/react-router";
import {
  findEmployeeByEmail,
  getAuthSession,
  getUserRoles,
  getWorkspaceBySlug,
  getWorkspaceMembership,
  isBrowserSupabaseConfigured,
  listRolePermissions,
  listWorkspaceModules,
  onAuthStateChange,
  startAuthAutoRefresh,
  stopAuthAutoRefresh,
  type AuthUser as User,
} from "@/services/database";
import type { AppRole } from "@/lib/roles";
import { ALL_SCOPE, scopeLevelForRole, type Scope } from "@/lib/scope";

interface WorkspaceInfo {
  id: string;
  name: string;
  slug: string;
  is_active?: boolean;
  timezone?: string | null;
  logo_url?: string | null;
  logo_path?: string | null;
  logo_updated_at?: string | null;
  date_format?: string;
  time_format?: string;
  theme?: string | null;
  color_mode?: string | null;
  high_contrast?: boolean | null;
  color_system?: string | null;
}

/**
 * One shared sign-in state for the whole app. Reads the saved session locally
 * (no network) and only clears the user on a real SIGNED_OUT, so a flaky
 * mobile network never kicks an employee back to the sign-in page.
 */
type AuthSnap = { user: User | null; ready: boolean };
let authState: AuthSnap = { user: null, ready: false };
const authSubs = new Set<(s: AuthSnap) => void>();
let authStarted = false;
function setAuthState(next: AuthSnap) {
  if (next.user?.id === authState.user?.id && next.ready === authState.ready) return;
  authState = next;
  authSubs.forEach((fn) => fn(next));
}
function ensureAuthListener() {
  if (authStarted || typeof window === "undefined") return;
  if (!isBrowserSupabaseConfigured()) {
    setAuthState({ user: null, ready: true });
    return;
  }
  authStarted = true;
  getAuthSession()
    .then(({ data }) => {
      setAuthState({ user: data?.user ?? null, ready: true });
    })
    .catch(() => {
      setAuthState({ user: null, ready: true });
    });
  onAuthStateChange((event, session) => {
    if (event === "SIGNED_OUT") setAuthState({ user: null, ready: true });
    else if (session?.user) setAuthState({ user: session.user, ready: true });
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") startAuthAutoRefresh();
    else stopAuthAutoRefresh();
  });
}

export function useWorkspace() {
  const [auth, setAuth] = useState(authState);
  const user = auth.user;
  const ready = auth.ready;
  const params = useParams({ strict: false }) as { slug?: string };
  const slug = params.slug ?? null;

  useEffect(() => {
    ensureAuthListener();
    authSubs.add(setAuth);
    setAuth(authState);
    return () => { authSubs.delete(setAuth); };
  }, []);

  const bundle = useQuery({
    queryKey: ["ws-bundle", user?.id, slug],
    enabled: !!user?.id,
    staleTime: 5 * 60_000,
    gcTime: 30 * 60_000,
    refetchInterval: 10 * 60_000,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const uid = user!.id;
      const rolesRes = await getUserRoles(uid);
      const isPlatformAdmin = (rolesRes.data ?? []).some((r) => r.role === "platform_admin");

      // No slug in URL → only platform pages should render; return minimal state
      if (!slug) {
        return {
          isPlatformAdmin,
          workspace: null as WorkspaceInfo | null,
          workspaceRole: null as AppRole | null,
          permissions: new Set<string>(),
          modules: new Set<string>(),
          membershipDenied: false,
        };
      }

      const { data: ws } = await getWorkspaceBySlug<WorkspaceInfo>(slug);

      if (!ws) {
        return {
          isPlatformAdmin,
          workspace: null,
          workspaceRole: null,
          permissions: new Set<string>(),
          modules: new Set<string>(),
          membershipDenied: false,
          workspaceMissing: true,
        };
      }

      const { data: mem } = await getWorkspaceMembership(ws.id, uid);

      // Company data is members-only: no platform-admin fallback into a tenant.
      if (!mem?.role) {
        return {
          isPlatformAdmin,
          workspace: null as WorkspaceInfo | null,
          workspaceRole: null as AppRole | null,
          permissions: new Set<string>(),
          modules: new Set<string>(),
          membershipDenied: true,
        };
      }
      const workspaceRole = mem.role as AppRole;

      const [permsRes, modsRes] = await Promise.all([
        listRolePermissions(ws.id, { role: workspaceRole ?? "staff" }),
        listWorkspaceModules(ws.id),
      ]);
      const permissions = new Set((permsRes.data ?? []).filter((r) => r.allowed).map((r) => r.permission_key));
      const modules = new Set((modsRes.data ?? []).filter((r) => r.enabled).map((r) => r.module_key));

      // Dealer / branch / own-record data scope from the matching employee record (matched by e-mail).
      const level = scopeLevelForRole(workspaceRole, isPlatformAdmin);
      let scope: Scope = { level, dealerId: null, branchId: null, employeeId: null, userId: uid };
      if (level !== "all" && user?.email) {
        const { data: emp } = await findEmployeeByEmail<{
          id: string;
          dealer_id: string | null;
          location_id: string | null;
        }>(ws.id, user.email, "id, dealer_id, location_id");
        scope = {
          level,
          dealerId: emp?.dealer_id ?? null,
          branchId: emp?.location_id ?? null,
          employeeId: emp?.id ?? null,
          userId: uid,
        };
      }

      return {
        isPlatformAdmin,
        workspace: ws,
        workspaceRole,
        permissions,
        modules,
        scope,
        membershipDenied: false,
      };
    },
  });

  const data = bundle.data;
  const role = data?.workspaceRole ?? null;
  const isAdmin = role === "admin";

  return {
    user,
    ready,
    loading: !ready || (!!user?.id && (bundle.isLoading || bundle.isPending)),
    isPlatformAdmin: data?.isPlatformAdmin ?? false,
    currentWorkspace: data?.workspace ?? null,
    slug: data?.workspace?.slug ?? slug,
    role,
    isAdmin,
    scope: (data as { scope?: Scope } | undefined)?.scope ?? ALL_SCOPE,
    modules: data?.modules ?? new Set<string>(),

    hasModule: (key: string) => (data?.modules ?? new Set()).has(key),
    hasPermission: (key: string) => {
      if (role === "admin") return true;
      return (data?.permissions ?? new Set()).has(key);
    },

    membershipDenied: !!data?.membershipDenied,
    workspaceMissing: !!(data as { workspaceMissing?: boolean } | undefined)?.workspaceMissing,
  };
}
