import { createFileRoute } from "@tanstack/react-router";
import { AccessGuard } from "@/components/app/AccessGuard";
import { TasksBoard } from "@/components/tasks/TasksBoard";

export const Route = createFileRoute("/c/$slug/tasks/assigned")({
  head: () => ({
    meta: [
      { title: "Assigned Tasks — Smart Work Plus" },
      { name: "description", content: "Tasks you handed to your team, with department and assignee filters." },
      { property: "og:title", content: "Assigned Tasks — Smart Work Plus" },
      { property: "og:description", content: "Tasks you handed to your team, with department and assignee filters." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <AccessGuard require="tasks.assign">
      <TasksBoard mode="assigned" />
    </AccessGuard>
  ),
});
