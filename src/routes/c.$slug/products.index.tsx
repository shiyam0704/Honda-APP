import { createFileRoute, Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { Package, Images, Sparkles, BadgePercent, ChevronRight } from "lucide-react";
import { PageHeader } from "@/components/app/PageHeader";
import { useWorkspace } from "@/hooks/use-workspace";

export const Route = createFileRoute("/c/$slug/products/")({
  head: () => ({ meta: [{ title: "Products — Smart Work Plus" }] }),
  component: ProductsIndex,
});

function Tile({ icon, label, desc }: { icon: ReactNode; label: string; desc: string }) {
  return (
    <div className="flex items-center gap-3 glass rounded-2xl p-4 shadow-card hover:shadow-glow transition-shadow cursor-pointer h-full">
      <div className="h-10 w-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">{icon}</div>
      <div className="flex-1 min-w-0">
        <div className="text-sm font-medium">{label}</div>
        <div className="text-xs text-muted-foreground">{desc}</div>
      </div>
      <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
    </div>
  );
}

function ProductsIndex() {
  const { slug } = Route.useParams();
  const { hasPermission } = useWorkspace();
  return (
    <div>
      <PageHeader title="Products" subtitle="Details, catalogue, selling points & offers" />
      <div className="p-4 sm:p-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {hasPermission("products.view") && (
          <Link to="/c/$slug/products/details" params={{ slug }} className="block h-full">
            <Tile icon={<Package className="h-5 w-5" />} label="Product Details" desc="All products with model, variant, colour & photo" />
          </Link>
        )}
        {hasPermission("products.catalogue.view") && (
          <Link to="/c/$slug/products/catalogue" params={{ slug }} className="block h-full">
            <Tile icon={<Images className="h-5 w-5" />} label="Product Catalogue" desc="Picture cards for every model to show customers" />
          </Link>
        )}
        {hasPermission("products.usp.view") && (
          <Link to="/c/$slug/products/usp" params={{ slug }} className="block h-full">
            <Tile icon={<Sparkles className="h-5 w-5" />} label="Unique Selling Points" desc="Selling points per model & side-by-side compare" />
          </Link>
        )}
        {hasPermission("products.offers.view") && (
          <Link to="/c/$slug/products/offers" params={{ slug }} className="block h-full">
            <Tile icon={<BadgePercent className="h-5 w-5" />} label="Offers" desc="Discounts with dates — upcoming, active, expired" />
          </Link>
        )}
      </div>
    </div>
  );
}
