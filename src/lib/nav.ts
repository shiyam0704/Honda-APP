import {
  LayoutDashboard, Workflow, UserRound, Settings, UploadCloud, ListTodo, type LucideIcon,
} from "lucide-react";

import { MODULES, type ModuleKey } from "./modules";

export interface NavEntry {
  key: string;
  label: string;
  icon: LucideIcon;
  /** Path suffix under /c/<slug> */
  path: string;
  /** Permission required to see this entry */
  perm: string;
  /** Optional module toggle required as well */
  module?: ModuleKey;
}

const moduleByKey = new Map(MODULES.map((m) => [m.key, m] as const));

function modEntry(key: ModuleKey): NavEntry | null {
  const m = moduleByKey.get(key);
  if (!m) return null;
  return { key: m.key, label: m.label, icon: m.icon, path: m.path, perm: m.viewPerm, module: m.key };
}

/** Top-level navigation, in display order. */
export const NAV_ENTRIES: NavEntry[] = [
  { key: "dashboard", label: "Dashboard", icon: LayoutDashboard, path: "/dashboard", perm: "dashboard.view" },
  { key: "flow-dashboard", label: "Flow Dashboard", icon: Workflow, path: "/flow-dashboard", perm: "dashboard.view" },
  { key: "my-dashboard", label: "My Dashboard", icon: UserRound, path: "/my-dashboard", perm: "dashboard.self" },
  { key: "tasks", label: "Tasks", icon: ListTodo, path: "/tasks", perm: "tasks.view" },
  { key: "uploads", label: "Upload", icon: UploadCloud, path: "/uploads", perm: "uploads.view" },

  modEntry("sales"),
  modEntry("leads"),
  modEntry("stocks"),
  modEntry("purchases"),
  modEntry("products"),
  modEntry("employees"),
  { key: "settings", label: "Settings", icon: Settings, path: "/settings", perm: "settings.view" },
].filter((n): n is NavEntry => !!n);

/**
 * Permission required for every company page, keyed by the path suffix under
 * /c/<slug>. Longest matching prefix wins. Pages not listed are open to any member.
 */
export const ROUTE_PERMISSIONS: Record<string, string> = {
  "/dashboard": "dashboard.view",
  "/flow-dashboard": "dashboard.view",
  "/my-dashboard": "dashboard.self",
  "/tasks": "tasks.view",
  "/tasks/my": "tasks.view",
  "/tasks/assigned": "tasks.assign",
  "/uploads": "uploads.view",
  "/uploads/calls": "leads.import",
  "/uploads/call-vs-followup": "leads.view",

  "/uploads/insurance": "sales.insurance.manage",
  "/uploads/registration": "sales.registrations.manage",
  "/products": "products.view",
  "/products/details": "products.view",
  "/products/catalogue": "products.catalogue.view",
  "/products/usp": "products.usp.view",
  "/products/offers": "products.offers.view",

  "/employees": "employees.view",
  "/employees/basic": "employees.view",

  "/leads": "leads.view",
  "/leads/details": "leads.view",
  "/leads/dashboard": "leads.report",
  "/leads/executive": "leads.report",
  "/leads/duration": "leads.report",
  "/leads/upload": "leads.import",


  "/sales": "sales.view",
  "/sales/dashboard": "sales.dashboard.view",
  "/sales/search": "sales.search.view",
  "/sales/bookings": "sales.bookings.view",
  "/sales/allocations": "sales.allocations.view",
  "/sales/customers": "sales.customers.view",
  "/sales/invoices": "sales.invoices.view",
  "/sales/insurance": "sales.insurance.view",
  "/sales/registrations": "sales.registrations.view",
  "/sales/retail": "sales.retail.view",
  "/sales/audit": "audit.view",
  "/sales/archive": "sales.archive.view",


  "/stocks": "stocks.view",
  "/stocks/dashboard": "stocks.dashboard.view",
  "/stocks/current": "stocks.current.view",
  "/stocks/spot": "stocks.current.view",
  "/stocks/free-stock": "stocks.current.view",
  "/stocks/aged": "stocks.aged.view",
  "/stocks/units": "stocks.current.view",
  "/stocks/transfers": "stocks.transfers.view",

  "/purchases": "purchases.view",
  "/purchases/load-plans": "purchases.loadplan.view",
  "/purchases/future-stock": "purchases.loadplan.view",
  "/purchases/action-board": "purchases.loadplan.view",
  "/purchases/in-transit": "purchases.data.view",
  "/purchases/data": "purchases.data.view",

  "/settings": "settings.view",
  "/settings/company": "settings.company",
  "/settings/appearance": "settings.appearance",
  "/settings/roles": "settings.roles",
  "/settings/locations": "locations.view",
  "/settings/operational-locations": "locations.view",
  "/settings/departments": "departments.view",
  "/settings/products": "products.view",
  "/settings/product-categories": "settings.product_categories.view",
  "/settings/purchases": "settings.purchases",
};

/** Roles that manage a team — they use the full Dashboard, not the personal one. */
// Access is driven by Roles & Permissions switches.

/** Pseudo-permissions that are derived from other permissions rather than stored. */
export function resolvePermission(
  key: string,
  has: (k: string) => boolean,
  role?: string | null,
): boolean {
  // Personal dashboard: front-line members only; managers and above use Dashboard.
  if (key === "dashboard.self") return role !== "admin" && has("dashboard.self");
  // Upload hub: managers and above only, and only when they hold an import permission.
  if (key === "uploads.view") {
    return (
      has("uploads.view") &&
      (has("leads.import") || has("purchases.transit.upload") || has("purchases.data.manage") ||
        has("sales.invoices.manage") || has("sales.insurance.manage"))
    );
  }
  if (key === "settings.view") {
    return (
      has("settings.company") || has("settings.appearance") || has("settings.roles") ||
      has("settings.users") || has("settings.purchases") || has("settings.modules") ||
      has("settings.product_categories.view") ||
      has("locations.view") || has("departments.view") || has("products.view")
    );
  }
  return has(key);
}

/** Required permission for a full pathname like /c/acme/stocks/transfers. */
export function requiredPermissionForPath(pathname: string, slug: string): string | null {
  const prefix = `/c/${slug}`;
  if (!pathname.startsWith(prefix)) return null;
  let rest = pathname.slice(prefix.length) || "/";
  if (rest.length > 1 && rest.endsWith("/")) rest = rest.slice(0, -1);
  let best: string | null = null;
  let bestLen = -1;
  for (const [path, perm] of Object.entries(ROUTE_PERMISSIONS)) {
    if ((rest === path || rest.startsWith(path + "/")) && path.length > bestLen) {
      best = perm;
      bestLen = path.length;
    }
  }
  return best;
}

/** First page this user is allowed to open, used for post-login landing. */
export function firstAllowedPath(
  slug: string,
  has: (k: string) => boolean,
  hasModule: (k: string) => boolean,
  role?: string | null,
): string {
  for (const n of NAV_ENTRIES) {
    if (n.module && !hasModule(n.module)) continue;
    if (resolvePermission(n.perm, has, role)) return `/c/${slug}${n.path}`;
  }
  return `/c/${slug}/dashboard`;
}
