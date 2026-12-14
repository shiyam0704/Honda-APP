import { createFileRoute, Outlet } from "@tanstack/react-router";
import { AccessGuard } from "@/components/app/AccessGuard";

export const Route = createFileRoute("/c/$slug/settings/products")({
  head: () => ({ meta: [{ title: "Product Setup — Smart Work Plus" }] }),
  component: () => (
    <AccessGuard require="products.view">
      <Outlet />
    </AccessGuard>
  ),
});
