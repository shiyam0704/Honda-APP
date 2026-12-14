import { createMiddleware } from "@tanstack/react-start";
import { supabaseClient } from "./client";

/**
 * Global client middleware registered in src/start.ts so every TanStack Start
 * server function RPC automatically carries the signed-in user's Bearer JWT.
 */
export const attachAuth = createMiddleware({ type: "function" }).client(async ({ next }) => {
  try {
    const { data } = await supabaseClient.auth.getSession();
    const token = data.session?.access_token;
    return next({
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
  } catch {
    return next({ headers: {} });
  }
});
