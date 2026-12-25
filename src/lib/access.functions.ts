import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireAuth } from "@/services/database/auth-middleware";
import { getUserMembershipsWithWorkspaces, getUserRoles } from "@/services/database/queries/auth.queries";
import { getWorkspaceBySlug } from "@/services/database/queries/workspaces.queries";

export type AdminDestination =
  | { kind: "platform" }
  | { kind: "workspace"; slug: string; name: string }
  | { kind: "none" };

export type AdminAccessResult = {
  userId: string;
  isPlatformAdmin: boolean;
  adminWorkspaces: { slug: string; name: string }[];
  destination: AdminDestination;
};

/**
 * Validates the signed-in caller's admin role(s) on the server using their
 * authenticated RLS-scoped Supabase client (never trusts frontend state).
 */
export const verifyAdminAccess = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .handler(async ({ context }): Promise<AdminAccessResult> => {
    const uid = context.userId;
    const [rolesRes, memRes] = await Promise.all([
      getUserRoles(uid, context.db),
      getUserMembershipsWithWorkspaces(uid, { role: "admin", client: context.db }),
    ]);

    const isPlatformAdmin = (rolesRes.data ?? []).some((r) => r.role === "platform_admin");
    const adminWorkspaces = (memRes.data ?? [])
      .map((m) => m.workspaces)
      .filter((w): w is { slug: string; name: string; is_active?: boolean } => !!w?.slug && w.is_active !== false)
      .map((w) => ({ slug: w.slug, name: w.name }))
      .sort((a, b) => a.name.localeCompare(b.name));

    let destination: AdminDestination = { kind: "none" };
    if (adminWorkspaces.length > 0) {
      destination = { kind: "workspace", slug: adminWorkspaces[0].slug, name: adminWorkspaces[0].name };
    } else if (isPlatformAdmin) {
      destination = { kind: "platform" };
    }

    return {
      userId: uid,
      isPlatformAdmin,
      adminWorkspaces,
      destination,
    };
  });

export type WorkspaceAccess = {
  workspaceExists: boolean;
  workspaceId: string | null;
  workspaceName: string | null;
  workspaceSlug: string | null;
  hasAccess: boolean;
  role: string | null;
  isPlatformAdmin: boolean;
  otherWorkspaces: { slug: string; name: string }[];
};

/**
 * Maps the signed-in user to the company named by the URL slug.
 * Uses the privileged client (after verifying the caller is signed in) because
 * `workspaces` / `workspace_members` are readable only by existing members,
 * so a non-member cannot otherwise tell "missing company" from "no access".
 */
export const checkWorkspaceAccess = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((data) => z.object({ slug: z.string().min(1).max(64) }).parse(data))
  .handler(async ({ data, context }): Promise<WorkspaceAccess> => {
    const { supabaseAdmin } = await import("@/services/database/server");
    const uid = context.userId;

    const [rolesRes, wsRes, memRes] = await Promise.all([
      getUserRoles(uid, supabaseAdmin),
      getWorkspaceBySlug<{ id: string; name: string; slug: string; is_active: boolean }>(data.slug, {
        columns: "id, name, slug, is_active",
        client: supabaseAdmin,
      }),
      getUserMembershipsWithWorkspaces(uid, { client: supabaseAdmin }),
    ]);

    const isPlatformAdmin = (rolesRes.data ?? []).some((r) => r.role === "platform_admin");
    const ws = wsRes.data;
    const memberships = memRes.data ?? [];

    const others = memberships
      .map((m) => m.workspaces)
      .filter((w): w is { slug: string; name: string; is_active?: boolean } => !!w?.slug && w.is_active !== false)
      .filter((w) => !ws || w.slug.toLowerCase() !== ws.slug.toLowerCase())
      .map((w) => ({ slug: w.slug, name: w.name }))
      .sort((a, b) => a.name.localeCompare(b.name));

    if (!ws || ws.is_active === false) {
      return {
        workspaceExists: false,
        workspaceId: null,
        workspaceName: null,
        workspaceSlug: null,
        hasAccess: false,
        role: null,
        isPlatformAdmin,
        otherWorkspaces: others,
      };
    }

    const mine = memberships.find((m) => m.workspace_id === ws.id);
    const role = (mine?.role as string | undefined) ?? null;

    return {
      workspaceExists: true,
      workspaceId: ws.id,
      workspaceName: ws.name,
      workspaceSlug: ws.slug,
      // Company data is members-only — platform admins get no implicit tenant access.
      hasAccess: !!mine,
      role,
      isPlatformAdmin,
      otherWorkspaces: others,
    };
  });
