import { createFileRoute } from "@tanstack/react-router";
import { RegistrationsList } from "@/components/sales/RegistrationsList";

export const Route = createFileRoute("/c/$slug/sales/registrations")({
  head: () => ({
    meta: [
      { title: "Registrations — Smart Work Plus" },
      { name: "description", content: "RTO registration records for retailed vehicles." },
      { property: "og:title", content: "Registrations — Smart Work Plus" },
      { property: "og:description", content: "RTO registration records for retailed vehicles." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: RegistrationsPage,
});

function RegistrationsPage() {
  return <RegistrationsList />;
}
