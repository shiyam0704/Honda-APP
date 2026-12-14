import { createFileRoute, Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { Search, CalendarCheck, ReceiptText, FileBadge, ChevronRight, ClipboardCheck, Users, LayoutDashboard, BadgeCheck, Target, ShieldCheck, History, Archive } from "lucide-react";
import { PageHeader } from "@/components/app/PageHeader";
import { useWorkspace } from "@/hooks/use-workspace";

export const Route = createFileRoute("/c/$slug/sales/")({
  head: () => ({ meta: [{ title: "Sales — Smart Work Plus" }] }),
  component: SalesIndex,
});

interface Tile {
  key: string;
  path: "/c/$slug/sales/dashboard" | "/c/$slug/sales/search" | "/c/$slug/sales/bookings" | "/c/$slug/sales/allocations" | "/c/$slug/sales/invoices" | "/c/$slug/sales/insurance" | "/c/$slug/sales/registrations" | "/c/$slug/sales/customers" | "/c/$slug/sales/retail" | "/c/$slug/sales/leads" | "/c/$slug/sales/audit" | "/c/$slug/sales/archive";
  label: string;
  desc: string;
  icon: ReactNode;
  perm: string;
}

const TILES: Tile[] = [
  { key: "dashboard", path: "/c/$slug/sales/dashboard", label: "Dashboard", desc: "Sales KPIs, trends & pending registrations", icon: <LayoutDashboard className="h-5 w-5" />, perm: "sales.dashboard.view" },
  
  { key: "search", path: "/c/$slug/sales/search", label: "Stock Search", desc: "Company-wide stock lookup across dealers & branches", icon: <Search className="h-5 w-5" />, perm: "sales.search.view" },
  { key: "bookings", path: "/c/$slug/sales/bookings", label: "Bookings", desc: "Customer bookings & advances", icon: <CalendarCheck className="h-5 w-5" />, perm: "sales.bookings.view" },
  { key: "allocations", path: "/c/$slug/sales/allocations", label: "Allocation", desc: "Allocate real units (frame & engine) to customers", icon: <ClipboardCheck className="h-5 w-5" />, perm: "sales.allocations.view" },
  { key: "invoices", path: "/c/$slug/sales/invoices", label: "Invoices", desc: "Sale invoices & billing", icon: <ReceiptText className="h-5 w-5" />, perm: "sales.invoices.view" },
  { key: "insurance", path: "/c/$slug/sales/insurance", label: "Insurance", desc: "Policies, agencies & cover dates before registration", icon: <ShieldCheck className="h-5 w-5" />, perm: "sales.insurance.view" },
  { key: "registrations", path: "/c/$slug/sales/registrations", label: "Registrations", desc: "RTO / vehicle registration records", icon: <FileBadge className="h-5 w-5" />, perm: "sales.registrations.view" },
  { key: "customers", path: "/c/$slug/sales/customers", label: "Customers", desc: "Customer master — birthday, anniversary & address", icon: <Users className="h-5 w-5" />, perm: "sales.customers.view" },
  { key: "retail", path: "/c/$slug/sales/retail", label: "Retail Units", desc: "Invoiced & retailed units removed from stock", icon: <BadgeCheck className="h-5 w-5" />, perm: "sales.retail.view" },
  { key: "audit", path: "/c/$slug/sales/audit", label: "Audit History", desc: "Who added, changed or removed invoices, insurance & registrations", icon: <History className="h-5 w-5" />, perm: "audit.view" },
  { key: "archive", path: "/c/$slug/sales/archive", label: "Sales Archive", desc: "Search completed sales from earlier months", icon: <Archive className="h-5 w-5" />, perm: "sales.archive.view" },

];

function Card({ icon, label, desc }: { icon: ReactNode; label: string; desc: string }) {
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

function SalesIndex() {
  const { slug } = Route.useParams();
  const { hasPermission } = useWorkspace();
  const allowed = TILES.filter((t) => hasPermission(t.perm));
  return (
    <div>
      <PageHeader title="Sales" subtitle="Search, bookings, invoices & registrations" />
      <div className="p-4 sm:p-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {allowed.map((t) => (
          <Link key={t.key} to={t.path} params={{ slug }} className="block h-full">
            <Card icon={t.icon} label={t.label} desc={t.desc} />
          </Link>
        ))}
      </div>
    </div>
  );
}
