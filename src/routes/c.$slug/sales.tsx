import { createFileRoute, Outlet } from "@tanstack/react-router";
import { AccessGuard } from "@/components/app/AccessGuard";

export const Route = createFileRoute("/c/$slug/sales")({
  head: () => ({ meta: [{ title: "Sales — Smart Work Plus" }] }),
  component: () => (
    <AccessGuard require="sales.view">
      <Outlet />
    </AccessGuard>
  ),
});
