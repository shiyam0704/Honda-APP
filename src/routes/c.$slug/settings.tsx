import { createFileRoute, Outlet } from "@tanstack/react-router";

export const Route = createFileRoute("/c/$slug/settings")({
  component: () => <Outlet />,
});
