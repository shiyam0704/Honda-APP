export type AppRole = "admin" | "senior_manager" | "general_manager" | "manager" | "executive" | "officer" | "staff";

export interface RoleDef {
  key: AppRole;
  label: string;
  tagline: string;
}

export const ROLES: RoleDef[] = [
  { key: "admin", label: "Admin", tagline: "Full control" },
  { key: "senior_manager", label: "Senior Manager", tagline: "Admin-like" },
  { key: "general_manager", label: "General Manager", tagline: "Cross-dept" },
  { key: "manager", label: "Manager", tagline: "Dept-level" },
  { key: "executive", label: "Executive", tagline: "Assigned modules" },
  { key: "officer", label: "Officer", tagline: "Limited create" },
  { key: "staff", label: "Staff", tagline: "View mostly" },
];

/** Roles that can be handed out from the employee page / import (Admin excluded). */
export const ASSIGNABLE_ROLES: RoleDef[] = ROLES.filter((r) => r.key !== "admin");

/** Seniority rank, 0 = highest. Lower rank may assign strictly higher ranks. */
export const ROLE_RANK: Record<AppRole, number> = {
  admin: 0,
  senior_manager: 1,
  general_manager: 2,
  manager: 3,
  executive: 4,
  officer: 5,
  staff: 6,
};

/** Roles a user with `role` may hand out — strictly below their own level. */
export function assignableRolesFor(role: AppRole | null | undefined): RoleDef[] {
  if (!role) return [];
  const rank = ROLE_RANK[role];
  return ASSIGNABLE_ROLES.filter((r) => ROLE_RANK[r.key] > rank);
}

/** True when `target` is at or above `actor` in seniority (so it may not be set). */
export function outranks(actor: AppRole | null | undefined, target: AppRole | null | undefined): boolean {
  if (!target) return false;
  if (!actor) return true;
  return ROLE_RANK[target] <= ROLE_RANK[actor];
}




export const MANAGER_ROLES: AppRole[] = ["admin", "senior_manager"];
export const isManagerRole = (r: AppRole | null | undefined) => !!r && MANAGER_ROLES.includes(r);

export interface Permission {
  key: string;
  label: string;
  description: string;
  group: string;
}

export const PERMISSION_GROUP_ORDER = [
  "Dashboard",
  "Tasks",
  "Sales",
  "Leads (App data)",
  "Stocks",
  "Purchases",
  "Products",
  "Employees",
  "Locations",
  "Settings",
] as const;


export const PERMISSIONS: Permission[] = [
  // Dashboard
  { key: "dashboard.view", group: "Dashboard", label: "View dashboard", description: "Company KPIs and analytics" },
  { key: "dashboard.self", group: "Dashboard", label: "My dashboard", description: "Personal dashboard for front-line staff" },
  { key: "uploads.view", group: "Dashboard", label: "Upload hub", description: "Open the Upload menu (needs an import permission too)" },

  // Tasks
  { key: "tasks.view", group: "Tasks", label: "Open Tasks", description: "See the to-do list and tasks assigned to them" },
  { key: "tasks.manage", group: "Tasks", label: "Manage own tasks", description: "Create, edit, tick off and delete tasks" },
  { key: "tasks.assign", group: "Tasks", label: "Assign tasks to others", description: "Delegate tasks to staff, filtered by department" },

  // Sales
  { key: "sales.view", group: "Sales", label: "Open Sales", description: "Access the Sales menu" },
  { key: "sales.dashboard.view", group: "Sales", label: "Sales dashboard", description: "Sales KPIs, trends & funnel" },
  { key: "sales.search.view", group: "Sales", label: "Stock search", description: "Company-wide stock lookup" },
  { key: "sales.bookings.view", group: "Sales", label: "View bookings", description: "See customer bookings" },
  { key: "sales.bookings.manage", group: "Sales", label: "Manage bookings", description: "Create & edit bookings" },
  { key: "sales.bookings.delete", group: "Sales", label: "Delete bookings", description: "Remove bookings" },
  { key: "sales.allocations.view", group: "Sales", label: "View allocations", description: "See unit allocations" },
  { key: "sales.allocations.manage", group: "Sales", label: "Manage allocations", description: "Allocate & release vehicle units" },
  { key: "sales.allocations.delete", group: "Sales", label: "Delete allocations", description: "Remove allocation records" },
  { key: "sales.invoices.view", group: "Sales", label: "View invoices", description: "See sale invoices" },
  { key: "sales.invoices.manage", group: "Sales", label: "Manage invoices", description: "Create & edit invoices" },
  { key: "sales.invoices.delete", group: "Sales", label: "Delete invoices", description: "Remove invoices" },
  { key: "sales.insurance.view", group: "Sales", label: "View insurance", description: "See insurance policies" },
  { key: "sales.insurance.manage", group: "Sales", label: "Manage insurance", description: "Create & edit insurance policies" },
  { key: "sales.insurance.delete", group: "Sales", label: "Delete insurance", description: "Remove insurance policies" },
  { key: "sales.registrations.view", group: "Sales", label: "View registrations", description: "See RTO records" },
  { key: "sales.registrations.manage", group: "Sales", label: "Manage registrations", description: "Create & edit RTO records" },
  { key: "sales.registrations.delete", group: "Sales", label: "Delete registrations", description: "Remove RTO records" },
  { key: "sales.customers.view", group: "Sales", label: "View customers", description: "See the customer master" },
  { key: "sales.customers.manage", group: "Sales", label: "Manage customers", description: "Create & edit customer records" },
  { key: "sales.customers.delete", group: "Sales", label: "Delete customers", description: "Remove customer records" },
  { key: "sales.archive.view", group: "Sales", label: "Sales archive", description: "Search completed sales from earlier months" },
  { key: "sales.retail.view", group: "Sales", label: "View retail units", description: "See invoiced & retailed vehicle units" },
  { key: "audit.view", group: "Sales", label: "View audit history", description: "See who added, changed or removed invoices, insurance & registrations" },


  // Leads (App data) — enquiries uploaded from the external lead app
  { key: "leads.view", group: "Leads (App data)", label: "View enquiries", description: "See enquiry data uploaded from the lead app" },
  { key: "leads.manage", group: "Leads (App data)", label: "Manage enquiries", description: "Edit uploaded enquiry records" },
  { key: "leads.delete", group: "Leads (App data)", label: "Delete enquiries", description: "Remove uploaded enquiry records" },
  { key: "leads.report", group: "Leads (App data)", label: "Leads dashboard", description: "Funnel, conversion & executive scorecard" },
  { key: "leads.import", group: "Leads (App data)", label: "Upload lead Excel", description: "Import the daily enquiry export from the lead app" },

  // Stocks
  { key: "stocks.view", group: "Stocks", label: "Open Stocks", description: "Access the Stocks menu" },
  { key: "stocks.dashboard.view", group: "Stocks", label: "Stock dashboard", description: "Stock KPIs, dealer & branch charts" },
  { key: "stocks.current.view", group: "Stocks", label: "Current stock", description: "Live on-hand stock & unit lookup" },
  { key: "stocks.aged.view", group: "Stocks", label: "Aged stock", description: "Ageing analysis & oldest stock" },
  { key: "stocks.current.manage", group: "Stocks", label: "Change spot", description: "Change operational location (spot) of units" },
  { key: "stocks.units.manage", group: "Stocks", label: "Manage vehicle units", description: "Edit unit details, book & receive" },
  { key: "stocks.transfers.view", group: "Stocks", label: "View transfers", description: "See stock transfers" },
  { key: "stocks.transfers.manage", group: "Stocks", label: "Manage transfers", description: "Create & post transfers" },

  // Purchases
  { key: "purchases.view", group: "Purchases", label: "Open Purchases", description: "Access the Purchases menu" },
  { key: "purchases.manage", group: "Purchases", label: "Manage purchases", description: "Create, edit & receive purchases" },
  { key: "purchases.delete", group: "Purchases", label: "Delete purchases", description: "Remove purchase records" },
  { key: "purchases.request.view", group: "Purchases", label: "View requests", description: "See purchase requests" },
  { key: "purchases.request.manage", group: "Purchases", label: "Manage requests", description: "Create & edit requests" },
  { key: "purchases.request.approve", group: "Purchases", label: "Approve requests", description: "Approve or reject requests" },
  { key: "purchases.order.view", group: "Purchases", label: "View orders", description: "See purchase orders" },
  { key: "purchases.order.manage", group: "Purchases", label: "Manage orders", description: "Create & edit orders" },
  { key: "purchases.order.approve", group: "Purchases", label: "Approve orders", description: "Approve or reject orders" },
  { key: "purchases.loadplan.view", group: "Purchases", label: "View load plans", description: "See load plans" },
  { key: "purchases.loadplan.manage", group: "Purchases", label: "Manage load plans", description: "Create & edit load plans" },
  { key: "purchases.loadplan.approve", group: "Purchases", label: "Approve load plans", description: "Approve or reject load plans" },
  { key: "purchases.data.view", group: "Purchases", label: "View purchase data", description: "See received unit data" },
  { key: "purchases.data.manage", group: "Purchases", label: "Manage purchase data", description: "Import & sync stock files" },
  { key: "purchases.transit.upload", group: "Purchases", label: "Upload in-transit stock file", description: "Import supplier in-transit vehicle files" },

  // Products
  { key: "products.view", group: "Products", label: "View products", description: "See catalog, models, variants & colours" },
  { key: "products.manage", group: "Products", label: "Manage products", description: "Create, edit & delete catalog items" },
  { key: "products.catalogue.view", group: "Products", label: "View product catalogue", description: "See model picture cards" },
  { key: "products.catalogue.manage", group: "Products", label: "Manage product catalogue", description: "Upload model photos & descriptions" },
  { key: "products.usp.view", group: "Products", label: "View selling points", description: "See selling points & model comparison" },
  { key: "products.usp.manage", group: "Products", label: "Manage selling points", description: "Add, edit, reorder & delete selling points" },
  { key: "products.offers.view", group: "Products", label: "View offers", description: "See current and past offers" },
  { key: "products.offers.manage", group: "Products", label: "Manage offers", description: "Create, edit & delete offers" },

  // Employees
  { key: "employees.view", group: "Employees", label: "View employees", description: "See staff directory" },
  { key: "employees.manage", group: "Employees", label: "Manage employees", description: "Create, edit, deactivate" },
  { key: "employees.logins", group: "Employees", label: "Manage employee logins", description: "Create logins, set passwords & roles" },
  { key: "departments.view", group: "Employees", label: "View departments", description: "See org structure" },
  { key: "departments.manage", group: "Employees", label: "Manage departments", description: "Create, edit, delete" },

  // Locations
  { key: "locations.view", group: "Locations", label: "View locations", description: "See dealers & branches" },
  { key: "locations.manage", group: "Locations", label: "Manage locations", description: "Create, edit, delete" },

  // Settings
  { key: "settings.company", group: "Settings", label: "Company settings", description: "Name, slug, timezone, branding & app install" },
  { key: "settings.appearance", group: "Settings", label: "Appearance", description: "Theme, colour mode & contrast for everyone" },
  { key: "settings.roles", group: "Settings", label: "Roles & permissions", description: "Edit this page" },
  { key: "settings.users", group: "Settings", label: "Manage users", description: "Change member roles" },
  { key: "settings.purchases", group: "Settings", label: "Purchase settings", description: "Numbering & approval configuration" },
  { key: "settings.product_categories.view", group: "Settings", label: "View product categories", description: "See the Product Categories master in Settings" },
  { key: "settings.product_categories.manage", group: "Settings", label: "Manage product categories", description: "Add, edit, activate and deactivate product categories" },
  { key: "settings.modules", group: "Settings", label: "Module toggles", description: "Enable/disable modules" },
];

/** Permission keys removed from the app; grants for these are cleaned up. */
export const RETIRED_PERMISSIONS = [
  "sales.manage",
  "sales.delete",
  "stocks.adjust",
  "stocks.search.view",
  "stocks.ledger.view",
  "leads.convert",
  "sales.leads.view",
  "sales.leads.manage",
  "sales.leads.delete",
  "sales.leads.convert",
  "assistant.use",
  "service.view",
  "service.manage",
  "service.appointments.manage",
  "service.followups.manage",
  "service.complaints.manage",
  "service.feedback.manage",
  "settings.service",
  "marketing.view",
  "marketing.manage",
] as const;


/** Default grants per role, used when seeding a new company. */
export const DEFAULT_ROLE_PERMISSIONS: Record<Exclude<AppRole, "admin">, string[]> = {
  senior_manager: PERMISSIONS.map((p) => p.key).filter((k) => k !== "dashboard.self"),
  general_manager: PERMISSIONS.map((p) => p.key).filter(
    (k) => !["settings.roles", "settings.modules", "settings.company", "settings.appearance", "dashboard.self"].includes(k) && !k.endsWith(".delete"),
  ),
  manager: PERMISSIONS.map((p) => p.key).filter(
    (k) =>
      (!k.startsWith("settings.") ||
        k === "settings.product_categories.view" ||
        k === "settings.product_categories.manage") &&
      !k.endsWith(".delete") &&
      !k.endsWith(".approve") &&
      !["locations.manage", "departments.manage", "employees.manage", "employees.logins", "audit.view", "dashboard.self"].includes(k),
  ),
  executive: [
    "sales.view", "sales.dashboard.view", "sales.search.view",
    "sales.bookings.view", "sales.bookings.manage",
    "sales.allocations.view", "sales.allocations.manage",
    "sales.invoices.view", "sales.invoices.manage",
    "sales.insurance.view", "sales.insurance.manage",
    "sales.registrations.view", "sales.registrations.manage",
    "sales.customers.view", "sales.customers.manage",
    "leads.view", "sales.retail.view", "dashboard.self",
    "tasks.view", "tasks.manage",
    "products.catalogue.view", "products.usp.view", "products.offers.view",

  ],
  officer: [
    "products.view", "products.catalogue.view", "products.usp.view", "products.offers.view",
    "settings.product_categories.view",
    "stocks.view", "stocks.current.view",
    "purchases.view", "purchases.request.view", "purchases.request.manage",
    "sales.view", "sales.search.view",
    "sales.bookings.view", "sales.bookings.manage",
    "sales.insurance.view",
    "sales.customers.view", "sales.customers.manage",
    "dashboard.self", "tasks.view", "tasks.manage",

  ],
  staff: [
    "products.view", "products.catalogue.view", "products.usp.view", "products.offers.view",
    "settings.product_categories.view",
    "stocks.view", "stocks.current.view",
    "purchases.view", "purchases.request.view",
    "sales.view", "sales.search.view", "sales.bookings.view",
    "sales.invoices.view", "sales.insurance.view", "sales.registrations.view", "sales.customers.view",
    "dashboard.self", "tasks.view", "tasks.manage",

  ],
};
