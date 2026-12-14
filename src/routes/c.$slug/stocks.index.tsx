import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import { Boxes, LayoutDashboard, Clock, ArrowLeftRight, ChevronRight, RefreshCw, ClipboardCheck, MapPin, PackageSearch, Send } from "lucide-react";
import { PageHeader } from "@/components/app/PageHeader";
import { Button } from "@/components/ui/button";
import { StockSyncDialog } from "@/components/stocks/StockSyncDialog";
import { useWorkspace } from "@/hooks/use-workspace";

export const Route = createFileRoute("/c/$slug/stocks/")({
  head: () => ({ meta: [{ title: "Stocks — Smart Work Plus" }] }),
  component: StocksIndex,
});

function StockCard({ icon, label, desc }: { icon: ReactNode; label: string; desc: string }) {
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

function StocksIndex() {
  const { slug } = Route.useParams();
  const { hasPermission, isPlatformAdmin, role, currentWorkspace } = useWorkspace();
  const isAdmin = role === "admin" || isPlatformAdmin;
  
  const canSync = hasPermission("purchases.data.manage") || isAdmin;
  const [syncOpen, setSyncOpen] = useState(false);

  return (
    <div>
      <PageHeader title="Stocks" subtitle="On-hand, adjustments, transfers & analysis" />
      {canSync && (
        <div className="px-4 sm:px-6 pt-4 flex justify-end">
          <Button variant="outline" onClick={() => setSyncOpen(true)}>
            <RefreshCw className="h-4 w-4" /> Sync Stock File
          </Button>
        </div>
      )}
      <div className="p-4 sm:p-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {(isAdmin || hasPermission("stocks.dashboard.view")) && (
          <Link to="/c/$slug/stocks/dashboard" params={{ slug }} className="block h-full">
            <StockCard icon={<LayoutDashboard className="h-5 w-5" />} label="Stock Dashboard" desc="KPIs, dealer & branch charts, ageing and oldest stock" />
          </Link>
        )}
        {(isAdmin || hasPermission("stocks.current.view")) && (
          <Link to="/c/$slug/stocks/current" params={{ slug }} className="block h-full">
            <StockCard icon={<Boxes className="h-5 w-5" />} label="Current Stock" desc="Live on-hand quantities per product & location" />
          </Link>
        )}
        {(isAdmin || hasPermission("stocks.aged.view")) && (
          <Link to="/c/$slug/stocks/aged" params={{ slug }} className="block h-full">
            <StockCard icon={<Clock className="h-5 w-5" />} label="Aged Stock" desc="Age buckets by manufacturing, dispatch or MRN date" />
          </Link>
        )}
        {(isAdmin || hasPermission("stocks.transfers.view")) && (
          <Link to="/c/$slug/stocks/transfers" params={{ slug }} className="block h-full">
            <StockCard icon={<ArrowLeftRight className="h-5 w-5" />} label="Stock Transfer" desc="Move stock between dealers or branches" />
          </Link>
        )}
        {(isAdmin || hasPermission("stocks.transfers.view")) && (
          <Link to="/c/$slug/stocks/transferred-out" params={{ slug }} className="block h-full">
            <StockCard icon={<Send className="h-5 w-5" />} label="Transferred to Other Dealers" desc="Vehicles sent to outside dealers, with dealer-wise counts" />
          </Link>
        )}
        {(isAdmin || hasPermission("stocks.current.view")) && (
          <Link to="/c/$slug/stocks/free-stock" params={{ slug }} className="block h-full">
            <StockCard icon={<PackageSearch className="h-5 w-5" />} label="Free Stock" desc="Stock, transit & planned loads against open bookings — filter by model, variant & colour" />
          </Link>
        )}
        {(isAdmin || hasPermission("stocks.current.view")) && (
          <Link to="/c/$slug/stocks/spot" params={{ slug }} className="block h-full">
            <StockCard icon={<MapPin className="h-5 w-5" />} label="Spot Change" desc="Search by frame or engine number, filter and change operational location in bulk" />
          </Link>
        )}
        {(isAdmin || hasPermission("stocks.current.view")) && (
          <Link to="/c/$slug/stocks/audit" params={{ slug }} className="block h-full">
            <StockCard icon={<ClipboardCheck className="h-5 w-5" />} label="Stock File Audit" desc="Compare a stock file with the app — colour, dates, missing units" />
          </Link>
        )}

      </div>
      <StockSyncDialog open={syncOpen} onOpenChange={setSyncOpen} workspaceId={currentWorkspace?.id} />
    </div>
  );
}
