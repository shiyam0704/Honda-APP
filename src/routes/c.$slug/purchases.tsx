import { createFileRoute, Outlet } from "@tanstack/react-router";
import { AccessGuard } from "@/components/app/AccessGuard";

export const Route = createFileRoute("/c/$slug/purchases")({
  head: () => ({ meta: [{ title: "Purchases — Smart Work Plus" }] }),
  component: () => (
    <AccessGuard require="purchases.view">
      <Outlet />
    </AccessGuard>
  ),
});
