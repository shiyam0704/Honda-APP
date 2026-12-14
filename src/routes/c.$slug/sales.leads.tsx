import { createFileRoute, redirect } from "@tanstack/react-router";

// Captured leads were withdrawn — sales start from Booking.
export const Route = createFileRoute("/c/$slug/sales/leads")({
  beforeLoad: ({ params }) => {
    throw redirect({ to: "/c/$slug/sales", params: { slug: params.slug } });
  },
});
