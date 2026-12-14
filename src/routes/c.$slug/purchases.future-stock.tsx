import { createFileRoute, redirect } from "@tanstack/react-router";

/** Moved under Stocks as "Free Stock". Kept so old links keep working. */
export const Route = createFileRoute("/c/$slug/purchases/future-stock")({
  beforeLoad: ({ params }) => {
    throw redirect({ to: "/c/$slug/stocks/free-stock", params: { slug: params.slug } });
  },
  component: () => null,
});
