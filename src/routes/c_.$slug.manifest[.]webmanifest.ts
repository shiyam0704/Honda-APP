import { createFileRoute } from "@tanstack/react-router";
import { getWorkspaceBySlug } from "@/services/database/queries/workspaces.queries";

/**
 * Per-company manifest served from inside the company scope (/c/<slug>/...),
 * so browsers accept `scope: /c/<slug>/` and install a separate app per company.
 */
export const Route = createFileRoute("/c_/$slug/manifest.webmanifest")({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const url = new URL(request.url);
        const origin = url.origin;
        const slug = (params.slug ?? "").toLowerCase().trim();

        let name = "Smart Work Plus";
        let shortName = "SmartWork+";
        let scope = "/";
        let startUrl = "/";
        let id = "/";

        if (slug && /^[a-z0-9](?:[a-z0-9-]{1,30}[a-z0-9])?$/.test(slug)) {
          try {
            const { supabaseAdmin } = await import("@/services/database/server");
            const { data: ws } = await getWorkspaceBySlug<{
              name: string;
              slug: string;
              is_active: boolean;
            }>(slug, {
              columns: "name, slug, is_active",
              client: supabaseAdmin,
            });
            if (ws && ws.is_active) {
              name = ws.name;
              shortName = ws.name.length > 12 ? ws.name.slice(0, 12) : ws.name;
              scope = `/c/${ws.slug}/`;
              startUrl = `/c/${ws.slug}/dashboard`;
              id = `/c/${ws.slug}`;
            }
          } catch {
            /* fall through to defaults */
          }
        }

        const manifest = {
          name,
          short_name: shortName,
          id,
          scope,
          start_url: startUrl,
          display: "standalone",
          orientation: "portrait",
          background_color: "#0b0b0f",
          theme_color: "#dc2626",
          icons: [
            { src: `${origin}/app-icon-default-192.png`, sizes: "192x192", type: "image/png", purpose: "any" },
            { src: `${origin}/app-icon-default-512.png`, sizes: "512x512", type: "image/png", purpose: "any" },
            { src: `${origin}/app-icon-default-512.png`, sizes: "512x512", type: "image/png", purpose: "maskable" },
          ],
        };

        return new Response(JSON.stringify(manifest, null, 2), {
          status: 200,
          headers: {
            "Content-Type": "application/manifest+json; charset=utf-8",
            "Cache-Control": "public, max-age=300",
          },
        });
      },
    },
  },
});
