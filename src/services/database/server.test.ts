import { describe, expect, it } from "vitest";
import { resolveServerSupabaseConfig } from "./server";

describe("Supabase server admin configuration", () => {
  it("accepts SUPABASE_URL and SUPABASE_SECRET_KEY", () => {
    const res = resolveServerSupabaseConfig({
      SUPABASE_URL: "https://example.supabase.co",
      SUPABASE_SECRET_KEY: "sb_secret_example_server_key",
    });
    expect(res.configured).toBe(true);
    if (res.configured) {
      expect(res.url).toBe("https://example.supabase.co");
      expect(res.keySource).toBe("SUPABASE_SECRET_KEY");
    }
  });

  it("falls back to legacy SUPABASE_SERVICE_ROLE_KEY when SUPABASE_SECRET_KEY is placeholder", () => {
    const res = resolveServerSupabaseConfig({
      SUPABASE_URL: "https://example.supabase.co",
      SUPABASE_SECRET_KEY: "<PASTE_YOUR_SUPABASE_SECRET_KEY>",
      SUPABASE_SERVICE_ROLE_KEY: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.service_role.sig",
    });
    expect(res.configured).toBe(true);
    if (res.configured) {
      expect(res.keySource).toBe("SUPABASE_SERVICE_ROLE_KEY");
    }
  });

  it("never falls back to VITE_* variables for secret keys", () => {
    const res = resolveServerSupabaseConfig({
      VITE_SUPABASE_URL: "https://example.supabase.co",
      VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_example",
      SUPABASE_SECRET_KEY: "<PASTE_YOUR_SUPABASE_SECRET_KEY>",
    });
    expect(res.configured).toBe(false);
    if (!res.configured) {
      expect(res.missing).toEqual(["SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY)"]);
    }
  });

  it("rejects browser publishable keys placed in SUPABASE_SECRET_KEY", () => {
    const res = resolveServerSupabaseConfig({
      SUPABASE_URL: "https://example.supabase.co",
      SUPABASE_SECRET_KEY: "sb_publishable_wrong_key",
    });
    expect(res.configured).toBe(false);
    if (!res.configured) {
      expect(res.message).toContain("not a browser publishable key");
      expect(res.message).not.toContain("sb_publishable_wrong_key");
    }
  });
});
