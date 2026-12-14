import { createFileRoute, Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import {
  Building2,
  ShieldCheck,
  ChevronRight,
  MapPin,
  Network,
  Bike,
  ShoppingCart,
  Palette,
  Landmark,
  FileSignature,
  Layers,
} from "lucide-react";
import { PageHeader } from "@/components/app/PageHeader";
import { useWorkspace } from "@/hooks/use-workspace";

export const Route = createFileRoute("/c/$slug/settings/")({
  head: () => ({ meta: [{ title: "Settings — Smart Work Plus" }] }),
  component: SettingsIndex,
});

function SettingCard({ icon, label, desc }: { icon: ReactNode; label: string; desc: string }) {
  return (
    <div className="flex items-center gap-3 glass rounded-2xl p-4 shadow-card hover:shadow-glow transition-shadow cursor-pointer h-full">
      <div className="h-10 w-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
        {icon}
      </div>
      <div className="flex-1 min-w-0">
        <div className="text-sm font-medium">{label}</div>
        <div className="text-xs text-muted-foreground">{desc}</div>
      </div>
      <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
    </div>
  );
}

function SettingsIndex() {
  const { slug } = Route.useParams();
  const { role, isPlatformAdmin, hasPermission } = useWorkspace();
  const isAdmin = role === "admin" || isPlatformAdmin;

  return (
    <div>
      <PageHeader title="Settings" subtitle="Company configuration" />
      <div className="p-4 sm:p-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {(hasPermission("settings.company") || isAdmin) && (
          <Link to="/c/$slug/settings/company" params={{ slug }} className="block h-full">
            <SettingCard
              icon={<Building2 className="h-5 w-5" />}
              label="Company"
              desc="URL slug, name, timezone"
            />
          </Link>
        )}
        {(hasPermission("settings.appearance") || isAdmin) && (
          <Link to="/c/$slug/settings/appearance" params={{ slug }} className="block h-full">
            <SettingCard
              icon={<Palette className="h-5 w-5" />}
              label="Appearance"
              desc="Theme, mode & contrast for everyone"
            />
          </Link>
        )}
        {(hasPermission("settings.roles") || isAdmin) && (
          <Link to="/c/$slug/settings/roles" params={{ slug }} className="block h-full">
            <SettingCard
              icon={<ShieldCheck className="h-5 w-5" />}
              label="Roles & Permissions"
              desc="What each role can do"
            />
          </Link>
        )}
        {(hasPermission("locations.view") || isAdmin) && (
          <Link to="/c/$slug/settings/locations" params={{ slug }} className="block h-full">
            <SettingCard
              icon={<MapPin className="h-5 w-5" />}
              label="Locations"
              desc="Dealers & branches"
            />
          </Link>
        )}
        {(hasPermission("locations.view") || isAdmin) && (
          <Link
            to="/c/$slug/settings/operational-locations"
            params={{ slug }}
            className="block h-full"
          >
            <SettingCard
              icon={<MapPin className="h-5 w-5" />}
              label="Operational Locations"
              desc="Showroom display, demo van & other spots"
            />
          </Link>
        )}
        {(hasPermission("products.view") || isAdmin) && (
          <Link to="/c/$slug/settings/products" params={{ slug }} className="block h-full">
            <SettingCard
              icon={<Bike className="h-5 w-5" />}
              label="Product Setup"
              desc="Vehicle types, models, variants & colours"
            />
          </Link>
        )}
        {(hasPermission("departments.view") || isAdmin) && (
          <Link to="/c/$slug/settings/departments" params={{ slug }} className="block h-full">
            <SettingCard
              icon={<Network className="h-5 w-5" />}
              label="Departments"
              desc="Company org structure"
            />
          </Link>
        )}
        {(hasPermission("sales.insurance.view") || isAdmin) && (
          <Link
            to="/c/$slug/settings/insurance-agencies"
            params={{ slug }}
            className="block h-full"
          >
            <SettingCard
              icon={<ShieldCheck className="h-5 w-5" />}
              label="Insurance Agencies"
              desc="Agencies used on insurance records"
            />
          </Link>
        )}
        {(hasPermission("sales.invoices.view") || isAdmin) && (
          <Link to="/c/$slug/settings/financiers" params={{ slug }} className="block h-full">
            <SettingCard
              icon={<Landmark className="h-5 w-5" />}
              label="Financiers"
              desc="Finance companies used on invoices"
            />
          </Link>
        )}
        {(hasPermission("sales.invoices.view") || isAdmin) && (
          <Link to="/c/$slug/settings/hypothecations" params={{ slug }} className="block h-full">
            <SettingCard
              icon={<FileSignature className="h-5 w-5" />}
              label="Hypothecations"
              desc="Hypothecation names used on invoices"
            />
          </Link>
        )}

        {(hasPermission("settings.purchases") || isAdmin) && (
          <Link to="/c/$slug/settings/purchases" params={{ slug }} className="block h-full">
            <SettingCard
              icon={<ShoppingCart className="h-5 w-5" />}
              label="Purchases"
              desc="Numbering prefixes & approver roles"
            />
          </Link>
        )}
        {(hasPermission("settings.product_categories.view") || isAdmin) && (
          <Link to="/c/$slug/settings/product-categories" params={{ slug }} className="block h-full">
            <SettingCard
              icon={<Layers className="h-5 w-5" />}
              label="Product Categories"
              desc="Manage product categories and category codes"
            />
          </Link>
        )}
      </div>
    </div>
  );
}
