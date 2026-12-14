import { createClient } from "@supabase/supabase-js";
import type { DbClient } from "./types/database.types";

export class SupabaseConfigurationError extends Error {
  readonly missingVariables: readonly string[];

  constructor(message: string, missingVariables: readonly string[] = []) {
    super(message);
    this.name = "SupabaseConfigurationError";
    this.missingVariables = missingVariables;
  }
}

export type BrowserSupabaseConfigStatus =
  | {
      configured: true;
      url: string;
      keySource: "VITE_SUPABASE_PUBLISHABLE_KEY" | "VITE_SUPABASE_ANON_KEY";
    }
  | {
      configured: false;
      missing: string[];
      message: string;
    };

type ResolvedBrowserSupabaseConfig =
  | {
      configured: true;
      url: string;
      publishableKey: string;
      keySource: "VITE_SUPABASE_PUBLISHABLE_KEY" | "VITE_SUPABASE_ANON_KEY";
    }
  | {
      configured: false;
      missing: string[];
      message: string;
    };

export function isPlaceholderEnvValue(value: string | undefined | null): boolean {
  const trimmed = (value ?? "").trim();
  if (!trimmed) return true;
  if (/^<.*>$/.test(trimmed)) return true;
  if (/^<(PASTE|YOUR|REPLACE)_/i.test(trimmed)) return true;
  if (/^(your[-_]|paste[-_]|replace[-_])/i.test(trimmed)) return true;
  return false;
}

export function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function isOpaqueSupabaseKey(value: string): boolean {
  return value.startsWith("sb_publishable_") || value.startsWith("sb_secret_");
}

function isServerSecretKey(value: string): boolean {
  return value.startsWith("sb_secret_");
}

export function createSupabaseFetch(apiKey: string): typeof fetch {
  return (input, init) => {
    const headers = new Headers(
      typeof Request !== "undefined" && input instanceof Request ? input.headers : undefined,
    );

    if (init?.headers) {
      new Headers(init.headers).forEach((value, key) => headers.set(key, value));
    }

    // Modern Supabase publishable/secret keys are opaque strings, not bearer JWTs.
    // Legacy JWT anon keys keep their Authorization header for PostgREST/GoTrue compatibility.
    if (isOpaqueSupabaseKey(apiKey) && headers.get("Authorization") === `Bearer ${apiKey}`) {
      headers.delete("Authorization");
    }

    headers.set("apikey", apiKey);
    return fetch(input, { ...init, headers });
  };
}

function safeBrowserStorage(): Storage | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    const storage = window.localStorage;
    storage.getItem("__swp_storage_probe__");
    return storage;
  } catch {
    return undefined;
  }
}

export function resolveBrowserSupabaseConfig(env?: {
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_PUBLISHABLE_KEY?: string;
  VITE_SUPABASE_ANON_KEY?: string;
}): ResolvedBrowserSupabaseConfig {
  const source = env ?? {
    VITE_SUPABASE_URL: import.meta.env.VITE_SUPABASE_URL,
    VITE_SUPABASE_PUBLISHABLE_KEY: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
    VITE_SUPABASE_ANON_KEY: import.meta.env.VITE_SUPABASE_ANON_KEY,
  };

  const rawUrl = (source.VITE_SUPABASE_URL ?? "").trim();
  const urlValid = !isPlaceholderEnvValue(rawUrl) && isValidHttpUrl(rawUrl);

  const rawPublishable = (source.VITE_SUPABASE_PUBLISHABLE_KEY ?? "").trim();
  const rawAnon = (source.VITE_SUPABASE_ANON_KEY ?? "").trim();

  const hasPublishable = !isPlaceholderEnvValue(rawPublishable);
  const hasAnon = !isPlaceholderEnvValue(rawAnon);

  const publishableKey = hasPublishable ? rawPublishable : hasAnon ? rawAnon : "";
  const keySource: "VITE_SUPABASE_PUBLISHABLE_KEY" | "VITE_SUPABASE_ANON_KEY" = hasPublishable
    ? "VITE_SUPABASE_PUBLISHABLE_KEY"
    : "VITE_SUPABASE_ANON_KEY";

  if (publishableKey && isServerSecretKey(publishableKey)) {
    const message =
      `Invalid Supabase browser configuration: ${keySource} must use a public publishable/anon key, never a server-only secret key.`;
    return {
      configured: false,
      missing: [keySource],
      message,
    };
  }

  if (!urlValid || !publishableKey) {
    const missing: string[] = [];
    if (!urlValid) missing.push("VITE_SUPABASE_URL");
    if (!publishableKey) missing.push("VITE_SUPABASE_PUBLISHABLE_KEY (or legacy VITE_SUPABASE_ANON_KEY)");

    const message = `Missing Supabase configuration: ${missing.join(", ")}. Set them in .env and restart the dev server.`;
    return {
      configured: false,
      missing,
      message,
    };
  }

  return {
    configured: true,
    url: rawUrl,
    publishableKey,
    keySource,
  };
}

let _loggedConfigError = false;

export function getBrowserSupabaseConfigStatus(): BrowserSupabaseConfigStatus {
  const resolved = resolveBrowserSupabaseConfig();
  if (!resolved.configured) {
    return {
      configured: false,
      missing: resolved.missing,
      message: resolved.message,
    };
  }
  return {
    configured: true,
    url: resolved.url,
    keySource: resolved.keySource,
  };
}

export function isBrowserSupabaseConfigured(): boolean {
  return resolveBrowserSupabaseConfig().configured;
}

function createBrowserSupabaseClient(): DbClient {
  // Browser bundle: only VITE_* vars exist (Vite does not polyfill `process`).
  const resolved = resolveBrowserSupabaseConfig();

  if (!resolved.configured) {
    if (!_loggedConfigError) {
      _loggedConfigError = true;
      console.error(`[Supabase] ${resolved.message}`);
    }
    throw new SupabaseConfigurationError(resolved.message, resolved.missing);
  }

  return createClient(resolved.url, resolved.publishableKey, {
    global: {
      fetch: createSupabaseFetch(resolved.publishableKey),
    },
    auth: {
      storage: safeBrowserStorage(),
      persistSession: true,
      autoRefreshToken: true,
    },
  }) as unknown as DbClient;
}

let _client: DbClient | undefined;

/**
 * Single reusable browser/SSR Supabase client.
 * Internal to `src/services/database/` — UI components should call centralized query/mutation services.
 */
export const supabaseClient: DbClient = new Proxy({} as DbClient, {
  get(_target, prop, receiver) {
    if (!_client) _client = createBrowserSupabaseClient();
    return Reflect.get(_client, prop, receiver);
  },
});
