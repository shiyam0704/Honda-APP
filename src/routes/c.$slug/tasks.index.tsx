import { createFileRoute, Link, Navigate } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { ChevronRight, ListTodo, UserCheck } from "lucide-react";
import { PageHeader } from "@/components/app/PageHeader";
import { useWorkspace } from "@/hooks/use-workspace";

export const Route = createFileRoute("/c/$slug/tasks/")({
  head: () => ({ meta: [{ title: "Tasks — Smart Work Plus" }] }),
  component: TasksIndex,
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

function TasksIndex() {
  const { slug } = Route.useParams();
  const { hasPermission, loading } = useWorkspace();
  const canAssign = hasPermission("tasks.assign");

  if (loading) return <div className="p-6 text-sm text-muted-foreground">Loading…</div>;
  if (!canAssign) return <Navigate to="/c/$slug/tasks/my" params={{ slug }} replace />;

  return (
    <div>
      <PageHeader title="Tasks" subtitle="Your own to-dos and the tasks you gave your team" />
      <div className="p-4 sm:p-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        <Link to="/c/$slug/tasks/my" params={{ slug }} className="block h-full">
          <Tile icon={<ListTodo className="h-5 w-5" />} label="My Tasks" desc="Your to-dos and everything assigned to you" />
        </Link>
        <Link to="/c/$slug/tasks/assigned" params={{ slug }} className="block h-full">
          <Tile icon={<UserCheck className="h-5 w-5" />} label="Assigned Tasks" desc="Tasks you gave others, by department & person" />
        </Link>
      </div>
    </div>
  );
}
