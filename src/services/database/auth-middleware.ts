import { createMiddleware } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { createClient } from "@supabase/supabase-js";
import {
  createSupabaseFetch,
  isPlaceholderEnvValue,
  isValidHttpUrl,
  SupabaseConfigurationError,
} from "./client";
import type { DbClient } from "./types/database.types";

export interface AuthenticatedContext {
  db: DbClient;
  userId: string;
  claims: Record<string, unknown>;
}

function firstValidEnv(candidates: readonly (string | undefined)[]): string {
  for (const raw of candidates) {
    const trimmed = (raw ?? "").trim();
    if (!isPlaceholderEnvValue(trimmed)) return trimmed;
  }
  return "";
}

/**
 * Centralized server-function authentication middleware backed by Supabase Auth.
 * Validates the caller's Bearer JWT and injects a user-scoped RLS client.
 */
export const requireAuth = createMiddleware({ type: "function" }).server(async ({ next }) => {
  const url = firstValidEnv([process.env.SUPABASE_URL, process.env.VITE_SUPABASE_URL]);
  const publishableKey = firstValidEnv([
    process.env.SUPABASE_PUBLISHABLE_KEY,
    process.env.SUPABASE_ANON_KEY,
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY,
    process.env.VITE_SUPABASE_ANON_KEY,
  ]);
  const urlValid = Boolean(url) && isValidHttpUrl(url);

  if (!urlValid || !publishableKey) {
    const missing = [
      ...(!urlValid ? ["SUPABASE_URL"] : []),
      ...(!publishableKey ? ["SUPABASE_PUBLISHABLE_KEY (or SUPABASE_ANON_KEY)"] : []),
    ];
    const message = `Missing Supabase environment variable(s): ${missing.join(", ")}.`;
    console.error(`[Supabase] ${message}`);
    throw new SupabaseConfigurationError(message, missing);
  }

  const request = getRequest();
  if (!request?.headers) {
    throw new Error("Unauthorized: No request headers available");
  }

  const authHeader = request.headers.get("authorization");
  if (!authHeader) {
    throw new Error("Unauthorized: No authorization header provided");
  }
  if (!authHeader.startsWith("Bearer ")) {
    throw new Error("Unauthorized: Only Bearer tokens are supported");
  }

  const token = authHeader.slice(7).trim();
  if (!token || token.split(".").length !== 3) {
    throw new Error("Unauthorized: Invalid token");
  }

  const client = createClient(url, publishableKey, {
    global: {
      fetch: createSupabaseFetch(publishableKey),
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
    auth: {
      storage: undefined,
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  let userId = "";
  let claims: Record<string, unknown> = {};

  if (typeof client.auth.getClaims === "function") {
    const { data, error } = await client.auth.getClaims(token);
    if (error || !data?.claims?.sub) {
      throw new Error("Unauthorized: Invalid token");
    }
    userId = String(data.claims.sub);
    claims = data.claims as Record<string, unknown>;
  } else {
    const { data, error } = await client.auth.getUser(token);
    if (error || !data?.user?.id) {
      throw new Error("Unauthorized: Invalid token");
    }
    userId = data.user.id;
    claims = { sub: data.user.id, email: data.user.email };
  }

  return next({
    context: {
      db: client as unknown as DbClient,
      userId,
      claims,
    } satisfies AuthenticatedContext,
  });
});
