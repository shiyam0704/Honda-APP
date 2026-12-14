// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { loadEnv, type Plugin } from "vite";

const SERVER_ONLY_SUPABASE_KEYS = [
  "SUPABASE_URL",
  "SUPABASE_PUBLISHABLE_KEY",
  "SUPABASE_ANON_KEY",
  "SUPABASE_SECRET_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
] as const;

function isPlaceholder(value: string | undefined): boolean {
  const trimmed = (value ?? "").trim();
  if (!trimmed) return true;
  if (/^<.*>$/.test(trimmed)) return true;
  if (/^<(PASTE|YOUR|REPLACE)_/i.test(trimmed)) return true;
  if (/^(your[-_]|paste[-_]|replace[-_])/i.test(trimmed)) return true;
  return false;
}

function isValidHttpUrl(value: string | undefined): boolean {
  const trimmed = (value ?? "").trim();
  if (isPlaceholder(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function normalizeUrl(value: string | undefined): string {
  return (value ?? "").trim().replace(/\/+$/, "");
}

/**
 * 1. In local dev/preview (`serve`), hydrates server-side Supabase env vars from `.env*` into
 *    `process.env` without overwriting valid system env vars, without copying placeholders,
 *    and without ever exposing server secrets to the browser bundle.
 * 2. Validates required Supabase environment variable names and URL alignment at startup/build
 *    time without printing credential values.
 */
function supabaseEnvPlugin(): Plugin {
  return {
    name: "swp:supabase-env-validation",
    config(_userConfig, { command, mode }) {
      const env = loadEnv(mode, process.cwd(), "");

      if (command === "serve") {
        for (const key of SERVER_ONLY_SUPABASE_KEYS) {
          const current = process.env[key];
          const fromFile = env[key];
          if (isPlaceholder(current) && !isPlaceholder(fromFile)) {
            process.env[key] = fromFile.trim();
          }
        }
      }

      const viteUrl = env.VITE_SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
      const serverUrl = process.env.SUPABASE_URL ?? env.SUPABASE_URL;
      const vitePubKey = env.VITE_SUPABASE_PUBLISHABLE_KEY ?? process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
      const viteAnonKey = env.VITE_SUPABASE_ANON_KEY ?? process.env.VITE_SUPABASE_ANON_KEY;

      const missingClient: string[] = [];
      if (!isValidHttpUrl(viteUrl)) missingClient.push("VITE_SUPABASE_URL");
      if (isPlaceholder(vitePubKey) && isPlaceholder(viteAnonKey)) {
        missingClient.push("VITE_SUPABASE_PUBLISHABLE_KEY (or VITE_SUPABASE_ANON_KEY)");
      }

      const activeClientKey = !isPlaceholder(vitePubKey) ? vitePubKey?.trim() : viteAnonKey?.trim();
      if (activeClientKey?.startsWith("sb_secret_")) {
        console.error(
          "[Supabase Env] SECURITY ERROR: A server-only secret key was placed in a VITE_ browser variable. Replace it with the public publishable/anon key.",
        );
      } else if (missingClient.length > 0) {
        console.warn(
          `[Supabase Env] Missing or placeholder frontend env variable(s): ${missingClient.join(", ")}. Set them in .env and restart Vite.`,
        );
      }

      if (isValidHttpUrl(viteUrl) && isValidHttpUrl(serverUrl) && normalizeUrl(viteUrl) !== normalizeUrl(serverUrl)) {
        console.warn(
          "[Supabase Env] WARNING: VITE_SUPABASE_URL and SUPABASE_URL point to different URLs. Ensure frontend and backend connect to the same Supabase project.",
        );
      }

      if (command === "serve") {
        const secretKey =
          process.env.SUPABASE_SECRET_KEY ??
          process.env.SUPABASE_SERVICE_ROLE_KEY ??
          env.SUPABASE_SECRET_KEY ??
          env.SUPABASE_SERVICE_ROLE_KEY;
        if (isPlaceholder(secretKey)) {
          console.warn(
            "[Supabase Env] Note: SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY) is not set in .env. Server-side admin endpoints (company creation, branding, and Platform Admin user management) require it.",
          );
        } else if (secretKey?.trim().startsWith("sb_publishable_")) {
          console.error(
            "[Supabase Env] ERROR: SUPABASE_SECRET_KEY appears to be a publishable key instead of a server secret key.",
          );
        }
      }
    },
  };
}

export default defineConfig({
  plugins: [supabaseEnvPlugin()],
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
});
