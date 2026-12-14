import { createFileRoute, Outlet } from "@tanstack/react-router";
import { AccessGuard } from "@/components/app/AccessGuard";

export const Route = createFileRoute("/c/$slug/stocks")({
  head: () => ({ meta: [{ title: "Stocks — Smart Work Plus" }] }),
  component: () => (
    <AccessGuard require="stocks.view">
      <Outlet />
    </AccessGuard>
  ),
});
