import { createFileRoute, Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { ChevronRight, FileSpreadsheet, Truck, Boxes, Receipt, ShieldCheck, FileCheck2, ClipboardList, PhoneCall } from "lucide-react";
import { PageHeader } from "@/components/app/PageHeader";
import { EmptyState } from "@/components/app/EmptyState";
import { useWorkspace } from "@/hooks/use-workspace";

export const Route = createFileRoute("/c/$slug/uploads")({
  head: () => ({
    meta: [
      { title: "Upload — Smart Work Plus" },
      { name: "description", content: "Shortcuts to lead data and in-transit dispatch uploads." },
      { property: "og:title", content: "Upload — Smart Work Plus" },
      { property: "og:description", content: "Shortcuts to lead data and in-transit dispatch uploads." },
    ],
  }),
  component: UploadsHub,
});

function UploadCard({ icon, label, desc }: { icon: ReactNode; label: string; desc: string }) {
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

function UploadsHub() {
  const { slug } = Route.useParams();
  const { hasPermission } = useWorkspace();

  const canLeads = hasPermission("leads.import");
  const canTransit = hasPermission("purchases.transit.upload") || hasPermission("purchases.data.manage");
  const canStockRecon = canTransit;
  const canRetailRecon = hasPermission("sales.invoices.manage");
  const canInsuranceRecon = hasPermission("sales.insurance.manage");
  const canRegRecon = hasPermission("sales.registrations.manage");
  const canLoadPlan = hasPermission("purchases.loadplan.manage");
  const none = !canLeads && !canLoadPlan && !canTransit && !canStockRecon && !canRetailRecon && !canInsuranceRecon && !canRegRecon;

  return (
    <div>
      <PageHeader title="Upload" subtitle="Bulk data uploads" />
      <div className="p-4 sm:p-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {canLeads && (
          <Link to="/c/$slug/uploads/calls" params={{ slug }} className="block h-full">
            <UploadCard
              icon={<PhoneCall className="h-5 w-5" />}
              label="Call Record Upload"
              desc="Salesperson call history & comparison"
            />
          </Link>
        )}
        {canLeads && (
          <Link to="/c/$slug/leads/upload" params={{ slug }} className="block h-full">
            <UploadCard
              icon={<FileSpreadsheet className="h-5 w-5" />}
              label="Lead Upload"
              desc="Daily enquiry export & follow-up summary"
            />
          </Link>
        )}
        {canLoadPlan && (
          <Link to="/c/$slug/purchases/load-plans" params={{ slug }} search={{ upload: true }} className="block h-full">
            <UploadCard
              icon={<ClipboardList className="h-5 w-5" />}
              label="Load Plan Upload"
              desc="Factory load plan file for planned dispatches"
            />
          </Link>
        )}
        {canTransit && (
          <Link to="/c/$slug/purchases/in-transit" params={{ slug }} className="block h-full">
            <UploadCard
              icon={<Truck className="h-5 w-5" />}
              label="In-Transit Upload"
              desc="Supplier dispatch file & receiving"
            />
          </Link>
        )}
        {canRetailRecon && (
          <Link to="/c/$slug/uploads/retail" params={{ slug }} className="block h-full">
            <UploadCard
              icon={<Receipt className="h-5 w-5" />}
              label="Retail Reconciliation"
              desc="Compare a retail report with app invoices"
            />
          </Link>
        )}
        {canStockRecon && (
          <Link to="/c/$slug/uploads/stock" params={{ slug }} className="block h-full">
            <UploadCard
              icon={<Boxes className="h-5 w-5" />}
              label="Stock Reconciliation"
              desc="Compare an opening stock file & fix differences"
            />
          </Link>
        )}
        {canInsuranceRecon && (
          <Link to="/c/$slug/uploads/insurance" params={{ slug }} className="block h-full">
            <UploadCard
              icon={<ShieldCheck className="h-5 w-5" />}
              label="Insurance Reconciliation"
              desc="Compare an insurer report with app policies"
            />
          </Link>
        )}
        {canRegRecon && (
          <Link to="/c/$slug/uploads/registration" params={{ slug }} className="block h-full">
            <UploadCard
              icon={<FileCheck2 className="h-5 w-5" />}
              label="Registration Reconciliation"
              desc="Compare the RTO report with app registrations"
            />
          </Link>
        )}
        {none && (
          <div className="md:col-span-2 lg:col-span-3">
            <EmptyState
              icon={FileSpreadsheet}
              title="No uploads available"
              description="You don't have permission for any upload type. Ask your administrator."
            />
          </div>
        )}

      </div>
    </div>
  );
}
