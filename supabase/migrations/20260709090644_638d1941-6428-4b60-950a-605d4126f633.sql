
-- Case-insensitive uniqueness on slug
CREATE UNIQUE INDEX IF NOT EXISTS workspaces_slug_lower_key ON public.workspaces (lower(slug));

-- Format + reserved words
ALTER TABLE public.workspaces
  DROP CONSTRAINT IF EXISTS workspaces_slug_format_check;
ALTER TABLE public.workspaces
  ADD CONSTRAINT workspaces_slug_format_check
  CHECK (
    slug ~ '^[a-z0-9](?:[a-z0-9-]{1,30}[a-z0-9])?$'
    AND slug NOT IN ('auth','platform','c','api','admin','settings','login','signin','signup','dashboard')
  );

-- Public lookup by slug for the sign-in page.
-- Row visibility: anon can see any workspace row.
-- Column visibility: only id, name, slug are granted to anon.
GRANT SELECT (id, name, slug) ON public.workspaces TO anon;
GRANT SELECT (id, name, slug) ON public.workspaces TO authenticated;

DROP POLICY IF EXISTS "Workspaces: anon slug lookup" ON public.workspaces;
CREATE POLICY "Workspaces: anon slug lookup"
  ON public.workspaces
  FOR SELECT
  TO anon
  USING (true);

-- Also allow any authenticated user to look up a workspace by slug (for
-- the "you don't belong here" check on cross-company navigation).
DROP POLICY IF EXISTS "Workspaces: authenticated slug lookup" ON public.workspaces;
CREATE POLICY "Workspaces: authenticated slug lookup"
  ON public.workspaces
  FOR SELECT
  TO authenticated
  USING (true);
