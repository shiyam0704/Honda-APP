import { createFileRoute, Outlet } from "@tanstack/react-router";
import { AccessGuard } from "@/components/app/AccessGuard";

export const Route = createFileRoute("/c/$slug/settings/products/colours")({
  component: () => (
    <AccessGuard require="products.view">
      <Outlet />
    </AccessGuard>
  ),
});
