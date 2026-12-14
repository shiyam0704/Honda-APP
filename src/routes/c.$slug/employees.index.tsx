import { createFileRoute, Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { Users, ChevronRight } from "lucide-react";
import { PageHeader } from "@/components/app/PageHeader";
import { useWorkspace } from "@/hooks/use-workspace";

export const Route = createFileRoute("/c/$slug/employees/")({
  head: () => ({ meta: [{ title: "Employees — Smart Work Plus" }] }),
  component: EmployeesIndex,
});

function EmpCard({ icon, label, desc }: { icon: ReactNode; label: string; desc: string }) {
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

function EmployeesIndex() {
  const { slug } = Route.useParams();
  const { isAdmin, hasPermission } = useWorkspace();
  const canView = isAdmin || hasPermission("employees.view");

  return (
    <div>
      <PageHeader title="Employees" subtitle="Manage your team" />
      <div className="p-4 sm:p-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {canView && (
          <Link to="/c/$slug/employees/basic" params={{ slug }} className="block h-full">
            <EmpCard
              icon={<Users className="h-5 w-5" />}
              label="Basic Details"
              desc="Name, email, role, department, dealer/branch & more"
            />
          </Link>
        )}
      </div>
    </div>
  );
}
