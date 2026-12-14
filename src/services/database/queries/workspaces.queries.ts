import { selectMany, selectOne } from "../queryService";
import { deleteById, deleteWhere, insertOne, updateById, upsertMany } from "../mutations";
import { buildAuthEmailMapAdmin } from "./auth.queries";
import { TABLE_COLUMNS, type DbClient } from "../types/database.types";

export const WORKSPACE_BRANDING_COLUMNS =
  "id, name, slug, is_active, timezone, logo_url, logo_path, logo_updated_at, date_format, time_format, theme, color_mode, high_contrast, color_system";

export async function getWorkspaceBySlug<T = Record<string, unknown>>(
  slug: string,
  opts?: { columns?: string; activeOnly?: boolean; client?: DbClient },
) {
  const filters: { op: "ilike" | "eq"; column: string; value: unknown }[] = [
    { op: "ilike", column: "slug", value: slug },
  ];
  if (opts?.activeOnly) filters.push({ op: "eq", column: "is_active", value: true });
  return selectOne<T>({
    table: "workspaces",
    columns: opts?.columns ?? WORKSPACE_BRANDING_COLUMNS,
    filters,
    client: opts?.client,
  });
}

export async function getWorkspaceById<T = Record<string, unknown>>(
  workspaceId: string,
  columns: string = TABLE_COLUMNS.workspaces,
  client?: DbClient,
) {
  return selectOne<T>({
    table: "workspaces",
    columns,
    filters: [{ op: "eq", column: "id", value: workspaceId }],
    client,
  });
}

export async function listAllWorkspaces<T = Record<string, unknown>>(
  columns = "id, name, slug, created_at, timezone, is_active, logo_url, date_format, time_format",
  client?: DbClient,
) {
  return selectMany<T>({
    table: "workspaces",
    columns,
    orderBy: { column: "created_at", ascending: false },
    client,
  });
}

export async function createWorkspaceRecord(
  values: { name: string; slug: string; timezone: string },
  client?: DbClient,
) {
  return insertOne<{ id: string }>({
    table: "workspaces",
    values,
    returning: "id",
    client,
  });
}

export async function updateWorkspaceById(
  workspaceId: string,
  patch: Record<string, unknown>,
  client?: DbClient,
) {
  return updateById({
    table: "workspaces",
    id: workspaceId,
    patch,
    client,
  });
}

export async function deleteWorkspaceById(workspaceId: string, client?: DbClient) {
  return deleteById({
    table: "workspaces",
    id: workspaceId,
    client,
  });
}

export async function listWorkspaceModules(workspaceId: string, client?: DbClient) {
  return selectMany<{ module_key: string; enabled: boolean }>({
    table: "workspace_modules",
    columns: "module_key, enabled",
    filters: [{ op: "eq", column: "workspace_id", value: workspaceId }],
    client,
  });
}

export async function upsertWorkspaceModule(
  workspaceId: string,
  moduleKey: string,
  enabled: boolean,
  client?: DbClient,
) {
  return upsertMany({
    table: "workspace_modules",
    rows: { workspace_id: workspaceId, module_key: moduleKey, enabled },
    client,
  });
}

export async function listRolePermissions(
  workspaceId: string,
  opts?: { role?: string; client?: DbClient },
) {
  const filters: { op: "eq"; column: string; value: unknown }[] = [
    { op: "eq", column: "workspace_id", value: workspaceId },
  ];
  if (opts?.role) filters.push({ op: "eq", column: "role", value: opts.role });
  return selectMany<{ permission_key: string; role: string; allowed: boolean }>({
    table: "role_permissions",
    columns: "permission_key, role, allowed",
    filters,
    client: opts?.client,
  });
}

export async function upsertRolePermissions(
  rows: { workspace_id: string; role: string; permission_key: string; allowed: boolean }[],
  client?: DbClient,
) {
  return upsertMany({
    table: "role_permissions",
    rows,
    onConflict: "workspace_id,role,permission_key",
    client,
  });
}

export async function deleteRetiredRolePermissions(
  workspaceId: string,
  keys: readonly string[],
  client?: DbClient,
) {
  if (!keys.length) return { ok: true, data: null, error: null };
  return deleteWhere({
    table: "role_permissions",
    filters: [
      { op: "eq", column: "workspace_id", value: workspaceId },
      { op: "in", column: "permission_key", value: keys },
    ],
    client,
  });
}

export async function listWorkspaceMembers(
  workspaceId: string,
  opts?: { role?: string; client?: DbClient },
) {
  const filters: { op: "eq"; column: string; value: unknown }[] = [
    { op: "eq", column: "workspace_id", value: workspaceId },
  ];
  if (opts?.role) filters.push({ op: "eq", column: "role", value: opts.role });
  return selectMany<{ user_id: string; role: string }>({
    table: "workspace_members",
    columns: "user_id, role",
    filters,
    client: opts?.client,
  });
}

export async function upsertWorkspaceMemberRecord(
  workspaceId: string,
  userId: string,
  role: string,
  client?: DbClient,
) {
  return upsertMany({
    table: "workspace_members",
    rows: { workspace_id: workspaceId, user_id: userId, role },
    onConflict: "workspace_id,user_id",
    client,
  });
}

export async function deleteWorkspaceMemberRecord(
  workspaceId: string,
  userId: string,
  client?: DbClient,
) {
  return deleteWhere({
    table: "workspace_members",
    filters: [
      { op: "eq", column: "workspace_id", value: workspaceId },
      { op: "eq", column: "user_id", value: userId },
    ],
    client,
  });
}

/**
 * Lists workspace members with resolved auth emails using batched `listUsers`
 * instead of N sequential `getUserById` calls.
 */
export async function listWorkspaceMembersWithEmailsAdmin(
  adminClient: DbClient,
  workspaceId: string,
): Promise<{ user_id: string; email: string; role: string }[]> {
  const memRes = await listWorkspaceMembers(workspaceId, { client: adminClient });
  if (!memRes.ok || !memRes.data?.length) return [];
  const members = memRes.data;
  const emailMap = await buildAuthEmailMapAdmin(
    adminClient,
    members.map((m) => m.user_id),
  );
  const out: { user_id: string; email: string; role: string }[] = [];
  for (const m of members) {
    const email = emailMap.get(m.user_id) ?? "";
    if (email) out.push({ user_id: m.user_id, email, role: m.role });
  }
  return out;
}
