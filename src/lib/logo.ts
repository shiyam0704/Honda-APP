export interface WorkspaceLogoSource {
  slug?: string | null;
  logo_path?: string | null;
  logo_url?: string | null;
  logo_updated_at?: string | null;
}

/** Cache-busting version marker for a workspace logo. */
export function logoVersion(ws?: WorkspaceLogoSource | null): string {
  const t = ws?.logo_updated_at ? Date.parse(ws.logo_updated_at) : 0;
  return String(Number.isFinite(t) ? t : 0);
}

/**
 * Single source of truth for the company logo URL used across sidebar,
 * mobile header, sign-in page, print header and app/favicon endpoints.
 * Returns null when the company has no logo (callers show a fallback mark).
 */
export const BRAND_LOGO_SRC = "/honda-logo.png";

export function workspaceLogoSrc(_ws?: WorkspaceLogoSource | null): string | null {
  // Shared brand mark for every company (sidebar, mobile header, sign-in, app icon).
  return BRAND_LOGO_SRC;
}

/** Per-company logo lookup — kept for future use, not currently displayed. */
export function companyLogoSrc(ws?: WorkspaceLogoSource | null): string | null {
  if (!ws) return null;
  if (ws.logo_path && ws.slug) {
    return `/api/public/workspace-logo?slug=${encodeURIComponent(ws.slug)}&v=${logoVersion(ws)}`;
  }
  if (ws.logo_url && /^https?:\/\//i.test(ws.logo_url)) return ws.logo_url;
  return null;
}
