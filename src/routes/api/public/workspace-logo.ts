import { createFileRoute } from "@tanstack/react-router";
import { getWorkspaceBySlug } from "@/services/database/queries/workspaces.queries";
import { downloadStorageFile } from "@/services/database/storage";

const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{1,30}[a-z0-9])?$/;

/**
 * Serves a company logo publicly. The storage bucket is private, so the file is
 * streamed here after looking up the workspace by slug. Callers pass ?v=<stamp>
 * so browsers and installed apps pick up a replaced logo immediately.
 */
export const Route = createFileRoute("/api/public/workspace-logo")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const slug = (url.searchParams.get("slug") ?? "").toLowerCase().trim();
        if (!slug || !SLUG_RE.test(slug)) return new Response("Not found", { status: 404 });

        try {
          const { supabaseAdmin } = await import("@/services/database/server");
          const { data: ws } = await getWorkspaceBySlug<{
            logo_path: string | null;
            logo_url: string | null;
            is_active: boolean;
          }>(slug, {
            columns: "logo_path, logo_url, is_active",
            client: supabaseAdmin,
          });

          if (!ws || !ws.is_active) return new Response("Not found", { status: 404 });

          if (ws.logo_path) {
            const { data: file, ok } = await downloadStorageFile({
              bucket: "workspace-logos",
              path: ws.logo_path,
              client: supabaseAdmin,
            });
            if (!ok || !file) return new Response("Not found", { status: 404 });
            return new Response(await file.arrayBuffer(), {
              status: 200,
              headers: {
                "Content-Type": file.type || "image/png",
                "Cache-Control": "public, max-age=300, must-revalidate",
                "Access-Control-Allow-Origin": "*",
              },
            });
          }

          if (ws.logo_url && /^https?:\/\//i.test(ws.logo_url)) {
            return Response.redirect(ws.logo_url, 302);
          }
          return new Response("Not found", { status: 404 });
        } catch {
          return new Response("Not found", { status: 404 });
        }
      },
    },
  },
});
