import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getWorkspaceBySlug, WORKSPACE_BRANDING_COLUMNS } from "@/services/database/queries/workspaces.queries";

export interface WorkspaceBrandingRow {
  id: string;
  name: string;
  slug: string;
  is_active?: boolean;
  timezone?: string | null;
  logo_url: string | null;
  logo_path: string | null;
  logo_updated_at: string | null;
  date_format: string;
  time_format: string;
  theme: string | null;
  color_mode: string | null;
  high_contrast: boolean | null;
  color_system: string | null;
}

export const getWorkspaceBranding = createServerFn({ method: "GET" })
  .inputValidator((data) => z.object({ slug: z.string().min(1).max(64) }).parse(data))
  .handler(async ({ data }): Promise<WorkspaceBrandingRow | null> => {
    const { supabaseAdmin } = await import("@/services/database/server");
    const res = await getWorkspaceBySlug<WorkspaceBrandingRow>(data.slug, {
      columns: WORKSPACE_BRANDING_COLUMNS,
      activeOnly: true,
      client: supabaseAdmin,
    });
    if (!res.ok) return null;
    return res.data;
  });
