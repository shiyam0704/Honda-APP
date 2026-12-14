import { createFileRoute, Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { FileText, ClipboardList, Truck, PackageCheck, BarChart3, ChevronRight, Building2 } from "lucide-react";
import { PageHeader } from "@/components/app/PageHeader";
import { useWorkspace } from "@/hooks/use-workspace";
import { useLocations, locationLabel } from "@/components/app/DealerBranchFields";
import { DOC_LIST, useDealerScope } from "@/lib/purchases";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export const Route = createFileRoute("/c/$slug/purchases/")({
  head: () => ({ meta: [{ title: "Purchases — Smart Work Plus" }] }),
  component: PurchasesIndex,
});

const ICONS: Record<string, ReactNode> = {
  request: <FileText className="h-5 w-5" />,
  order: <ClipboardList className="h-5 w-5" />,
  load_plan: <Truck className="h-5 w-5" />,
  purchase: <PackageCheck className="h-5 w-5" />,
};

const DESCRIPTIONS: Record<string, string> = {
  request: "Raise requests for products, models & colours",
  load_plan: "Plan dispatch loads against approved requests",
  order: "Confirmed order sent to supplier for a load",
  purchase: "Received purchases & stock intake",
};


function PurchaseCard({ icon, label, desc }: { icon: ReactNode; label: string; desc: string }) {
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

function PurchasesIndex() {
  const { slug } = Route.useParams();
  const { currentWorkspace, hasPermission } = useWorkspace();
  const wsId = currentWorkspace?.id;
  const { dealers } = useLocations(wsId);
  const { dealerId, setDealerId } = useDealerScope(wsId);

  const allowed = DOC_LIST.filter((d) => d.key !== "request" && d.key !== "order" && hasPermission(d.viewPerm));

  return (
    <div>
      <PageHeader
        title="Purchases"
        subtitle="Requests, orders, load plans & received purchases"
        actions={
          <div className="hidden sm:flex items-center gap-2">
            <Building2 className="h-4 w-4 text-muted-foreground shrink-0" />
            <Select
              value={dealerId ?? "__all__"}
              onValueChange={(v) => setDealerId(v === "__all__" ? null : v)}
            >
              <SelectTrigger aria-label="Dealer" className="h-9 min-w-[140px] w-auto">
                <SelectValue placeholder="All dealers" />
              </SelectTrigger>
              <SelectContent align="end">
                <SelectItem value="__all__">All dealers</SelectItem>
                {dealers.map((d) => (
                  <SelectItem key={d.id} value={d.id}>
                    {locationLabel(d)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        }
      />
      <div className="sm:hidden px-4 pt-4 flex items-center gap-2">
        <Building2 className="h-4 w-4 text-muted-foreground shrink-0" />
        <Select
          value={dealerId ?? "__all__"}
          onValueChange={(v) => setDealerId(v === "__all__" ? null : v)}
        >
          <SelectTrigger aria-label="Dealer" className="h-10 flex-1">
            <SelectValue placeholder="All dealers" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__all__">All dealers</SelectItem>
            {dealers.map((d) => (
              <SelectItem key={d.id} value={d.id}>
                {locationLabel(d)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="p-4 sm:p-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {allowed.map((d) => (
          <Link
            key={d.key}
            to={`/c/$slug/purchases/${d.path}` as "/c/$slug/purchases/requests"}
            params={{ slug }}
            className="block h-full"
          >
            <PurchaseCard icon={ICONS[d.key]} label={d.label} desc={DESCRIPTIONS[d.key]} />
          </Link>
        ))}
        {hasPermission("purchases.data.view") && (
          <Link to="/c/$slug/purchases/in-transit" params={{ slug }} className="block h-full">
            <PurchaseCard
              icon={<Truck className="h-5 w-5" />}
              label="In Transit"
              desc="Upload dispatch files & receive units into branches"
            />
          </Link>
        )}
        {hasPermission("purchases.loadplan.view") && (
          <Link to="/c/$slug/purchases/action-board" params={{ slug }} className="block h-full">
            <PurchaseCard
              icon={<BarChart3 className="h-5 w-5" />}
              label="Purchase Action Board"
              desc="Demand vs old stock, purchases, sales & future loads per model"
            />
          </Link>
        )}
      </div>
    </div>
  );
}
