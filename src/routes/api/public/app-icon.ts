import { createFileRoute } from "@tanstack/react-router";

/**
 * All companies share the same brand mark, so this always redirects to the
 * shared Honda app icon. Kept as an endpoint so installed apps and manifests
 * that already point here keep working.
 */
export const Route = createFileRoute("/api/public/app-icon")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const sizeParam = url.searchParams.get("size") ?? "512";
        const size = sizeParam === "192" ? 192 : 512;
        return new Response(null, {
          status: 302,
          headers: {
            Location: `${url.origin}/app-icon-default-${size}.png`,
            "Cache-Control": "public, max-age=300, must-revalidate",
          },
        });
      },
    },
  },
});
