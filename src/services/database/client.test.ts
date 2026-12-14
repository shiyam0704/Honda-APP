import { describe, expect, it, vi } from "vitest";
import {
  createSupabaseFetch,
  isPlaceholderEnvValue,
  resolveBrowserSupabaseConfig,
} from "./client";

describe("Supabase browser environment configuration", () => {
  it("detects empty and placeholder values", () => {
    expect(isPlaceholderEnvValue("")).toBe(true);
    expect(isPlaceholderEnvValue("   ")).toBe(true);
    expect(isPlaceholderEnvValue("<PASTE_YOUR_SUPABASE_PUBLISHABLE_KEY>")).toBe(true);
    expect(isPlaceholderEnvValue("<your-supabase-publishable-key>")).toBe(true);
    expect(isPlaceholderEnvValue("your-key-here")).toBe(true);
    expect(isPlaceholderEnvValue("sb_publishable_valid_example_key")).toBe(false);
    expect(isPlaceholderEnvValue("eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.test.sig")).toBe(false);
  });

  it("accepts valid VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY", () => {
    const res = resolveBrowserSupabaseConfig({
      VITE_SUPABASE_URL: "https://example.supabase.co",
      VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_example",
    });
    expect(res.configured).toBe(true);
    if (res.configured) {
      expect(res.url).toBe("https://example.supabase.co");
      expect(res.keySource).toBe("VITE_SUPABASE_PUBLISHABLE_KEY");
    }
  });

  it("falls back to legacy VITE_SUPABASE_ANON_KEY when publishable key is missing or placeholder", () => {
    const res = resolveBrowserSupabaseConfig({
      VITE_SUPABASE_URL: "https://example.supabase.co",
      VITE_SUPABASE_PUBLISHABLE_KEY: "<PASTE_YOUR_SUPABASE_PUBLISHABLE_KEY>",
      VITE_SUPABASE_ANON_KEY: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.payload.sig",
    });
    expect(res.configured).toBe(true);
    if (res.configured) {
      expect(res.keySource).toBe("VITE_SUPABASE_ANON_KEY");
    }
  });

  it("reports missing variables cleanly without exposing values", () => {
    const res = resolveBrowserSupabaseConfig({
      VITE_SUPABASE_URL: "https://example.supabase.co",
      VITE_SUPABASE_PUBLISHABLE_KEY: "<your-supabase-publishable-key>",
    });
    expect(res.configured).toBe(false);
    if (!res.configured) {
      expect(res.missing).toEqual(["VITE_SUPABASE_PUBLISHABLE_KEY (or legacy VITE_SUPABASE_ANON_KEY)"]);
      expect(res.message).not.toContain("<your-supabase-publishable-key>");
    }
  });

  it("rejects server-only secret keys in browser variables", () => {
    const res = resolveBrowserSupabaseConfig({
      VITE_SUPABASE_URL: "https://example.supabase.co",
      VITE_SUPABASE_PUBLISHABLE_KEY: "sb_secret_should_never_be_in_browser",
    });
    expect(res.configured).toBe(false);
    if (!res.configured) {
      expect(res.message).toContain("never a server-only secret key");
      expect(res.message).not.toContain("sb_secret_should_never_be_in_browser");
    }
  });

  it("strips Bearer auth header for opaque publishable keys but preserves it for legacy JWT anon keys", async () => {
    const mockFetch = vi.fn().mockResolvedValue(new Response("{}"));
    vi.stubGlobal("fetch", mockFetch);

    try {
      const opaqueKey = "sb_publishable_opaque_key";
      const opaqueFetch = createSupabaseFetch(opaqueKey);
      await opaqueFetch("https://example.supabase.co/auth/v1/user", {
        headers: { Authorization: `Bearer ${opaqueKey}` },
      });
      const opaqueHeaders = mockFetch.mock.calls[0][1].headers as Headers;
      expect(opaqueHeaders.get("apikey")).toBe(opaqueKey);
      expect(opaqueHeaders.get("Authorization")).toBeNull();

      const jwtKey = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.payload.sig";
      const jwtFetch = createSupabaseFetch(jwtKey);
      await jwtFetch("https://example.supabase.co/auth/v1/user", {
        headers: { Authorization: `Bearer ${jwtKey}` },
      });
      const jwtHeaders = mockFetch.mock.calls[1][1].headers as Headers;
      expect(jwtHeaders.get("apikey")).toBe(jwtKey);
      expect(jwtHeaders.get("Authorization")).toBe(`Bearer ${jwtKey}`);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
