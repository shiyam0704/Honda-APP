import { createFileRoute } from "@tanstack/react-router";
import { getWorkspaceBySlug } from "@/services/database/queries/workspaces.queries";

export const Route = createFileRoute("/api/public/manifest.webmanifest")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const slug = (url.searchParams.get("slug") ?? "").toLowerCase().trim();
        const origin = url.origin;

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
              logo_url: string | null;
              is_active: boolean;
            }>(slug, {
              columns: "name, slug, logo_url, is_active",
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

        const iconAny192 = slug ? `${origin}/api/public/app-icon?slug=${encodeURIComponent(slug)}&size=192` : `${origin}/app-icon-default-192.png`;
        const iconAny512 = slug ? `${origin}/api/public/app-icon?slug=${encodeURIComponent(slug)}&size=512` : `${origin}/app-icon-default-512.png`;
        const iconMask512 = slug ? `${origin}/api/public/app-icon?slug=${encodeURIComponent(slug)}&size=512&purpose=maskable` : `${origin}/app-icon-default-512.png`;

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
            { src: iconAny192, sizes: "192x192", type: "image/png", purpose: "any" },
            { src: iconAny512, sizes: "512x512", type: "image/png", purpose: "any" },
            { src: iconMask512, sizes: "512x512", type: "image/png", purpose: "maskable" },
          ],
        };

        return new Response(JSON.stringify(manifest, null, 2), {
          status: 200,
          headers: {
            "Content-Type": "application/manifest+json; charset=utf-8",
            "Cache-Control": "public, max-age=300",
            "Access-Control-Allow-Origin": "*",
          },
        });
      },
    },
  },
});
