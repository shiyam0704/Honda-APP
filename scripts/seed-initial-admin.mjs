/**
 * Secure server-side script to provision or verify the initial Admin account
 * in Supabase Auth, `public.profiles`, `public.user_roles`, and the initial
 * Honda workspace (`public.workspaces` + `public.workspace_members`).
 *
 * Usage (credentials supplied via environment variables — never hardcoded):
 *   ADMIN_EMAIL="..." ADMIN_PASSWORD="..." node scripts/seed-initial-admin.mjs
 *
 * Optional env vars:
 *   ADMIN_NAME        (default: "Honda Admin")
 *   WORKSPACE_NAME    (default: "Honda")
 *   WORKSPACE_SLUG    (default: "honda")
 *   WORKSPACE_TZ      (default: "Asia/Kolkata")
 */

import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

function loadDotEnv() {
  const envPath = path.resolve(process.cwd(), ".env");
  if (!fs.existsSync(envPath)) return {};
  const parsed = {};
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*"?([^"]*)"?\s*$/);
    if (match) parsed[match[1]] = match[2];
  }
  return parsed;
}

function createSupabaseFetch(apiKey) {
  return (input, init) => {
    const headers = new Headers(
      typeof Request !== "undefined" && input instanceof Request ? input.headers : undefined,
    );
    if (init?.headers) {
      new Headers(init.headers).forEach((value, key) => headers.set(key, value));
    }
    if (
      (apiKey.startsWith("sb_publishable_") || apiKey.startsWith("sb_secret_")) &&
      headers.get("Authorization") === `Bearer ${apiKey}`
    ) {
      headers.delete("Authorization");
    }
    headers.set("apikey", apiKey);
    return fetch(input, { ...init, headers });
  };
}

async function findAuthUserByEmail(admin, email, maxPages = 20) {
  const target = email.toLowerCase();
  for (let page = 1; page <= maxPages; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(`Failed to list auth users: ${error.message}`);
    const users = data?.users ?? [];
    const found = users.find((u) => u.email?.toLowerCase() === target);
    if (found) return found;
    if (users.length < 200) break;
  }
  return null;
}

async function main() {
  const dotEnv = loadDotEnv();
  const supabaseUrl = (process.env.SUPABASE_URL || dotEnv.SUPABASE_URL || "").trim();
  const secretKey = (
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    dotEnv.SUPABASE_SECRET_KEY ||
    dotEnv.SUPABASE_SERVICE_ROLE_KEY ||
    ""
  ).trim();

  const adminEmail = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD || "";
  const adminName = (process.env.ADMIN_NAME || "Honda Admin").trim();
  const workspaceName = (process.env.WORKSPACE_NAME || "Honda").trim();
  const workspaceSlug = (process.env.WORKSPACE_SLUG || "honda").trim().toLowerCase();
  const workspaceTimezone = (process.env.WORKSPACE_TZ || "Asia/Kolkata").trim();

  if (!supabaseUrl || !secretKey) {
    throw new Error("Missing SUPABASE_URL or SUPABASE_SECRET_KEY in environment / .env.");
  }
  if (!adminEmail || !adminPassword) {
    throw new Error("Set ADMIN_EMAIL and ADMIN_PASSWORD environment variables before running.");
  }
  if (adminPassword.length < 6) {
    throw new Error("ADMIN_PASSWORD must be at least 6 characters.");
  }

  const admin = createClient(supabaseUrl, secretKey, {
    global: { fetch: createSupabaseFetch(secretKey) },
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
  });

  // 1. Idempotently create or update the Supabase Auth admin user (no duplicates)
  let authUser = await findAuthUserByEmail(admin, adminEmail);
  let userAction = "verified_existing";

  if (!authUser) {
    const { data, error } = await admin.auth.admin.createUser({
      email: adminEmail,
      password: adminPassword,
      email_confirm: true,
      user_metadata: { full_name: adminName },
    });
    if (error || !data?.user) {
      throw new Error(`Failed to create auth user: ${error?.message ?? "unknown error"}`);
    }
    authUser = data.user;
    userAction = "created";
  } else {
    const { data, error } = await admin.auth.admin.updateUserById(authUser.id, {
      password: adminPassword,
      email_confirm: true,
      user_metadata: {
        ...(authUser.user_metadata ?? {}),
        full_name: adminName,
      },
    });
    if (error || !data?.user) {
      throw new Error(`Failed to update existing auth user: ${error?.message ?? "unknown error"}`);
    }
    authUser = data.user;
  }

  // 2. Ensure matching profile record exists and has full_name
  const { error: profileErr } = await admin
    .from("profiles")
    .upsert({ id: authUser.id, full_name: adminName }, { onConflict: "id" });
  if (profileErr) {
    throw new Error(`Failed to upsert profile: ${profileErr.message}`);
  }

  // 3. Assign platform_admin role idempotently in public.user_roles
  const { error: roleErr } = await admin
    .from("user_roles")
    .upsert({ user_id: authUser.id, role: "platform_admin" }, { onConflict: "user_id,role" });
  if (roleErr) {
    throw new Error(`Failed to assign platform_admin role: ${roleErr.message}`);
  }

  // 4. Ensure initial Honda workspace exists without duplicating
  let workspace;
  let workspaceAction = "verified_existing";
  const { data: existingWs, error: wsLookupErr } = await admin
    .from("workspaces")
    .select("id, name, slug, is_active")
    .ilike("slug", workspaceSlug)
    .maybeSingle();

  if (wsLookupErr) {
    throw new Error(`Failed to look up workspace: ${wsLookupErr.message}`);
  }

  if (existingWs) {
    workspace = existingWs;
    if (existingWs.is_active === false) {
      const { error: actErr } = await admin
        .from("workspaces")
        .update({ is_active: true })
        .eq("id", existingWs.id);
      if (actErr) throw new Error(`Failed to reactivate workspace: ${actErr.message}`);
    }
  } else {
    const { data: createdWs, error: wsCreateErr } = await admin
      .from("workspaces")
      .insert({
        name: workspaceName,
        slug: workspaceSlug,
        timezone: workspaceTimezone,
        is_active: true,
      })
      .select("id, name, slug, is_active")
      .single();
    if (wsCreateErr || !createdWs) {
      throw new Error(`Failed to create workspace: ${wsCreateErr?.message ?? "unknown error"}`);
    }
    workspace = createdWs;
    workspaceAction = "created";
  }

  // 5. Assign workspace admin membership idempotently
  const { error: memErr } = await admin
    .from("workspace_members")
    .upsert(
      { workspace_id: workspace.id, user_id: authUser.id, role: "admin" },
      { onConflict: "workspace_id,user_id" },
    );
  if (memErr) {
    throw new Error(`Failed to assign workspace admin membership: ${memErr.message}`);
  }

  // 6. Verify modules seeded on the workspace
  const { data: mods, error: modsErr } = await admin
    .from("workspace_modules")
    .select("module_key, enabled")
    .eq("workspace_id", workspace.id);
  if (modsErr) {
    throw new Error(`Failed to verify workspace modules: ${modsErr.message}`);
  }

  console.log(
    JSON.stringify(
      {
        status: "ok",
        authUser: {
          id: authUser.id,
          email: authUser.email,
          emailConfirmed: Boolean(authUser.email_confirmed_at),
          action: userAction,
        },
        profile: { id: authUser.id, full_name: adminName },
        platformRole: "platform_admin",
        workspace: {
          id: workspace.id,
          name: workspace.name,
          slug: workspace.slug,
          action: workspaceAction,
          memberRole: "admin",
          enabledModules: (mods ?? []).filter((m) => m.enabled).map((m) => m.module_key),
        },
      },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error("Admin setup failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
