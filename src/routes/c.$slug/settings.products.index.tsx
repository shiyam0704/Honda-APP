import { createFileRoute, Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { Bike, Palette, ChevronRight, ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/app/PageHeader";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/c/$slug/settings/products/")({
  head: () => ({ meta: [{ title: "Product Setup — Smart Work Plus" }] }),
  component: ProductSetupIndex,
});

function SubCard({ icon, label, desc }: { icon: ReactNode; label: string; desc: string }) {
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

function ProductSetupIndex() {
  const { slug } = Route.useParams();

  return (
    <div>
      <PageHeader
        title={<span className="flex items-center gap-2"><Bike className="h-5 w-5 text-primary" /> Product Setup</span>}
        subtitle="Categories, models, variants & colours"
        actions={
          <Button asChild variant="outline" size="sm">
            <Link to="/c/$slug/settings" params={{ slug }}>
              <ArrowLeft className="h-4 w-4" /> Back
            </Link>
          </Button>
        }
      />
      <div className="p-4 sm:p-6 grid grid-cols-1 md:grid-cols-2 gap-3">
        <Link to="/c/$slug/settings/products/categories" params={{ slug }} className="block h-full">
          <SubCard icon={<Bike className="h-5 w-5" />} label="Categories" desc="Categories, models & variants" />
        </Link>
        <Link to="/c/$slug/settings/products/colours" params={{ slug }} className="block h-full">
          <SubCard icon={<Palette className="h-5 w-5" />} label="Colours" desc="Colour groups & colours" />
        </Link>
      </div>
    </div>
  );
}
