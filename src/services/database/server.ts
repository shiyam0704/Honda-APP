import { createClient } from "@supabase/supabase-js";
import {
  createSupabaseFetch,
  isPlaceholderEnvValue,
  isValidHttpUrl,
  SupabaseConfigurationError,
} from "./client";
import type { DbClient } from "./types/database.types";

type ResolvedServerSupabaseConfig =
  | {
      configured: true;
      url: string;
      secretKey: string;
      keySource: "SUPABASE_SECRET_KEY" | "SUPABASE_SERVICE_ROLE_KEY";
    }
  | {
      configured: false;
      missing: string[];
      message: string;
    };

function firstValidEnv(candidates: readonly (string | undefined)[]): string {
  for (const raw of candidates) {
    const trimmed = (raw ?? "").trim();
    if (!isPlaceholderEnvValue(trimmed)) return trimmed;
  }
  return "";
}

export function resolveServerSupabaseConfig(
  env: Record<string, string | undefined> = process.env,
): ResolvedServerSupabaseConfig {
  const url = firstValidEnv([env.SUPABASE_URL, env.VITE_SUPABASE_URL]);
  const urlValid = Boolean(url) && isValidHttpUrl(url);

  // SECURITY: Never fall back to VITE_* variables for privileged server keys.
  const rawSecret = (env.SUPABASE_SECRET_KEY ?? "").trim();
  const rawServiceRole = (env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();
  const hasSecret = !isPlaceholderEnvValue(rawSecret);
  const hasServiceRole = !isPlaceholderEnvValue(rawServiceRole);

  const secretKey = hasSecret ? rawSecret : hasServiceRole ? rawServiceRole : "";
  const keySource: "SUPABASE_SECRET_KEY" | "SUPABASE_SERVICE_ROLE_KEY" = hasSecret
    ? "SUPABASE_SECRET_KEY"
    : "SUPABASE_SERVICE_ROLE_KEY";

  if (secretKey && secretKey.startsWith("sb_publishable_")) {
    return {
      configured: false,
      missing: [keySource],
      message: `Invalid server Supabase configuration: ${keySource} must use a server secret/service_role key, not a browser publishable key.`,
    };
  }

  if (!urlValid || !secretKey) {
    const missing = [
      ...(!urlValid ? ["SUPABASE_URL"] : []),
      ...(!secretKey ? ["SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY)"] : []),
    ];
    return {
      configured: false,
      missing,
      message: `Missing server Supabase configuration: ${missing.join(", ")}. Set them in server environment variables (.env) and restart the server.`,
    };
  }

  return {
    configured: true,
    url,
    secretKey,
    keySource,
  };
}

let _loggedAdminConfigError = false;

function createAdminSupabaseClient(): DbClient {
  const resolved = resolveServerSupabaseConfig(process.env);

  if (!resolved.configured) {
    if (!_loggedAdminConfigError) {
      _loggedAdminConfigError = true;
      console.error(`[Supabase] ${resolved.message}`);
    }
    throw new SupabaseConfigurationError(resolved.message, resolved.missing);
  }

  _loggedAdminConfigError = false;

  return createClient(resolved.url, resolved.secretKey, {
    global: {
      fetch: createSupabaseFetch(resolved.secretKey),
    },
    auth: {
      storage: undefined,
      persistSession: false,
      autoRefreshToken: false,
    },
  }) as unknown as DbClient;
}

let _admin: DbClient | undefined;

/**
 * Server-side privileged Supabase client (bypasses RLS).
 * SECURITY: Dynamically import inside server handlers only — never import in client bundles.
 */
export const supabaseAdmin: DbClient = new Proxy({} as DbClient, {
  get(_target, prop, receiver) {
    if (!_admin) _admin = createAdminSupabaseClient();
    return Reflect.get(_admin, prop, receiver);
  },
});
