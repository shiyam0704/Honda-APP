import { createFileRoute, Outlet } from "@tanstack/react-router";
import { AccessGuard } from "@/components/app/AccessGuard";

export const Route = createFileRoute("/c/$slug/leads")({
  head: () => ({ meta: [{ title: "Leads — Smart Work Plus" }] }),
  component: () => (
    <AccessGuard require="leads.view">
      <Outlet />
    </AccessGuard>
  ),
});
