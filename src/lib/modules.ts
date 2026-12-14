import { MapPin, Building2, Users, Package, Boxes, ShoppingCart, Receipt, Target, type LucideIcon } from "lucide-react";

export type ModuleKey =
  | "locations"
  | "departments"
  | "employees"
  | "products"
  | "stocks"
  | "purchases"
  | "sales"
  | "leads";

export interface ModuleDef {
  key: ModuleKey;
  label: string;
  description: string;
  icon: LucideIcon;
  path: string;
  viewPerm: string;
}

export const MODULES: ModuleDef[] = [
  { key: "locations", label: "Locations", description: "Branches & warehouses", icon: MapPin, path: "/locations", viewPerm: "locations.view" },
  { key: "departments", label: "Departments", description: "Company org structure", icon: Building2, path: "/departments", viewPerm: "departments.view" },
  { key: "employees", label: "Employees", description: "Staff directory", icon: Users, path: "/employees", viewPerm: "employees.view" },
  { key: "products", label: "Products", description: "Catalog & pricing", icon: Package, path: "/products", viewPerm: "products.view" },
  { key: "stocks", label: "Stocks", description: "Inventory levels", icon: Boxes, path: "/stocks", viewPerm: "stocks.view" },
  { key: "purchases", label: "Purchases", description: "Supplier orders", icon: ShoppingCart, path: "/purchases", viewPerm: "purchases.view" },
  { key: "sales", label: "Sales", description: "Customer orders", icon: Receipt, path: "/sales", viewPerm: "sales.view" },
  { key: "leads", label: "Leads", description: "Enquiries, funnel & conversions", icon: Target, path: "/leads", viewPerm: "leads.view" },
];
