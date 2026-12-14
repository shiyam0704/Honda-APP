import { isBrowserSupabaseConfigured, supabaseClient } from "../client";
import { errResult, okResult, selectMany, selectOne } from "../queryService";
import type { AuthSession, AuthUser, DbClient, ServiceResult } from "../types/database.types";

export async function getAuthSession(): Promise<ServiceResult<AuthSession | null>> {
  try {
    const { data, error } = await supabaseClient.auth.getSession();
    if (error) return errResult(error);
    return okResult(data.session ?? null);
  } catch (err) {
    return errResult(err);
  }
}

export async function getAuthUser(): Promise<ServiceResult<AuthUser | null>> {
  try {
    const { data, error } = await supabaseClient.auth.getUser();
    if (error) return errResult(error);
    return okResult(data.user ?? null);
  } catch (err) {
    return errResult(err);
  }
}

export async function signInWithEmailPassword(
  email: string,
  password: string,
): Promise<ServiceResult<{ user: AuthUser | null; session: AuthSession | null }>> {
  try {
    const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
    if (error) return errResult(error);
    return okResult({ user: data.user ?? null, session: data.session ?? null });
  } catch (err) {
    return errResult(err);
  }
}

export async function signOutUser(): Promise<ServiceResult<null>> {
  try {
    const { error } = await supabaseClient.auth.signOut();
    if (error) return errResult(error);
    return okResult(null);
  } catch (err) {
    return errResult(err);
  }
}

export function onAuthStateChange(callback: (event: string, session: AuthSession | null) => void) {
  if (!isBrowserSupabaseConfigured()) {
    return {
      data: {
        subscription: {
          unsubscribe: () => {},
        },
      },
    };
  }
  return supabaseClient.auth.onAuthStateChange(callback);
}

export function startAuthAutoRefresh(): void {
  if (!isBrowserSupabaseConfigured()) return;
  try {
    supabaseClient.auth.startAutoRefresh();
  } catch {
    // Ignore auto-refresh failures when auth client is unavailable.
  }
}

export function stopAuthAutoRefresh(): void {
  if (!isBrowserSupabaseConfigured()) return;
  try {
    supabaseClient.auth.stopAutoRefresh();
  } catch {
    // Ignore auto-refresh failures when auth client is unavailable.
  }
}

export async function getUserRoles(userId: string, client?: DbClient) {
  return selectMany<{ role: string }>({
    table: "user_roles",
    columns: "role",
    filters: [{ op: "eq", column: "user_id", value: userId }],
    client,
  });
}

export async function isPlatformAdminUser(userId: string, client?: DbClient): Promise<boolean> {
  const res = await selectOne<{ role: string }>({
    table: "user_roles",
    columns: "role",
    filters: [
      { op: "eq", column: "user_id", value: userId },
      { op: "eq", column: "role", value: "platform_admin" },
    ],
    client,
  });
  return Boolean(res.ok && res.data);
}

export async function getWorkspaceMembership(
  workspaceId: string,
  userId: string,
  client?: DbClient,
) {
  return selectOne<{ role: string; workspace_id?: string }>({
    table: "workspace_members",
    columns: "role, workspace_id",
    filters: [
      { op: "eq", column: "workspace_id", value: workspaceId },
      { op: "eq", column: "user_id", value: userId },
    ],
    client,
  });
}

export async function getUserMembershipsWithWorkspaces(
  userId: string,
  opts?: { role?: string; client?: DbClient },
) {
  const filters: { op: "eq"; column: string; value: unknown }[] = [
    { op: "eq", column: "user_id", value: userId },
  ];
  if (opts?.role) filters.push({ op: "eq", column: "role", value: opts.role });
  return selectMany<{
    workspace_id: string;
    role: string;
    workspaces: { slug: string; name: string; is_active?: boolean } | null;
  }>({
    table: "workspace_members",
    columns: "workspace_id, role, workspaces(slug, name, is_active)",
    filters,
    client: opts?.client,
  });
}

// -------- Server-side Auth Admin helpers (caller passes privileged client) --------

export async function createAuthUserAdmin(
  adminClient: DbClient,
  attributes: { email: string; password: string; email_confirm?: boolean; user_metadata?: Record<string, unknown> },
): Promise<ServiceResult<AuthUser | null>> {
  try {
    const { data, error } = await adminClient.auth.admin.createUser(attributes);
    if (error) return errResult(error);
    return okResult(data.user ?? null);
  } catch (err) {
    return errResult(err);
  }
}

export async function findAuthUserByEmailAdmin(
  adminClient: DbClient,
  email: string,
  maxPages = 20,
): Promise<AuthUser | null> {
  const target = email.toLowerCase();
  for (let page = 1; page <= maxPages; page++) {
    const { data } = await adminClient.auth.admin.listUsers({ page, perPage: 200 });
    const users = data?.users ?? [];
    const hit = users.find((u) => u.email?.toLowerCase() === target);
    if (hit) return hit;
    if (users.length < 200) break;
  }
  return null;
}

/**
 * Fetches an email lookup map for all users in bounded pages,
 * eliminating N+1 `getUserById()` loops per workspace member.
 */
export async function buildAuthEmailMapAdmin(
  adminClient: DbClient,
  targetUserIds: readonly string[],
  maxPages = 20,
): Promise<Map<string, string>> {
  const needed = new Set(targetUserIds);
  const map = new Map<string, string>();
  if (!needed.size) return map;

  for (let page = 1; page <= maxPages && map.size < needed.size; page++) {
    const { data } = await adminClient.auth.admin.listUsers({ page, perPage: 200 });
    const users = data?.users ?? [];
    for (const u of users) {
      if (needed.has(u.id) && u.email) map.set(u.id, u.email);
    }
    if (users.length < 200) break;
  }
  return map;
}

export async function updateAuthUserPasswordAdmin(
  adminClient: DbClient,
  userId: string,
  password: string,
): Promise<ServiceResult<null>> {
  try {
    const { error } = await adminClient.auth.admin.updateUserById(userId, { password });
    if (error) return errResult(error);
    return okResult(null);
  } catch (err) {
    return errResult(err);
  }
}
