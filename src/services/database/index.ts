// Centralized browser-safe database service exports.
// NOTE: `server.ts` is intentionally NOT re-exported here so privileged server clients
// can never accidentally enter client bundles.

export * from "./types/database.types";
export {
  SupabaseConfigurationError,
  getBrowserSupabaseConfigStatus,
  isBrowserSupabaseConfigured,
  type BrowserSupabaseConfigStatus,
} from "./client";
export * from "./queryService";
export * from "./mutations";
export * from "./storage";

export * from "./queries/auth.queries";
export * from "./queries/workspaces.queries";
export * from "./queries/dealers.queries";
export * from "./queries/users.queries";
export * from "./queries/vehicles.queries";
export * from "./queries/inventory.queries";
export * from "./queries/dispatch.queries";
export * from "./queries/loadPlans.queries";
export * from "./queries/sales.queries";
export * from "./queries/tasks.queries";
export * from "./queries/reports.queries";
