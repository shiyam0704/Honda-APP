import { createFileRoute, Outlet } from "@tanstack/react-router";
import { AccessGuard } from "@/components/app/AccessGuard";

export const Route = createFileRoute("/c/$slug/tasks")({
  head: () => ({ meta: [{ title: "Tasks — Smart Work Plus" }] }),
  component: () => (
    <AccessGuard require="tasks.view">
      <Outlet />
    </AccessGuard>
  ),
});
