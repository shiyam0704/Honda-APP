import { createFileRoute } from "@tanstack/react-router";
import { TasksBoard } from "@/components/tasks/TasksBoard";

export const Route = createFileRoute("/c/$slug/tasks/my")({
  head: () => ({
    meta: [
      { title: "My Tasks — Smart Work Plus" },
      { name: "description", content: "Your own to-do list plus every task assigned to you." },
      { property: "og:title", content: "My Tasks — Smart Work Plus" },
      { property: "og:description", content: "Your own to-do list plus every task assigned to you." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => <TasksBoard mode="mine" />,
});
