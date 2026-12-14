import { createFileRoute, Outlet } from "@tanstack/react-router";

export const Route = createFileRoute("/c/$slug/products")({
  head: () => ({ meta: [{ title: "Products — Smart Work Plus" }] }),
  component: () => <Outlet />,
});
