import { ShieldOff } from "lucide-react";
import type { ReactNode } from "react";
import { useWorkspace } from "@/hooks/use-workspace";
import { EmptyState } from "./EmptyState";

export function AccessGuard({ require, children }: { require: string; children: ReactNode }) {
  const { loading, hasPermission } = useWorkspace();
  if (loading) return <div className="p-8 text-sm text-muted-foreground">Loading…</div>;
  if (!hasPermission(require)) {
    return (
      <div className="p-6">
        <EmptyState icon={ShieldOff} title="No access" description="You don't have permission for this page." />
      </div>
    );
  }
  return <>{children}</>;
}
