import { createServerFn } from "@tanstack/react-start";
import { requireAuth } from "@/services/database/auth-middleware";
import type { DbClient } from "@/services/database/types/database.types";
import {
  buildAuthEmailMapAdmin,
  createAuthUserAdmin,
  findAuthUserByEmailAdmin,
  getWorkspaceMembership,
  isPlatformAdminUser,
  updateAuthUserPasswordAdmin,
} from "@/services/database/queries/auth.queries";
import {
  createWorkspaceRecord,
  deleteWorkspaceById,
  deleteWorkspaceMemberRecord,
  listRolePermissions,
  listWorkspaceMembers,
  listWorkspaceMembersWithEmailsAdmin,
  updateWorkspaceById,
  upsertWorkspaceMemberRecord,
} from "@/services/database/queries/workspaces.queries";
import { ROLE_RANK, type AppRole } from "@/lib/roles";
import { z } from "zod";

const RESERVED = new Set(["auth", "platform", "c", "api", "admin", "settings", "login", "signin", "signup", "dashboard"]);
const SLUG_REGEX = /^[a-z0-9](?:[a-z0-9-]{1,30}[a-z0-9])?$/;

function slugify(s: string) {
  let base = s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-+|-+$)/g, "").slice(0, 26);
  if (!base || base.length < 3 || RESERVED.has(base)) base = "company";
  return base;
}

function validateSlug(v: string): string | null {
  if (!v) return "URL slug is required.";
  if (v.length < 3) return "Must be at least 3 characters.";
  if (v.length > 32) return "Must be 32 characters or fewer.";
  if (!SLUG_REGEX.test(v)) return "Lowercase letters, digits, and hyphens only. No leading/trailing hyphen.";
  if (RESERVED.has(v)) return "This word is reserved. Pick another.";
  return null;
}

type AuthCtx = { db: DbClient; userId: string };

async function assertWorkspaceAdmin(context: AuthCtx, workspaceId: string) {
  if (await isPlatformAdminUser(context.userId, context.db)) return;
  const { data: mem } = await getWorkspaceMembership(workspaceId, context.userId, context.db);
  if (!mem || (mem.role !== "admin" && mem.role !== "senior_manager")) throw new Error("Forbidden");
}

/**
 * Employee-login authorization: platform admin, workspace admin, or a member whose
 * role is granted "employees.logins". When a target role is supplied, the caller must
 * outrank it strictly (a Manager may act on Executive/Officer/Staff only).
 */
async function assertCanManageLogins(context: AuthCtx, workspaceId: string, targetRole?: string | null) {
  if (await isPlatformAdminUser(context.userId, context.db)) return "admin" as AppRole;

  const { data: mem } = await getWorkspaceMembership(workspaceId, context.userId, context.db);
  if (!mem) throw new Error("You are not a member of this company.");
  const callerRole = mem.role as AppRole;

  if (callerRole !== "admin") {
    const perms = await listRolePermissions(workspaceId, { role: callerRole, client: context.db });
    const hasLoginPerm = (perms.data ?? []).some((p) => p.permission_key === "employees.logins" && p.allowed);
    if (!hasLoginPerm) throw new Error("You do not have permission to manage employee logins.");
  }

  if (targetRole && callerRole !== "admin") {
    const callerRank = ROLE_RANK[callerRole] ?? 99;
    const targetRank = ROLE_RANK[targetRole as AppRole] ?? 99;
    if (targetRank <= callerRank) {
      throw new Error("You can only create logins or reset passwords for staff below your own role.");
    }
  }
  return callerRole;
}

export const createWorkspace = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((data) =>
    z
      .object({
        companyName: z.string().min(1).max(120),
        adminName: z.string().min(1).max(120),
        adminEmail: z.string().email(),
        adminPassword: z.string().min(6).max(72),
        timezone: z.string().default("Asia/Kolkata"),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    if (!(await isPlatformAdminUser(context.userId, context.db))) throw new Error("Forbidden");

    const { supabaseAdmin } = await import("@/services/database/server");

    const companyName = data.companyName.trim();
    const adminName = data.adminName.trim();
    const adminEmail = data.adminEmail.trim().toLowerCase();

    // 1. Create workspace (slug uniqueness with random suffix)
    const base = slugify(companyName);
    const slug = `${base}-${Math.random().toString(36).slice(2, 6)}`;
    const wsRes = await createWorkspaceRecord(
      { name: companyName, slug, timezone: data.timezone },
      supabaseAdmin,
    );
    if (!wsRes.ok || !wsRes.data) throw new Error(wsRes.error?.message ?? "Failed to create workspace");
    const wsId = wsRes.data.id;

    try {
      // 2. Create the admin auth user (reuse if email already exists)
      let adminUserId: string | undefined;
      const created = await createAuthUserAdmin(supabaseAdmin, {
        email: adminEmail,
        password: data.adminPassword,
        email_confirm: true,
        user_metadata: { full_name: adminName },
      });
      if (!created.ok) {
        const found = await findAuthUserByEmailAdmin(supabaseAdmin, adminEmail);
        if (!found) throw new Error(created.error?.message ?? "Could not resolve admin user");
        adminUserId = found.id;
      } else {
        adminUserId = created.data?.id;
      }
      if (!adminUserId) throw new Error("Could not resolve admin user");

      // 3. Add membership as admin
      const memRes = await upsertWorkspaceMemberRecord(wsId, adminUserId, "admin", supabaseAdmin);
      if (!memRes.ok) throw new Error(memRes.error?.message ?? "Failed to add admin member");

      return { workspaceId: wsId, slug, adminUserId };
    } catch (err) {
      // Roll back the workspace if admin account creation or membership assignment fails.
      await deleteWorkspaceById(wsId, supabaseAdmin).catch(() => {});
      throw err;
    }
  });

export const deleteWorkspace = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((data) => z.object({ workspaceId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    if (!(await isPlatformAdminUser(context.userId, context.db))) throw new Error("Forbidden");
    const { supabaseAdmin } = await import("@/services/database/server");
    const res = await deleteWorkspaceById(data.workspaceId, supabaseAdmin);
    if (!res.ok) throw new Error(res.error?.message ?? "Failed to delete workspace");
    return { ok: true };
  });

export const resetWorkspaceAdminPassword = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((data) => z.object({ workspaceId: z.string().uuid(), newPassword: z.string().min(6).max(72) }).parse(data))
  .handler(async ({ data, context }) => {
    if (!(await isPlatformAdminUser(context.userId, context.db))) throw new Error("Forbidden");
    const { supabaseAdmin } = await import("@/services/database/server");
    const admins = await listWorkspaceMembers(data.workspaceId, { role: "admin", client: supabaseAdmin });
    const admin = admins.data?.[0];
    if (!admin) throw new Error("No admin found for this workspace");
    const res = await updateAuthUserPasswordAdmin(supabaseAdmin, admin.user_id, data.newPassword);
    if (!res.ok) throw new Error(res.error?.message ?? "Failed to reset password");
    return { ok: true };
  });

export const updateWorkspace = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((data) =>
    z
      .object({
        workspaceId: z.string().uuid(),
        name: z.string().trim().min(1).max(120),
        slug: z.string().trim().min(3).max(32),
        timezone: z.string().trim().min(1).max(64),
        logoUrl: z.string().url().max(1024).nullable().optional(),
        dateFormat: z.string().trim().min(1).max(32).optional(),
        timeFormat: z.string().trim().min(1).max(16).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    if (!(await isPlatformAdminUser(context.userId, context.db))) {
      const { data: mem } = await getWorkspaceMembership(data.workspaceId, context.userId, context.db);
      if (!mem || mem.role !== "admin") throw new Error("Forbidden");
    }
    const slugErr = validateSlug(data.slug);
    if (slugErr) throw new Error(slugErr);
    const { supabaseAdmin } = await import("@/services/database/server");
    const update: Record<string, unknown> = {
      name: data.name,
      slug: data.slug,
      timezone: data.timezone,
    };
    if (data.logoUrl !== undefined) update.logo_url = data.logoUrl;
    if (data.dateFormat !== undefined) update.date_format = data.dateFormat;
    if (data.timeFormat !== undefined) update.time_format = data.timeFormat;

    const res = await updateWorkspaceById(data.workspaceId, update, supabaseAdmin);
    if (!res.ok) {
      if (res.error?.code === "23505" || /duplicate|unique/i.test(res.error?.message ?? "")) {
        throw new Error("This URL slug is already taken. Try another.");
      }
      throw new Error(res.error?.message ?? "Failed to update workspace");
    }
    return { ok: true };
  });

export const setWorkspaceActive = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((data) => z.object({ workspaceId: z.string().uuid(), isActive: z.boolean() }).parse(data))
  .handler(async ({ data, context }) => {
    if (!(await isPlatformAdminUser(context.userId, context.db))) throw new Error("Forbidden");
    const { supabaseAdmin } = await import("@/services/database/server");
    const res = await updateWorkspaceById(data.workspaceId, { is_active: data.isActive }, supabaseAdmin);
    if (!res.ok) throw new Error(res.error?.message ?? "Failed to update status");
    return { ok: true };
  });

export const listWorkspaceMemberEmails = createServerFn({ method: "GET" })
  .middleware([requireAuth])
  .inputValidator((data) => z.object({ workspaceId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    await assertCanManageLogins(context, data.workspaceId);
    const { supabaseAdmin } = await import("@/services/database/server");
    return await listWorkspaceMembersWithEmailsAdmin(supabaseAdmin, data.workspaceId);
  });

export const upsertWorkspaceMember = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((data) =>
    z
      .object({
        workspaceId: z.string().uuid(),
        email: z.string().email().max(255),
        password: z.string().min(6).max(72).optional(),
        role: z.string().min(1).max(32),
        fullName: z.string().trim().max(120).optional(),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    await assertCanManageLogins(context, data.workspaceId, data.role);
    const { supabaseAdmin } = await import("@/services/database/server");

    const found = await findAuthUserByEmailAdmin(supabaseAdmin, data.email);
    let userId = found?.id;

    if (!userId) {
      if (!data.password) throw new Error("Password is required to create a new company user.");
      const created = await createAuthUserAdmin(supabaseAdmin, {
        email: data.email,
        password: data.password,
        email_confirm: true,
        user_metadata: data.fullName ? { full_name: data.fullName } : undefined,
      });
      if (!created.ok || !created.data) throw new Error(created.error?.message ?? "Could not create user");
      userId = created.data.id;
    } else if (data.password) {
      const pwRes = await updateAuthUserPasswordAdmin(supabaseAdmin, userId, data.password);
      if (!pwRes.ok) throw new Error(pwRes.error?.message ?? "Failed to update password");
    }

    const upRes = await upsertWorkspaceMemberRecord(data.workspaceId, userId, data.role, supabaseAdmin);
    if (!upRes.ok) throw new Error(upRes.error?.message ?? "Failed to save member role");

    return { user_id: userId };
  });

export const resetWorkspaceMemberPassword = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((data) =>
    z
      .object({
        workspaceId: z.string().uuid(),
        userId: z.string().uuid(),
        newPassword: z.string().min(6).max(72),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/services/database/server");
    const { data: mem } = await getWorkspaceMembership(data.workspaceId, data.userId, supabaseAdmin);
    if (!mem) throw new Error("User is not a member of this company.");
    await assertCanManageLogins(context, data.workspaceId, mem.role);
    const res = await updateAuthUserPasswordAdmin(supabaseAdmin, data.userId, data.newPassword);
    if (!res.ok) throw new Error(res.error?.message ?? "Failed to reset password");
    return { ok: true };
  });

/**
 * Removes a company login (workspace membership) for an employee email.
 * The auth user itself is kept so history and re-activation stay intact.
 */
export const revokeWorkspaceMember = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((data) =>
    z
      .object({
        workspaceId: z.string().uuid(),
        email: z.string().email().max(255),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    await assertWorkspaceAdmin(context, data.workspaceId);
    const { supabaseAdmin } = await import("@/services/database/server");
    const emailLc = data.email.toLowerCase();

    const membersRes = await listWorkspaceMembers(data.workspaceId, { client: supabaseAdmin });
    if (!membersRes.ok) throw new Error(membersRes.error?.message ?? "Failed to load members");
    const members = membersRes.data ?? [];

    const emailMap = await buildAuthEmailMapAdmin(
      supabaseAdmin,
      members.map((m) => m.user_id),
    );
    const target = members.find((m) => emailMap.get(m.user_id)?.toLowerCase() === emailLc);
    if (!target) return { ok: true, removed: false };

    if (target.user_id === context.userId) throw new Error("You cannot remove your own company login.");
    const admins = members.filter((m) => m.role === "admin");
    if (target.role === "admin" && admins.length <= 1) {
      throw new Error("This is the last admin login for the company — assign another admin first.");
    }

    const delRes = await deleteWorkspaceMemberRecord(data.workspaceId, target.user_id, supabaseAdmin);
    if (!delRes.ok) throw new Error(delRes.error?.message ?? "Failed to remove member");
    return { ok: true, removed: true };
  });
