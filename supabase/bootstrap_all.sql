-- =============================================================================
-- Smart Honda App — Complete Supabase Schema Bootstrap
-- Target Project: https://aotimxwtclpserjxnkzr.supabase.co
-- Includes: 50 active tables (Assistant & Service modules removed), 16 public
--           RPCs, 28 private RLS helpers, triggers, RLS policies, 2 private
--           storage buckets (workspace-logos, product-photos), and 2 pg_cron
--           jobs (preserving Sep 2026+ load-plan retention & sales archive).
-- =============================================================================

-- >>> MIGRATION: 20260709084944_45d2d356-995f-4a0d-8c58-cceeb422cbdb.sql
-- ============================================================
-- ENUMS
-- ============================================================
CREATE TYPE public.app_role AS ENUM (
  'platform_admin',
  'admin',
  'senior_manager',
  'general_manager',
  'manager',
  'executive',
  'officer',
  'staff'
);

-- ============================================================
-- PROFILES
-- ============================================================
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT,
  avatar_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view all profiles" ON public.profiles FOR SELECT TO authenticated USING (true);
CREATE POLICY "Users can update own profile" ON public.profiles FOR UPDATE TO authenticated USING (auth.uid() = id);

CREATE TABLE public.workspaces (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.workspaces TO authenticated;
GRANT ALL ON public.workspaces TO service_role;
ALTER TABLE public.workspaces ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role app_role NOT NULL,
  UNIQUE (user_id, role)
);
GRANT SELECT ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.workspace_members (
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role app_role NOT NULL DEFAULT 'staff',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, user_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.workspace_members TO authenticated;
GRANT ALL ON public.workspace_members TO service_role;
ALTER TABLE public.workspace_members ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.workspace_modules (
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  module_key TEXT NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT true,
  PRIMARY KEY (workspace_id, module_key)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.workspace_modules TO authenticated;
GRANT ALL ON public.workspace_modules TO service_role;
ALTER TABLE public.workspace_modules ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.role_permissions (
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  role app_role NOT NULL,
  permission_key TEXT NOT NULL,
  allowed BOOLEAN NOT NULL DEFAULT false,
  PRIMARY KEY (workspace_id, role, permission_key)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.role_permissions TO authenticated;
GRANT ALL ON public.role_permissions TO service_role;
ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.has_role(_user_id UUID, _role app_role)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role);
$$;

CREATE OR REPLACE FUNCTION public.is_platform_admin(_user_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = 'platform_admin');
$$;

CREATE OR REPLACE FUNCTION public.is_workspace_member(_user_id UUID, _workspace_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.workspace_members WHERE user_id = _user_id AND workspace_id = _workspace_id
  ) OR public.is_platform_admin(_user_id);
$$;

CREATE OR REPLACE FUNCTION public.workspace_role(_user_id UUID, _workspace_id UUID)
RETURNS app_role LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT role FROM public.workspace_members WHERE user_id = _user_id AND workspace_id = _workspace_id LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_workspace_admin(_user_id UUID, _workspace_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_platform_admin(_user_id) OR EXISTS (
    SELECT 1 FROM public.workspace_members
    WHERE user_id = _user_id AND workspace_id = _workspace_id AND role = 'admin'
  );
$$;

CREATE OR REPLACE FUNCTION public.has_permission(_user_id UUID, _workspace_id UUID, _perm TEXT)
RETURNS BOOLEAN LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _role app_role;
BEGIN
  IF public.is_platform_admin(_user_id) THEN RETURN true; END IF;
  SELECT role INTO _role FROM public.workspace_members WHERE user_id = _user_id AND workspace_id = _workspace_id;
  IF _role IS NULL THEN RETURN false; END IF;
  IF _role = 'admin' THEN RETURN true; END IF;
  RETURN EXISTS (
    SELECT 1 FROM public.role_permissions
    WHERE workspace_id = _workspace_id AND role = _role AND permission_key = _perm AND allowed = true
  );
END;
$$;

CREATE POLICY "Workspaces: members can view" ON public.workspaces FOR SELECT TO authenticated
  USING (public.is_workspace_member(auth.uid(), id));
CREATE POLICY "Workspaces: platform admin manages" ON public.workspaces FOR ALL TO authenticated
  USING (public.is_platform_admin(auth.uid())) WITH CHECK (public.is_platform_admin(auth.uid()));

CREATE POLICY "user_roles: self read" ON public.user_roles FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_platform_admin(auth.uid()));

CREATE POLICY "wm: members view" ON public.workspace_members FOR SELECT TO authenticated
  USING (public.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "wm: admin manages" ON public.workspace_members FOR ALL TO authenticated
  USING (public.is_workspace_admin(auth.uid(), workspace_id))
  WITH CHECK (public.is_workspace_admin(auth.uid(), workspace_id));

CREATE POLICY "wmod: members view" ON public.workspace_modules FOR SELECT TO authenticated
  USING (public.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "wmod: platform admin manages" ON public.workspace_modules FOR ALL TO authenticated
  USING (public.is_platform_admin(auth.uid())) WITH CHECK (public.is_platform_admin(auth.uid()));

CREATE POLICY "rp: members view" ON public.role_permissions FOR SELECT TO authenticated
  USING (public.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "rp: admin manages" ON public.role_permissions FOR ALL TO authenticated
  USING (public.is_workspace_admin(auth.uid(), workspace_id))
  WITH CHECK (public.is_workspace_admin(auth.uid(), workspace_id));

CREATE TABLE public.locations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  address TEXT,
  phone TEXT,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.locations TO authenticated;
GRANT ALL ON public.locations TO service_role;
ALTER TABLE public.locations ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.departments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  location_id UUID REFERENCES public.locations(id) ON DELETE SET NULL,
  head TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.departments TO authenticated;
GRANT ALL ON public.departments TO service_role;
ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.employees (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  email TEXT,
  phone TEXT,
  designation TEXT,
  department_id UUID REFERENCES public.departments(id) ON DELETE SET NULL,
  location_id UUID REFERENCES public.locations(id) ON DELETE SET NULL,
  joined_at DATE,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.employees TO authenticated;
GRANT ALL ON public.employees TO service_role;
ALTER TABLE public.employees ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  sku TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT,
  unit TEXT DEFAULT 'pcs',
  sale_price NUMERIC(12,2) NOT NULL DEFAULT 0,
  cost_price NUMERIC(12,2) NOT NULL DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, sku)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.products TO authenticated;
GRANT ALL ON public.products TO service_role;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.stocks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  location_id UUID NOT NULL REFERENCES public.locations(id) ON DELETE CASCADE,
  quantity NUMERIC(12,2) NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, product_id, location_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.stocks TO authenticated;
GRANT ALL ON public.stocks TO service_role;
ALTER TABLE public.stocks ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.purchases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  reference TEXT,
  supplier TEXT NOT NULL,
  location_id UUID REFERENCES public.locations(id) ON DELETE SET NULL,
  date DATE NOT NULL DEFAULT CURRENT_DATE,
  status TEXT NOT NULL DEFAULT 'draft',
  total NUMERIC(12,2) NOT NULL DEFAULT 0,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.purchases TO authenticated;
GRANT ALL ON public.purchases TO service_role;
ALTER TABLE public.purchases ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.sales (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  reference TEXT,
  customer TEXT NOT NULL,
  location_id UUID REFERENCES public.locations(id) ON DELETE SET NULL,
  date DATE NOT NULL DEFAULT CURRENT_DATE,
  status TEXT NOT NULL DEFAULT 'draft',
  total NUMERIC(12,2) NOT NULL DEFAULT 0,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sales TO authenticated;
GRANT ALL ON public.sales TO service_role;
ALTER TABLE public.sales ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.leads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  contact TEXT,
  email TEXT,
  source TEXT,
  stage TEXT NOT NULL DEFAULT 'new',
  owner TEXT,
  value NUMERIC(12,2) DEFAULT 0,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.leads TO authenticated;
GRANT ALL ON public.leads TO service_role;
ALTER TABLE public.leads ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  t TEXT;
  tables TEXT[] := ARRAY['locations','departments','employees','products','stocks','purchases','sales','leads'];
BEGIN
  FOREACH t IN ARRAY tables LOOP
    EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (public.is_workspace_member(auth.uid(), workspace_id))', t || '_select', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK (public.is_workspace_member(auth.uid(), workspace_id))', t || '_insert', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated USING (public.is_workspace_member(auth.uid(), workspace_id))', t || '_update', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING (public.is_workspace_member(auth.uid(), workspace_id))', t || '_delete', t);
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.seed_role_permissions()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  defaults JSONB := '{
    "senior_manager": ["locations.view","locations.manage","departments.view","departments.manage","employees.view","employees.manage","products.view","products.manage","stocks.view","stocks.adjust","purchases.view","purchases.manage","purchases.delete","sales.view","sales.manage","sales.delete","leads.view","leads.manage","leads.delete","leads.report","settings.company","settings.users","audit.view"],
    "general_manager": ["locations.view","locations.manage","departments.view","departments.manage","employees.view","employees.manage","products.view","products.manage","stocks.view","stocks.adjust","purchases.view","purchases.manage","sales.view","sales.manage","leads.view","leads.manage","leads.report","settings.users"],
    "manager": ["locations.view","departments.view","employees.view","products.view","products.manage","stocks.view","stocks.adjust","purchases.view","purchases.manage","sales.view","sales.manage","leads.view","leads.manage","leads.report"],
    "executive": ["products.view","products.manage","stocks.view","purchases.view","purchases.manage","sales.view","sales.manage","leads.view","leads.manage"],
    "officer": ["products.view","stocks.view","sales.view","sales.manage","leads.view","leads.manage"],
    "staff": ["products.view","stocks.view","sales.view","leads.view"]
  }'::jsonb;
  r TEXT;
  p TEXT;
  all_perms TEXT[] := ARRAY['locations.view','locations.manage','departments.view','departments.manage','employees.view','employees.manage','products.view','products.manage','stocks.view','stocks.adjust','purchases.view','purchases.manage','purchases.delete','sales.view','sales.manage','sales.delete','leads.view','leads.manage','leads.delete','leads.report','settings.company','settings.roles','settings.users','audit.view'];
BEGIN
  FOR r IN SELECT jsonb_object_keys(defaults) LOOP
    FOREACH p IN ARRAY all_perms LOOP
      INSERT INTO public.role_permissions (workspace_id, role, permission_key, allowed)
      VALUES (NEW.id, r::app_role, p, (defaults -> r) ? p)
      ON CONFLICT DO NOTHING;
    END LOOP;
  END LOOP;

  INSERT INTO public.workspace_modules (workspace_id, module_key, enabled)
  SELECT NEW.id, m, true FROM unnest(ARRAY['locations','departments','employees','products','stocks','purchases','sales','leads']) m
  ON CONFLICT DO NOTHING;

  RETURN NEW;
END;
$$;

CREATE TRIGGER on_workspace_created_seed_perms
AFTER INSERT ON public.workspaces
FOR EACH ROW EXECUTE FUNCTION public.seed_role_permissions();

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name)
  VALUES (NEW.id, COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)))
  ON CONFLICT (id) DO NOTHING;

  IF lower(NEW.email) = 'karthivv26@gmail.com' THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'platform_admin')
    ON CONFLICT DO NOTHING;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

CREATE OR REPLACE FUNCTION public.grant_super_admin_on_confirm()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.email_confirmed_at IS NOT NULL AND lower(NEW.email) = 'karthivv26@gmail.com' THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'platform_admin')
    ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_confirmed_grant_super_admin
AFTER UPDATE OF email_confirmed_at ON auth.users
FOR EACH ROW
WHEN (OLD.email_confirmed_at IS NULL AND NEW.email_confirmed_at IS NOT NULL)
EXECUTE FUNCTION public.grant_super_admin_on_confirm();

REVOKE EXECUTE ON FUNCTION public.has_role(UUID, app_role) FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.is_platform_admin(UUID) FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.is_workspace_member(UUID, UUID) FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.workspace_role(UUID, UUID) FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.is_workspace_admin(UUID, UUID) FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.has_permission(UUID, UUID, TEXT) FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.seed_role_permissions() FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.grant_super_admin_on_confirm() FROM anon, public;

-- >>> MIGRATION: 20260709090644_638d1941-6428-4b60-950a-605d4126f633.sql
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

-- >>> MIGRATION: 20260709150235_1be820c4-7e03-4a85-b687-a9077bcf03c8.sql
-- Workspaces: drop broad SELECT policies; keep members + platform admin
DROP POLICY IF EXISTS "Workspaces: anon slug lookup" ON public.workspaces;
DROP POLICY IF EXISTS "Workspaces: authenticated slug lookup" ON public.workspaces;

-- Slug lookup helper (limited columns), safe for anon
CREATE OR REPLACE FUNCTION public.get_workspace_by_slug(_slug text)
RETURNS TABLE(id uuid, name text, slug text)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT w.id, w.name, w.slug FROM public.workspaces w WHERE lower(w.slug) = lower(_slug) LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.get_workspace_by_slug(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_workspace_by_slug(text) TO anon, authenticated;

-- Profiles: replace broad SELECT with own + co-members
DROP POLICY IF EXISTS "Users can view all profiles" ON public.profiles;

CREATE OR REPLACE FUNCTION public.shares_workspace_with(_viewer uuid, _target uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.workspace_members m1
    JOIN public.workspace_members m2 ON m1.workspace_id = m2.workspace_id
    WHERE m1.user_id = _viewer AND m2.user_id = _target
  );
$$;
REVOKE ALL ON FUNCTION public.shares_workspace_with(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.shares_workspace_with(uuid, uuid) TO authenticated;

CREATE POLICY "Profiles: self or co-member view"
ON public.profiles FOR SELECT TO authenticated
USING (auth.uid() = id OR public.shares_workspace_with(auth.uid(), id) OR public.is_platform_admin(auth.uid()));

-- Revoke EXECUTE from broad roles on trigger-only / policy-only SECURITY DEFINER functions
REVOKE EXECUTE ON FUNCTION public.seed_role_permissions() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.grant_super_admin_on_confirm() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.has_permission(uuid, uuid, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.is_platform_admin(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.workspace_role(uuid, uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.is_workspace_admin(uuid, uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.is_workspace_member(uuid, uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC, anon;

-- >>> MIGRATION: 20260709151159_fa68f624-336b-4c36-907f-ba52b1bd7202.sql
ALTER TABLE public.workspaces ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true;

DROP FUNCTION IF EXISTS public.get_workspace_by_slug(text);

CREATE OR REPLACE FUNCTION public.get_workspace_by_slug(_slug text)
 RETURNS TABLE(id uuid, name text, slug text, is_active boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT w.id, w.name, w.slug, w.is_active FROM public.workspaces w WHERE lower(w.slug) = lower(_slug) LIMIT 1;
$function$;

REVOKE EXECUTE ON FUNCTION public.get_workspace_by_slug(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_workspace_by_slug(text) TO anon, authenticated;

-- >>> MIGRATION: 20260709152417_328dd9cf-4d52-4bde-afc3-9fec636ac3a3.sql
ALTER TABLE public.workspaces
  ADD COLUMN IF NOT EXISTS logo_url TEXT,
  ADD COLUMN IF NOT EXISTS date_format TEXT NOT NULL DEFAULT 'dd MMM yyyy',
  ADD COLUMN IF NOT EXISTS time_format TEXT NOT NULL DEFAULT 'HH:mm';

DROP FUNCTION IF EXISTS public.get_workspace_by_slug(text);

CREATE OR REPLACE FUNCTION public.get_workspace_by_slug(_slug text)
RETURNS TABLE(id uuid, name text, slug text, is_active boolean, logo_url text, date_format text, time_format text)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT w.id, w.name, w.slug, w.is_active, w.logo_url, w.date_format, w.time_format
  FROM public.workspaces w
  WHERE lower(w.slug) = lower(_slug)
  LIMIT 1;
$$;

REVOKE EXECUTE ON FUNCTION public.get_workspace_by_slug(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_workspace_by_slug(text) TO anon, authenticated;

DROP POLICY IF EXISTS "Workspace logos are publicly readable" ON storage.objects;
DROP POLICY IF EXISTS "Workspace admins can upload logos" ON storage.objects;
DROP POLICY IF EXISTS "Workspace admins can update logos" ON storage.objects;
DROP POLICY IF EXISTS "Workspace admins can delete logos" ON storage.objects;

CREATE POLICY "Workspace logos are publicly readable"
ON storage.objects FOR SELECT
USING (bucket_id = 'workspace-logos');

CREATE POLICY "Workspace admins can upload logos"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'workspace-logos'
  AND (
    public.is_platform_admin(auth.uid())
    OR public.is_workspace_admin(auth.uid(), (split_part(name, '/', 1))::uuid)
  )
);

CREATE POLICY "Workspace admins can update logos"
ON storage.objects FOR UPDATE TO authenticated
USING (
  bucket_id = 'workspace-logos'
  AND (
    public.is_platform_admin(auth.uid())
    OR public.is_workspace_admin(auth.uid(), (split_part(name, '/', 1))::uuid)
  )
);

CREATE POLICY "Workspace admins can delete logos"
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'workspace-logos'
  AND (
    public.is_platform_admin(auth.uid())
    OR public.is_workspace_admin(auth.uid(), (split_part(name, '/', 1))::uuid)
  )
);

-- >>> MIGRATION: 20260709153356_37095e51-698a-4c8c-9bef-d395e4b5cb0e.sql
-- =============================================================
-- 1) Private schema for internal SECURITY DEFINER helpers
-- =============================================================
CREATE SCHEMA IF NOT EXISTS private;
GRANT USAGE ON SCHEMA private TO authenticated, service_role;

-- Recreate helpers in private schema
CREATE OR REPLACE FUNCTION private.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
$$;

CREATE OR REPLACE FUNCTION private.is_platform_admin(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = 'platform_admin')
$$;

CREATE OR REPLACE FUNCTION private.is_workspace_member(_user_id uuid, _workspace_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.workspace_members WHERE user_id = _user_id AND workspace_id = _workspace_id)
      OR EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = 'platform_admin')
$$;

CREATE OR REPLACE FUNCTION private.is_workspace_admin(_user_id uuid, _workspace_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = 'platform_admin')
      OR EXISTS (SELECT 1 FROM public.workspace_members WHERE user_id = _user_id AND workspace_id = _workspace_id AND role = 'admin')
$$;

CREATE OR REPLACE FUNCTION private.workspace_role(_user_id uuid, _workspace_id uuid)
RETURNS public.app_role LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT role FROM public.workspace_members WHERE user_id = _user_id AND workspace_id = _workspace_id LIMIT 1
$$;

CREATE OR REPLACE FUNCTION private.has_permission(_user_id uuid, _workspace_id uuid, _perm text)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _role public.app_role;
BEGIN
  IF EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = 'platform_admin') THEN RETURN true; END IF;
  SELECT role INTO _role FROM public.workspace_members WHERE user_id = _user_id AND workspace_id = _workspace_id;
  IF _role IS NULL THEN RETURN false; END IF;
  IF _role = 'admin' THEN RETURN true; END IF;
  RETURN EXISTS (
    SELECT 1 FROM public.role_permissions
    WHERE workspace_id = _workspace_id AND role = _role AND permission_key = _perm AND allowed = true
  );
END; $$;

CREATE OR REPLACE FUNCTION private.shares_workspace_with(_viewer uuid, _target uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.workspace_members m1
    JOIN public.workspace_members m2 ON m1.workspace_id = m2.workspace_id
    WHERE m1.user_id = _viewer AND m2.user_id = _target
  )
$$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA private FROM PUBLIC;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA private TO authenticated, service_role;

-- =============================================================
-- 2) Recreate all RLS policies to reference private.* helpers
-- =============================================================

-- departments
DROP POLICY IF EXISTS departments_select ON public.departments;
DROP POLICY IF EXISTS departments_insert ON public.departments;
DROP POLICY IF EXISTS departments_update ON public.departments;
DROP POLICY IF EXISTS departments_delete ON public.departments;
CREATE POLICY departments_select ON public.departments FOR SELECT TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY departments_insert ON public.departments FOR INSERT TO authenticated WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY departments_update ON public.departments FOR UPDATE TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY departments_delete ON public.departments FOR DELETE TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id));

-- employees
DROP POLICY IF EXISTS employees_select ON public.employees;
DROP POLICY IF EXISTS employees_insert ON public.employees;
DROP POLICY IF EXISTS employees_update ON public.employees;
DROP POLICY IF EXISTS employees_delete ON public.employees;
CREATE POLICY employees_select ON public.employees FOR SELECT TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY employees_insert ON public.employees FOR INSERT TO authenticated WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY employees_update ON public.employees FOR UPDATE TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY employees_delete ON public.employees FOR DELETE TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id));

-- leads
DROP POLICY IF EXISTS leads_select ON public.leads;
DROP POLICY IF EXISTS leads_insert ON public.leads;
DROP POLICY IF EXISTS leads_update ON public.leads;
DROP POLICY IF EXISTS leads_delete ON public.leads;
CREATE POLICY leads_select ON public.leads FOR SELECT TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY leads_insert ON public.leads FOR INSERT TO authenticated WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY leads_update ON public.leads FOR UPDATE TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY leads_delete ON public.leads FOR DELETE TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id));

-- locations
DROP POLICY IF EXISTS locations_select ON public.locations;
DROP POLICY IF EXISTS locations_insert ON public.locations;
DROP POLICY IF EXISTS locations_update ON public.locations;
DROP POLICY IF EXISTS locations_delete ON public.locations;
CREATE POLICY locations_select ON public.locations FOR SELECT TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY locations_insert ON public.locations FOR INSERT TO authenticated WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY locations_update ON public.locations FOR UPDATE TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY locations_delete ON public.locations FOR DELETE TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id));

-- products
DROP POLICY IF EXISTS products_select ON public.products;
DROP POLICY IF EXISTS products_insert ON public.products;
DROP POLICY IF EXISTS products_update ON public.products;
DROP POLICY IF EXISTS products_delete ON public.products;
CREATE POLICY products_select ON public.products FOR SELECT TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY products_insert ON public.products FOR INSERT TO authenticated WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY products_update ON public.products FOR UPDATE TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY products_delete ON public.products FOR DELETE TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id));

-- purchases
DROP POLICY IF EXISTS purchases_select ON public.purchases;
DROP POLICY IF EXISTS purchases_insert ON public.purchases;
DROP POLICY IF EXISTS purchases_update ON public.purchases;
DROP POLICY IF EXISTS purchases_delete ON public.purchases;
CREATE POLICY purchases_select ON public.purchases FOR SELECT TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY purchases_insert ON public.purchases FOR INSERT TO authenticated WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY purchases_update ON public.purchases FOR UPDATE TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY purchases_delete ON public.purchases FOR DELETE TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id));

-- sales
DROP POLICY IF EXISTS sales_select ON public.sales;
DROP POLICY IF EXISTS sales_insert ON public.sales;
DROP POLICY IF EXISTS sales_update ON public.sales;
DROP POLICY IF EXISTS sales_delete ON public.sales;
CREATE POLICY sales_select ON public.sales FOR SELECT TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY sales_insert ON public.sales FOR INSERT TO authenticated WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY sales_update ON public.sales FOR UPDATE TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY sales_delete ON public.sales FOR DELETE TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id));

-- stocks
DROP POLICY IF EXISTS stocks_select ON public.stocks;
DROP POLICY IF EXISTS stocks_insert ON public.stocks;
DROP POLICY IF EXISTS stocks_update ON public.stocks;
DROP POLICY IF EXISTS stocks_delete ON public.stocks;
CREATE POLICY stocks_select ON public.stocks FOR SELECT TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY stocks_insert ON public.stocks FOR INSERT TO authenticated WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY stocks_update ON public.stocks FOR UPDATE TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY stocks_delete ON public.stocks FOR DELETE TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id));

-- role_permissions
DROP POLICY IF EXISTS "rp: admin manages" ON public.role_permissions;
DROP POLICY IF EXISTS "rp: members view" ON public.role_permissions;
CREATE POLICY "rp: admin manages" ON public.role_permissions FOR ALL TO authenticated
  USING (private.is_workspace_admin(auth.uid(), workspace_id))
  WITH CHECK (private.is_workspace_admin(auth.uid(), workspace_id));
CREATE POLICY "rp: members view" ON public.role_permissions FOR SELECT TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id));

-- workspace_members
DROP POLICY IF EXISTS "wm: admin manages" ON public.workspace_members;
DROP POLICY IF EXISTS "wm: members view" ON public.workspace_members;
CREATE POLICY "wm: admin manages" ON public.workspace_members FOR ALL TO authenticated
  USING (private.is_workspace_admin(auth.uid(), workspace_id))
  WITH CHECK (private.is_workspace_admin(auth.uid(), workspace_id));
CREATE POLICY "wm: members view" ON public.workspace_members FOR SELECT TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id));

-- workspace_modules
DROP POLICY IF EXISTS "wmod: members view" ON public.workspace_modules;
DROP POLICY IF EXISTS "wmod: platform admin manages" ON public.workspace_modules;
CREATE POLICY "wmod: members view" ON public.workspace_modules FOR SELECT TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "wmod: platform admin manages" ON public.workspace_modules FOR ALL TO authenticated
  USING (private.is_platform_admin(auth.uid()))
  WITH CHECK (private.is_platform_admin(auth.uid()));

-- workspaces
DROP POLICY IF EXISTS "Workspaces: platform admin manages" ON public.workspaces;
DROP POLICY IF EXISTS "Workspaces: members can view" ON public.workspaces;
CREATE POLICY "Workspaces: platform admin manages" ON public.workspaces FOR ALL TO authenticated
  USING (private.is_platform_admin(auth.uid()))
  WITH CHECK (private.is_platform_admin(auth.uid()));
CREATE POLICY "Workspaces: members can view" ON public.workspaces FOR SELECT TO authenticated
  USING (private.is_workspace_member(auth.uid(), id));

-- profiles
DROP POLICY IF EXISTS "Profiles: self or co-member view" ON public.profiles;
DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can insert own profile" ON public.profiles;
CREATE POLICY "Profiles: self or co-member view" ON public.profiles FOR SELECT TO authenticated
  USING (auth.uid() = id OR private.shares_workspace_with(auth.uid(), id) OR private.is_platform_admin(auth.uid()));
CREATE POLICY "Users can update own profile" ON public.profiles FOR UPDATE TO authenticated
  USING (auth.uid() = id) WITH CHECK (auth.uid() = id);
CREATE POLICY "Users can insert own profile" ON public.profiles FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = id);

-- user_roles
DROP POLICY IF EXISTS "user_roles: self read" ON public.user_roles;
CREATE POLICY "user_roles: self read" ON public.user_roles FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR private.is_platform_admin(auth.uid()));

-- =============================================================
-- 3) Storage: workspace-logos SELECT restricted to members
-- =============================================================
DROP POLICY IF EXISTS "Workspace logos are publicly readable" ON storage.objects;
DROP POLICY IF EXISTS "Workspace admins can upload logos" ON storage.objects;
DROP POLICY IF EXISTS "Workspace admins can update logos" ON storage.objects;
DROP POLICY IF EXISTS "Workspace admins can delete logos" ON storage.objects;

CREATE POLICY "workspace_logos_member_read" ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'workspace-logos'
  AND (
    private.is_platform_admin(auth.uid())
    OR private.is_workspace_member(auth.uid(), NULLIF(split_part(name, '/', 1), '')::uuid)
  )
);

CREATE POLICY "workspace_logos_admin_insert" ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'workspace-logos'
  AND (
    private.is_platform_admin(auth.uid())
    OR private.is_workspace_admin(auth.uid(), NULLIF(split_part(name, '/', 1), '')::uuid)
  )
);

CREATE POLICY "workspace_logos_admin_update" ON storage.objects FOR UPDATE TO authenticated
USING (
  bucket_id = 'workspace-logos'
  AND (
    private.is_platform_admin(auth.uid())
    OR private.is_workspace_admin(auth.uid(), NULLIF(split_part(name, '/', 1), '')::uuid)
  )
);

CREATE POLICY "workspace_logos_admin_delete" ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'workspace-logos'
  AND (
    private.is_platform_admin(auth.uid())
    OR private.is_workspace_admin(auth.uid(), NULLIF(split_part(name, '/', 1), '')::uuid)
  )
);

-- =============================================================
-- 4) Drop old public helper functions (no longer referenced)
-- =============================================================
DROP FUNCTION IF EXISTS public.has_role(uuid, public.app_role);
DROP FUNCTION IF EXISTS public.is_platform_admin(uuid);
DROP FUNCTION IF EXISTS public.is_workspace_member(uuid, uuid);
DROP FUNCTION IF EXISTS public.is_workspace_admin(uuid, uuid);
DROP FUNCTION IF EXISTS public.workspace_role(uuid, uuid);
DROP FUNCTION IF EXISTS public.has_permission(uuid, uuid, text);
DROP FUNCTION IF EXISTS public.shares_workspace_with(uuid, uuid);

-- =============================================================
-- 5) get_workspace_by_slug: revoke public execute; keep for service_role only.
--    Client will read directly via a narrow anon SELECT on active workspaces.
-- =============================================================
REVOKE EXECUTE ON FUNCTION public.get_workspace_by_slug(text) FROM anon, authenticated, PUBLIC;

-- Allow anon + authenticated to read active workspaces' branding info
-- (all columns are non-sensitive: name, slug, timezone, logo_url, date/time format)
DROP POLICY IF EXISTS "Workspaces: active public branding" ON public.workspaces;
CREATE POLICY "Workspaces: active public branding" ON public.workspaces FOR SELECT TO anon, authenticated
  USING (is_active = true);

GRANT SELECT ON public.workspaces TO anon;

-- >>> MIGRATION: 20260709163021_07a9292c-6e11-4d1f-ac09-b0558a526690.sql
-- Remove the broad anon/authenticated SELECT on public.workspaces
DROP POLICY IF EXISTS "Workspaces: active public branding" ON public.workspaces;

-- Narrow anon-accessible read: only safe branding columns for the sign-in page
CREATE OR REPLACE FUNCTION public.get_workspace_branding(_slug text)
RETURNS TABLE (
  id uuid,
  name text,
  slug text,
  logo_url text,
  date_format text,
  time_format text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT w.id, w.name, w.slug, w.logo_url, w.date_format, w.time_format
  FROM public.workspaces w
  WHERE lower(w.slug) = lower(_slug)
    AND w.is_active = true
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_workspace_branding(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_workspace_branding(text) TO anon, authenticated;

-- >>> MIGRATION: 20260709170246_e956adba-66d9-448a-8825-329e3713813b.sql
-- 1. Locations hierarchy
ALTER TABLE public.locations
  ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'dealer',
  ADD COLUMN IF NOT EXISTS parent_id uuid REFERENCES public.locations(id) ON DELETE RESTRICT;

ALTER TABLE public.locations
  DROP CONSTRAINT IF EXISTS locations_kind_check;
ALTER TABLE public.locations
  ADD CONSTRAINT locations_kind_check CHECK (kind IN ('dealer','branch'));

-- Backfill: any existing rows already default to 'dealer' with no parent.
UPDATE public.locations SET kind = 'dealer', parent_id = NULL WHERE kind IS NULL;

CREATE OR REPLACE FUNCTION public.validate_location_hierarchy()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  parent_kind text;
  parent_ws uuid;
BEGIN
  IF NEW.kind = 'dealer' THEN
    IF NEW.parent_id IS NOT NULL THEN
      RAISE EXCEPTION 'Dealer locations cannot have a parent';
    END IF;
  ELSIF NEW.kind = 'branch' THEN
    IF NEW.parent_id IS NULL THEN
      RAISE EXCEPTION 'Branch locations require a parent dealer';
    END IF;
    SELECT kind, workspace_id INTO parent_kind, parent_ws
      FROM public.locations WHERE id = NEW.parent_id;
    IF parent_kind IS DISTINCT FROM 'dealer' THEN
      RAISE EXCEPTION 'Branch parent must be a dealer';
    END IF;
    IF parent_ws IS DISTINCT FROM NEW.workspace_id THEN
      RAISE EXCEPTION 'Branch and dealer must be in the same workspace';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validate_location_hierarchy ON public.locations;
CREATE TRIGGER trg_validate_location_hierarchy
  BEFORE INSERT OR UPDATE ON public.locations
  FOR EACH ROW EXECUTE FUNCTION public.validate_location_hierarchy();

-- 2. Add dealer_id to transactional tables; add location_id to leads
ALTER TABLE public.sales
  ADD COLUMN IF NOT EXISTS dealer_id uuid REFERENCES public.locations(id) ON DELETE SET NULL;
ALTER TABLE public.purchases
  ADD COLUMN IF NOT EXISTS dealer_id uuid REFERENCES public.locations(id) ON DELETE SET NULL;
ALTER TABLE public.employees
  ADD COLUMN IF NOT EXISTS dealer_id uuid REFERENCES public.locations(id) ON DELETE SET NULL;
ALTER TABLE public.stocks
  ADD COLUMN IF NOT EXISTS dealer_id uuid REFERENCES public.locations(id) ON DELETE SET NULL;
ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS dealer_id uuid REFERENCES public.locations(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS location_id uuid REFERENCES public.locations(id) ON DELETE SET NULL;

-- Backfill: existing rows had location_id as the (dealer-level) location.
UPDATE public.sales     SET dealer_id = location_id WHERE dealer_id IS NULL AND location_id IS NOT NULL;
UPDATE public.purchases SET dealer_id = location_id WHERE dealer_id IS NULL AND location_id IS NOT NULL;
UPDATE public.employees SET dealer_id = location_id WHERE dealer_id IS NULL AND location_id IS NOT NULL;
UPDATE public.stocks    SET dealer_id = location_id WHERE dealer_id IS NULL AND location_id IS NOT NULL;

-- Since existing locations became dealers, existing location_id points at a dealer,
-- not a branch. Move it to dealer_id and null the branch reference.
UPDATE public.sales     SET location_id = NULL WHERE location_id = dealer_id;
UPDATE public.purchases SET location_id = NULL WHERE location_id = dealer_id;
UPDATE public.employees SET location_id = NULL WHERE location_id = dealer_id;
-- stocks.location_id is NOT NULL; keep it pointing at the dealer for now — a branch is optional.
-- We relax the NOT NULL to allow future rows to store branch OR dealer separately.
ALTER TABLE public.stocks ALTER COLUMN location_id DROP NOT NULL;
UPDATE public.stocks    SET location_id = NULL WHERE location_id = dealer_id;

-- 3. Trigger to derive/validate dealer from branch on transactional tables
CREATE OR REPLACE FUNCTION public.sync_dealer_from_branch()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  branch_parent uuid;
  branch_kind text;
BEGIN
  IF NEW.location_id IS NOT NULL THEN
    SELECT parent_id, kind INTO branch_parent, branch_kind
      FROM public.locations WHERE id = NEW.location_id;
    IF branch_kind = 'branch' THEN
      IF NEW.dealer_id IS NULL THEN
        NEW.dealer_id := branch_parent;
      ELSIF NEW.dealer_id <> branch_parent THEN
        RAISE EXCEPTION 'Branch does not belong to the selected dealer';
      END IF;
    ELSIF branch_kind = 'dealer' THEN
      -- location_id points at a dealer directly; treat as dealer-level
      IF NEW.dealer_id IS NULL THEN
        NEW.dealer_id := NEW.location_id;
      END IF;
      NEW.location_id := NULL;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_dealer_sales ON public.sales;
CREATE TRIGGER trg_sync_dealer_sales BEFORE INSERT OR UPDATE ON public.sales
  FOR EACH ROW EXECUTE FUNCTION public.sync_dealer_from_branch();

DROP TRIGGER IF EXISTS trg_sync_dealer_purchases ON public.purchases;
CREATE TRIGGER trg_sync_dealer_purchases BEFORE INSERT OR UPDATE ON public.purchases
  FOR EACH ROW EXECUTE FUNCTION public.sync_dealer_from_branch();

DROP TRIGGER IF EXISTS trg_sync_dealer_employees ON public.employees;
CREATE TRIGGER trg_sync_dealer_employees BEFORE INSERT OR UPDATE ON public.employees
  FOR EACH ROW EXECUTE FUNCTION public.sync_dealer_from_branch();

DROP TRIGGER IF EXISTS trg_sync_dealer_stocks ON public.stocks;
CREATE TRIGGER trg_sync_dealer_stocks BEFORE INSERT OR UPDATE ON public.stocks
  FOR EACH ROW EXECUTE FUNCTION public.sync_dealer_from_branch();

DROP TRIGGER IF EXISTS trg_sync_dealer_leads ON public.leads;
CREATE TRIGGER trg_sync_dealer_leads BEFORE INSERT OR UPDATE ON public.leads
  FOR EACH ROW EXECUTE FUNCTION public.sync_dealer_from_branch();

-- >>> MIGRATION: 20260709173906_dfa3412d-ba43-460b-953c-6498dfe9a402.sql
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$ BEGIN NEW.updated_at = now(); RETURN NEW; END; $$
LANGUAGE plpgsql SET search_path = public;

CREATE TABLE public.vehicle_types (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, name)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.vehicle_types TO authenticated;
GRANT ALL ON public.vehicle_types TO service_role;
ALTER TABLE public.vehicle_types ENABLE ROW LEVEL SECURITY;
CREATE POLICY "ws members read vehicle_types" ON public.vehicle_types FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = vehicle_types.workspace_id AND m.user_id = auth.uid()));
CREATE POLICY "ws admins manage vehicle_types" ON public.vehicle_types FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = vehicle_types.workspace_id AND m.user_id = auth.uid() AND m.role = 'admin'))
  WITH CHECK (EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = vehicle_types.workspace_id AND m.user_id = auth.uid() AND m.role = 'admin'));

CREATE TABLE public.vehicle_models (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  vehicle_type_id UUID NOT NULL REFERENCES public.vehicle_types(id) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (vehicle_type_id, name)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.vehicle_models TO authenticated;
GRANT ALL ON public.vehicle_models TO service_role;
ALTER TABLE public.vehicle_models ENABLE ROW LEVEL SECURITY;
CREATE POLICY "ws members read vehicle_models" ON public.vehicle_models FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = vehicle_models.workspace_id AND m.user_id = auth.uid()));
CREATE POLICY "ws admins manage vehicle_models" ON public.vehicle_models FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = vehicle_models.workspace_id AND m.user_id = auth.uid() AND m.role = 'admin'))
  WITH CHECK (EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = vehicle_models.workspace_id AND m.user_id = auth.uid() AND m.role = 'admin'));

CREATE TABLE public.vehicle_variants (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  vehicle_model_id UUID NOT NULL REFERENCES public.vehicle_models(id) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (vehicle_model_id, name)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.vehicle_variants TO authenticated;
GRANT ALL ON public.vehicle_variants TO service_role;
ALTER TABLE public.vehicle_variants ENABLE ROW LEVEL SECURITY;
CREATE POLICY "ws members read vehicle_variants" ON public.vehicle_variants FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = vehicle_variants.workspace_id AND m.user_id = auth.uid()));
CREATE POLICY "ws admins manage vehicle_variants" ON public.vehicle_variants FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = vehicle_variants.workspace_id AND m.user_id = auth.uid() AND m.role = 'admin'))
  WITH CHECK (EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = vehicle_variants.workspace_id AND m.user_id = auth.uid() AND m.role = 'admin'));

CREATE TABLE public.colours (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  hex TEXT,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, name)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.colours TO authenticated;
GRANT ALL ON public.colours TO service_role;
ALTER TABLE public.colours ENABLE ROW LEVEL SECURITY;
CREATE POLICY "ws members read colours" ON public.colours FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = colours.workspace_id AND m.user_id = auth.uid()));
CREATE POLICY "ws admins manage colours" ON public.colours FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = colours.workspace_id AND m.user_id = auth.uid() AND m.role = 'admin'))
  WITH CHECK (EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = colours.workspace_id AND m.user_id = auth.uid() AND m.role = 'admin'));

ALTER TABLE public.products
  ADD COLUMN photo_url TEXT,
  ADD COLUMN vehicle_type_id UUID REFERENCES public.vehicle_types(id) ON DELETE RESTRICT,
  ADD COLUMN vehicle_model_id UUID REFERENCES public.vehicle_models(id) ON DELETE RESTRICT,
  ADD COLUMN vehicle_variant_id UUID REFERENCES public.vehicle_variants(id) ON DELETE RESTRICT,
  ADD COLUMN colour_id UUID REFERENCES public.colours(id) ON DELETE RESTRICT;

ALTER TABLE public.products ALTER COLUMN sale_price DROP NOT NULL;
ALTER TABLE public.products ALTER COLUMN cost_price DROP NOT NULL;

CREATE TRIGGER update_vehicle_types_updated_at BEFORE UPDATE ON public.vehicle_types FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_vehicle_models_updated_at BEFORE UPDATE ON public.vehicle_models FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_vehicle_variants_updated_at BEFORE UPDATE ON public.vehicle_variants FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_colours_updated_at BEFORE UPDATE ON public.colours FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- >>> MIGRATION: 20260709173944_3c7c90f5-1b39-41a3-915e-b3e060228a64.sql
CREATE POLICY "ws members read product-photos" ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'product-photos'
  AND EXISTS (
    SELECT 1 FROM public.workspace_members m
    WHERE m.user_id = auth.uid()
      AND m.workspace_id::text = (storage.foldername(name))[1]
  )
);

CREATE POLICY "ws admins insert product-photos" ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'product-photos'
  AND EXISTS (
    SELECT 1 FROM public.workspace_members m
    WHERE m.user_id = auth.uid() AND m.role = 'admin'
      AND m.workspace_id::text = (storage.foldername(name))[1]
  )
);

CREATE POLICY "ws admins update product-photos" ON storage.objects FOR UPDATE TO authenticated
USING (
  bucket_id = 'product-photos'
  AND EXISTS (
    SELECT 1 FROM public.workspace_members m
    WHERE m.user_id = auth.uid() AND m.role = 'admin'
      AND m.workspace_id::text = (storage.foldername(name))[1]
  )
);

CREATE POLICY "ws admins delete product-photos" ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'product-photos'
  AND EXISTS (
    SELECT 1 FROM public.workspace_members m
    WHERE m.user_id = auth.uid() AND m.role = 'admin'
      AND m.workspace_id::text = (storage.foldername(name))[1]
  )
);

-- >>> MIGRATION: 20260709175736_1c245bb5-ff4d-46ab-b11e-5a273f4d84f0.sql
-- 1) New colour_groups table
CREATE TABLE public.colour_groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, name)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.colour_groups TO authenticated;
GRANT ALL ON public.colour_groups TO service_role;

ALTER TABLE public.colour_groups ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Workspace members read colour_groups"
  ON public.colour_groups FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = colour_groups.workspace_id AND wm.user_id = auth.uid()));

CREATE POLICY "Workspace admins manage colour_groups"
  ON public.colour_groups FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = colour_groups.workspace_id AND wm.user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = colour_groups.workspace_id AND wm.user_id = auth.uid()));

CREATE TRIGGER update_colour_groups_updated_at BEFORE UPDATE ON public.colour_groups
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE INDEX idx_colour_groups_workspace ON public.colour_groups(workspace_id);

-- 2) Reset existing colours (clear FKs first)
UPDATE public.products SET colour_id = NULL WHERE colour_id IS NOT NULL;
DELETE FROM public.colours;

-- 3) Add colour_group_id (NOT NULL) on colours
ALTER TABLE public.colours
  ADD COLUMN colour_group_id uuid NOT NULL REFERENCES public.colour_groups(id) ON DELETE RESTRICT;

CREATE INDEX idx_colours_group ON public.colours(colour_group_id);

-- 4) Add colour_group_id (nullable) on products
ALTER TABLE public.products
  ADD COLUMN colour_group_id uuid REFERENCES public.colour_groups(id) ON DELETE RESTRICT;

CREATE INDEX idx_products_colour_group ON public.products(colour_group_id);

-- >>> MIGRATION: 20260709181711_e588a8a6-a384-4595-90b5-452d7262900c.sql
-- 1) Restrict colour_groups writes to workspace admins (align with other setting tables)
DROP POLICY IF EXISTS "Workspace admins manage colour_groups" ON public.colour_groups;
CREATE POLICY "Workspace admins manage colour_groups"
  ON public.colour_groups FOR ALL TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.workspace_members wm
    WHERE wm.workspace_id = colour_groups.workspace_id
      AND wm.user_id = auth.uid()
      AND wm.role = 'admin'
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.workspace_members wm
    WHERE wm.workspace_id = colour_groups.workspace_id
      AND wm.user_id = auth.uid()
      AND wm.role = 'admin'
  ));

-- 2) Revoke EXECUTE on SECURITY DEFINER functions from anon/authenticated/PUBLIC.
-- Trigger functions are invoked by the database itself and don't need caller EXECUTE.
-- Callable branding/slug lookups are now routed through server functions using the service role.
REVOKE EXECUTE ON FUNCTION public.get_workspace_branding(text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.get_workspace_by_slug(text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.grant_super_admin_on_confirm() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.seed_role_permissions() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.validate_location_hierarchy() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.sync_dealer_from_branch() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.update_updated_at_column() FROM PUBLIC, anon, authenticated;

-- >>> MIGRATION: 20260710064621_38553a53-9d9b-4fb3-be1a-a9eea6f5a610.sql
-- vehicle_types
DROP POLICY IF EXISTS "ws admins manage vehicle_types" ON public.vehicle_types;
CREATE POLICY "ws members manage vehicle_types" ON public.vehicle_types
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = vehicle_types.workspace_id AND m.user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = vehicle_types.workspace_id AND m.user_id = auth.uid()));

-- vehicle_models
DROP POLICY IF EXISTS "ws admins manage vehicle_models" ON public.vehicle_models;
CREATE POLICY "ws members manage vehicle_models" ON public.vehicle_models
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = vehicle_models.workspace_id AND m.user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = vehicle_models.workspace_id AND m.user_id = auth.uid()));

-- vehicle_variants
DROP POLICY IF EXISTS "ws admins manage vehicle_variants" ON public.vehicle_variants;
CREATE POLICY "ws members manage vehicle_variants" ON public.vehicle_variants
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = vehicle_variants.workspace_id AND m.user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = vehicle_variants.workspace_id AND m.user_id = auth.uid()));

-- colour_groups
DROP POLICY IF EXISTS "Workspace admins manage colour_groups" ON public.colour_groups;
CREATE POLICY "ws members manage colour_groups" ON public.colour_groups
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = colour_groups.workspace_id AND m.user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = colour_groups.workspace_id AND m.user_id = auth.uid()));

-- colours
DROP POLICY IF EXISTS "ws admins manage colours" ON public.colours;
CREATE POLICY "ws members manage colours" ON public.colours
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = colours.workspace_id AND m.user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = colours.workspace_id AND m.user_id = auth.uid()));

-- >>> MIGRATION: 20260710083857_7d3b7dac-ebd7-48e3-9599-d09c6502fc94.sql
ALTER TABLE public.departments DROP COLUMN IF EXISTS location_id;

-- >>> MIGRATION: 20260710172507_49d7a751-83f4-478e-87e3-07dd914ab083.sql
-- =========================================================================
-- 1. Helper: dealer access check (permissive: any workspace member for MVP;
--    tightened later by adding user↔dealer mapping without changing callers)
-- =========================================================================
CREATE OR REPLACE FUNCTION private.has_dealer_access(_user uuid, _dealer uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public, private
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.locations l
    WHERE l.id = _dealer
      AND private.is_workspace_member(_user, l.workspace_id)
  );
$$;

-- =========================================================================
-- 2. Extend purchases table
-- =========================================================================
ALTER TABLE public.purchases
  ADD COLUMN IF NOT EXISTS load_plan_id uuid,
  ADD COLUMN IF NOT EXISTS paid_by text,
  ADD COLUMN IF NOT EXISTS payment_ref text,
  ADD COLUMN IF NOT EXISTS received_at timestamptz,
  ADD COLUMN IF NOT EXISTS number text,
  ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

-- =========================================================================
-- 3. Number config
-- =========================================================================
CREATE TABLE IF NOT EXISTS public.purchase_number_config (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  dealer_id uuid REFERENCES public.locations(id) ON DELETE CASCADE,
  doc_type text NOT NULL CHECK (doc_type IN ('request','order','load_plan','purchase')),
  prefix text NOT NULL DEFAULT 'PR-',
  next_seq integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS purchase_number_config_ws_dealer_type_key
  ON public.purchase_number_config (workspace_id, COALESCE(dealer_id, '00000000-0000-0000-0000-000000000000'::uuid), doc_type);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.purchase_number_config TO authenticated;
GRANT ALL ON public.purchase_number_config TO service_role;
ALTER TABLE public.purchase_number_config ENABLE ROW LEVEL SECURITY;
CREATE POLICY "pnc_select" ON public.purchase_number_config FOR SELECT TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "pnc_write" ON public.purchase_number_config FOR ALL TO authenticated
  USING (private.is_workspace_admin(auth.uid(), workspace_id))
  WITH CHECK (private.is_workspace_admin(auth.uid(), workspace_id));

-- =========================================================================
-- 4. Approval config
-- =========================================================================
CREATE TABLE IF NOT EXISTS public.purchase_approval_config (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  dealer_id uuid REFERENCES public.locations(id) ON DELETE CASCADE,
  doc_type text NOT NULL CHECK (doc_type IN ('request','order','load_plan','purchase')),
  approver_roles app_role[] NOT NULL DEFAULT ARRAY[]::app_role[],
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS purchase_approval_config_ws_dealer_type_key
  ON public.purchase_approval_config (workspace_id, COALESCE(dealer_id, '00000000-0000-0000-0000-000000000000'::uuid), doc_type);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.purchase_approval_config TO authenticated;
GRANT ALL ON public.purchase_approval_config TO service_role;
ALTER TABLE public.purchase_approval_config ENABLE ROW LEVEL SECURITY;
CREATE POLICY "pac_select" ON public.purchase_approval_config FOR SELECT TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "pac_write" ON public.purchase_approval_config FOR ALL TO authenticated
  USING (private.is_workspace_admin(auth.uid(), workspace_id))
  WITH CHECK (private.is_workspace_admin(auth.uid(), workspace_id));

-- =========================================================================
-- 5. Number generator (SECURITY DEFINER)
-- =========================================================================
CREATE OR REPLACE FUNCTION public.next_purchase_number(_ws uuid, _dealer uuid, _doc_type text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  cfg_id uuid;
  new_prefix text;
  new_seq integer;
BEGIN
  -- Prefer dealer-scoped config, fallback to workspace default (dealer_id IS NULL)
  SELECT id, prefix, next_seq INTO cfg_id, new_prefix, new_seq
    FROM public.purchase_number_config
   WHERE workspace_id = _ws
     AND doc_type = _doc_type
     AND dealer_id = _dealer
   FOR UPDATE;

  IF NOT FOUND THEN
    SELECT id, prefix, next_seq INTO cfg_id, new_prefix, new_seq
      FROM public.purchase_number_config
     WHERE workspace_id = _ws
       AND doc_type = _doc_type
       AND dealer_id IS NULL
     FOR UPDATE;
  END IF;

  IF NOT FOUND THEN
    -- No config at all → seed a workspace default lazily
    new_prefix := CASE _doc_type
      WHEN 'request' THEN 'PR-'
      WHEN 'order' THEN 'PO-'
      WHEN 'load_plan' THEN 'LP-'
      WHEN 'purchase' THEN 'PUR-'
    END;
    new_seq := 1;
    INSERT INTO public.purchase_number_config (workspace_id, dealer_id, doc_type, prefix, next_seq)
    VALUES (_ws, NULL, _doc_type, new_prefix, new_seq + 1)
    RETURNING id INTO cfg_id;
  ELSE
    UPDATE public.purchase_number_config SET next_seq = new_seq + 1, updated_at = now() WHERE id = cfg_id;
  END IF;

  RETURN new_prefix || LPAD(new_seq::text, 4, '0');
END;
$$;
GRANT EXECUTE ON FUNCTION public.next_purchase_number(uuid, uuid, text) TO authenticated;

-- =========================================================================
-- 6. Purchase Requests
-- =========================================================================
CREATE TABLE IF NOT EXISTS public.purchase_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  dealer_id uuid NOT NULL REFERENCES public.locations(id) ON DELETE RESTRICT,
  number text NOT NULL,
  period text,
  date date NOT NULL DEFAULT CURRENT_DATE,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','submitted','approved','rejected','converted')),
  remark text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  approved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, number)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.purchase_requests TO authenticated;
GRANT ALL ON public.purchase_requests TO service_role;
ALTER TABLE public.purchase_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY "pr_select" ON public.purchase_requests FOR SELECT TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "pr_insert" ON public.purchase_requests FOR INSERT TO authenticated
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "pr_update" ON public.purchase_requests FOR UPDATE TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id))
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "pr_delete" ON public.purchase_requests FOR DELETE TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id));

CREATE TABLE IF NOT EXISTS public.purchase_request_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.purchase_requests(id) ON DELETE CASCADE,
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  product_id uuid REFERENCES public.products(id) ON DELETE SET NULL,
  vehicle_model_id uuid REFERENCES public.vehicle_models(id) ON DELETE SET NULL,
  vehicle_variant_id uuid REFERENCES public.vehicle_variants(id) ON DELETE SET NULL,
  colour_id uuid REFERENCES public.colours(id) ON DELETE SET NULL,
  quantity numeric(12,2) NOT NULL DEFAULT 0,
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS pri_request_idx ON public.purchase_request_items(request_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.purchase_request_items TO authenticated;
GRANT ALL ON public.purchase_request_items TO service_role;
ALTER TABLE public.purchase_request_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "pri_all" ON public.purchase_request_items FOR ALL TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id))
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));

-- =========================================================================
-- 7. Purchase Orders
-- =========================================================================
CREATE TABLE IF NOT EXISTS public.purchase_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  dealer_id uuid NOT NULL REFERENCES public.locations(id) ON DELETE RESTRICT,
  purchase_request_id uuid REFERENCES public.purchase_requests(id) ON DELETE SET NULL,
  number text NOT NULL,
  supplier text NOT NULL,
  date date NOT NULL DEFAULT CURRENT_DATE,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','submitted','approved','rejected','sent','closed','cancelled')),
  remark text,
  total numeric(12,2) NOT NULL DEFAULT 0,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  approved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, number)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.purchase_orders TO authenticated;
GRANT ALL ON public.purchase_orders TO service_role;
ALTER TABLE public.purchase_orders ENABLE ROW LEVEL SECURITY;
CREATE POLICY "po_all" ON public.purchase_orders FOR ALL TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id))
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));

CREATE TABLE IF NOT EXISTS public.purchase_order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.purchase_orders(id) ON DELETE CASCADE,
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  product_id uuid REFERENCES public.products(id) ON DELETE SET NULL,
  vehicle_model_id uuid REFERENCES public.vehicle_models(id) ON DELETE SET NULL,
  vehicle_variant_id uuid REFERENCES public.vehicle_variants(id) ON DELETE SET NULL,
  colour_id uuid REFERENCES public.colours(id) ON DELETE SET NULL,
  quantity numeric(12,2) NOT NULL DEFAULT 0,
  unit_price numeric(12,2) NOT NULL DEFAULT 0,
  total numeric(12,2) NOT NULL DEFAULT 0,
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS poi_order_idx ON public.purchase_order_items(order_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.purchase_order_items TO authenticated;
GRANT ALL ON public.purchase_order_items TO service_role;
ALTER TABLE public.purchase_order_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "poi_all" ON public.purchase_order_items FOR ALL TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id))
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));

-- =========================================================================
-- 8. Load Plans
-- =========================================================================
CREATE TABLE IF NOT EXISTS public.load_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  dealer_id uuid NOT NULL REFERENCES public.locations(id) ON DELETE RESTRICT,
  purchase_order_id uuid REFERENCES public.purchase_orders(id) ON DELETE SET NULL,
  number text NOT NULL,
  planned_date date NOT NULL DEFAULT CURRENT_DATE,
  carrier text,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','submitted','approved','rejected','dispatched','received')),
  remark text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  approved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, number)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.load_plans TO authenticated;
GRANT ALL ON public.load_plans TO service_role;
ALTER TABLE public.load_plans ENABLE ROW LEVEL SECURITY;
CREATE POLICY "lp_all" ON public.load_plans FOR ALL TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id))
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));

CREATE TABLE IF NOT EXISTS public.load_plan_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  load_plan_id uuid NOT NULL REFERENCES public.load_plans(id) ON DELETE CASCADE,
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  product_id uuid REFERENCES public.products(id) ON DELETE SET NULL,
  vehicle_model_id uuid REFERENCES public.vehicle_models(id) ON DELETE SET NULL,
  vehicle_variant_id uuid REFERENCES public.vehicle_variants(id) ON DELETE SET NULL,
  colour_id uuid REFERENCES public.colours(id) ON DELETE SET NULL,
  quantity numeric(12,2) NOT NULL DEFAULT 0,
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS lpi_lp_idx ON public.load_plan_items(load_plan_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.load_plan_items TO authenticated;
GRANT ALL ON public.load_plan_items TO service_role;
ALTER TABLE public.load_plan_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "lpi_all" ON public.load_plan_items FOR ALL TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id))
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));

-- =========================================================================
-- 9. Purchase items (child rows on existing purchases table)
-- =========================================================================
CREATE TABLE IF NOT EXISTS public.purchase_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  purchase_id uuid NOT NULL REFERENCES public.purchases(id) ON DELETE CASCADE,
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  product_id uuid REFERENCES public.products(id) ON DELETE SET NULL,
  vehicle_model_id uuid REFERENCES public.vehicle_models(id) ON DELETE SET NULL,
  vehicle_variant_id uuid REFERENCES public.vehicle_variants(id) ON DELETE SET NULL,
  colour_id uuid REFERENCES public.colours(id) ON DELETE SET NULL,
  quantity numeric(12,2) NOT NULL DEFAULT 0,
  unit_price numeric(12,2) NOT NULL DEFAULT 0,
  total numeric(12,2) NOT NULL DEFAULT 0,
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS pi_purchase_idx ON public.purchase_items(purchase_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.purchase_items TO authenticated;
GRANT ALL ON public.purchase_items TO service_role;
ALTER TABLE public.purchase_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "pi_all" ON public.purchase_items FOR ALL TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id))
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));

-- =========================================================================
-- 10. Stock ledger
-- =========================================================================
CREATE TABLE IF NOT EXISTS public.stock_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  dealer_id uuid REFERENCES public.locations(id) ON DELETE SET NULL,
  location_id uuid REFERENCES public.locations(id) ON DELETE SET NULL,
  product_id uuid REFERENCES public.products(id) ON DELETE SET NULL,
  vehicle_model_id uuid REFERENCES public.vehicle_models(id) ON DELETE SET NULL,
  vehicle_variant_id uuid REFERENCES public.vehicle_variants(id) ON DELETE SET NULL,
  colour_id uuid REFERENCES public.colours(id) ON DELETE SET NULL,
  qty_delta numeric(12,2) NOT NULL,
  direction text NOT NULL CHECK (direction IN ('in','out')),
  source_type text NOT NULL,
  source_id uuid,
  reference text,
  note text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS stock_ledger_ws_idx ON public.stock_ledger(workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS stock_ledger_source_idx ON public.stock_ledger(source_type, source_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.stock_ledger TO authenticated;
GRANT ALL ON public.stock_ledger TO service_role;
ALTER TABLE public.stock_ledger ENABLE ROW LEVEL SECURITY;
CREATE POLICY "sl_select" ON public.stock_ledger FOR SELECT TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id));
-- Writes only via SECURITY DEFINER trigger; block direct writes for safety.
CREATE POLICY "sl_admin_write" ON public.stock_ledger FOR ALL TO authenticated
  USING (private.is_workspace_admin(auth.uid(), workspace_id))
  WITH CHECK (private.is_workspace_admin(auth.uid(), workspace_id));

-- =========================================================================
-- 11. Auto-post received purchases to stock ledger + stocks table
-- =========================================================================
CREATE OR REPLACE FUNCTION public.post_purchase_stock_delta(
  _purchase_id uuid,
  _direction text,  -- 'in' or 'out'
  _ref text,
  _actor uuid
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  it record;
  target_loc uuid;
  sign int;
  new_qty numeric;
BEGIN
  sign := CASE WHEN _direction = 'in' THEN 1 ELSE -1 END;

  FOR it IN
    SELECT pi.*, p.workspace_id AS ws, COALESCE(p.location_id, p.dealer_id) AS loc, p.dealer_id
      FROM public.purchase_items pi
      JOIN public.purchases p ON p.id = pi.purchase_id
     WHERE pi.purchase_id = _purchase_id
  LOOP
    target_loc := it.loc;
    -- Update / insert stocks row keyed by (ws, product, location).
    INSERT INTO public.stocks (workspace_id, product_id, location_id, dealer_id, quantity, updated_at)
    VALUES (it.ws, it.product_id, target_loc, it.dealer_id, sign * it.quantity, now())
    ON CONFLICT (workspace_id, product_id, location_id) DO UPDATE
      SET quantity = public.stocks.quantity + (sign * it.quantity),
          updated_at = now(),
          dealer_id = COALESCE(public.stocks.dealer_id, EXCLUDED.dealer_id)
    RETURNING quantity INTO new_qty;

    IF new_qty < 0 THEN
      RAISE EXCEPTION 'Stock would go negative for product % at location %', it.product_id, target_loc;
    END IF;

    INSERT INTO public.stock_ledger (
      workspace_id, dealer_id, location_id, product_id, vehicle_model_id,
      vehicle_variant_id, colour_id, qty_delta, direction, source_type,
      source_id, reference, created_by
    ) VALUES (
      it.ws, it.dealer_id, target_loc, it.product_id, it.vehicle_model_id,
      it.vehicle_variant_id, it.colour_id, sign * it.quantity, _direction, 'purchase',
      _purchase_id, _ref, _actor
    );
  END LOOP;
END;
$$;
GRANT EXECUTE ON FUNCTION public.post_purchase_stock_delta(uuid, text, text, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.trg_purchase_stock_posting()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  was_received boolean;
  is_received boolean;
BEGIN
  is_received := (NEW.status = 'received' AND NEW.received_at IS NOT NULL);
  IF TG_OP = 'INSERT' THEN
    was_received := false;
  ELSE
    was_received := (OLD.status = 'received' AND OLD.received_at IS NOT NULL);
  END IF;

  IF is_received AND NOT was_received THEN
    PERFORM public.post_purchase_stock_delta(NEW.id, 'in', COALESCE(NEW.number, NEW.reference), auth.uid());
  ELSIF was_received AND NOT is_received THEN
    PERFORM public.post_purchase_stock_delta(NEW.id, 'out', COALESCE(NEW.number, NEW.reference), auth.uid());
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_purchases_stock_post ON public.purchases;
CREATE TRIGGER trg_purchases_stock_post
  AFTER INSERT OR UPDATE OF status, received_at ON public.purchases
  FOR EACH ROW EXECUTE FUNCTION public.trg_purchase_stock_posting();

CREATE OR REPLACE FUNCTION public.trg_purchase_delete_reverse()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF OLD.status = 'received' AND OLD.received_at IS NOT NULL THEN
    PERFORM public.post_purchase_stock_delta(OLD.id, 'out', COALESCE(OLD.number, OLD.reference), auth.uid());
  END IF;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_purchases_stock_delete ON public.purchases;
CREATE TRIGGER trg_purchases_stock_delete
  BEFORE DELETE ON public.purchases
  FOR EACH ROW EXECUTE FUNCTION public.trg_purchase_delete_reverse();

-- =========================================================================
-- 12. updated_at triggers on new tables
-- =========================================================================
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_pr_updated_at') THEN
    CREATE TRIGGER trg_pr_updated_at BEFORE UPDATE ON public.purchase_requests FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_po_updated_at') THEN
    CREATE TRIGGER trg_po_updated_at BEFORE UPDATE ON public.purchase_orders FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_lp_updated_at') THEN
    CREATE TRIGGER trg_lp_updated_at BEFORE UPDATE ON public.load_plans FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_purchases_updated_at') THEN
    CREATE TRIGGER trg_purchases_updated_at BEFORE UPDATE ON public.purchases FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_pnc_updated_at') THEN
    CREATE TRIGGER trg_pnc_updated_at BEFORE UPDATE ON public.purchase_number_config FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_pac_updated_at') THEN
    CREATE TRIGGER trg_pac_updated_at BEFORE UPDATE ON public.purchase_approval_config FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
  END IF;
END $$;

-- =========================================================================
-- 13. Permission keys — update seeder function and seed existing workspaces
-- =========================================================================
CREATE OR REPLACE FUNCTION public.seed_role_permissions()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  defaults JSONB := '{
    "senior_manager": ["locations.view","locations.manage","departments.view","departments.manage","employees.view","employees.manage","products.view","products.manage","stocks.view","stocks.adjust","purchases.view","purchases.manage","purchases.delete","purchases.request.view","purchases.request.manage","purchases.request.approve","purchases.order.view","purchases.order.manage","purchases.order.approve","purchases.loadplan.view","purchases.loadplan.manage","purchases.loadplan.approve","purchases.data.view","purchases.data.manage","sales.view","sales.manage","sales.delete","leads.view","leads.manage","leads.delete","leads.report","settings.company","settings.users","audit.view"],
    "general_manager": ["locations.view","locations.manage","departments.view","departments.manage","employees.view","employees.manage","products.view","products.manage","stocks.view","stocks.adjust","purchases.view","purchases.manage","purchases.request.view","purchases.request.manage","purchases.order.view","purchases.order.manage","purchases.order.approve","purchases.loadplan.view","purchases.loadplan.manage","purchases.loadplan.approve","purchases.data.view","purchases.data.manage","sales.view","sales.manage","leads.view","leads.manage","leads.report","settings.users"],
    "manager": ["locations.view","departments.view","employees.view","products.view","products.manage","stocks.view","stocks.adjust","purchases.view","purchases.manage","purchases.request.view","purchases.request.manage","purchases.order.view","purchases.order.manage","purchases.loadplan.view","purchases.data.view","sales.view","sales.manage","leads.view","leads.manage","leads.report"],
    "executive": ["products.view","products.manage","stocks.view","purchases.view","purchases.manage","purchases.request.view","purchases.request.manage","purchases.order.view","purchases.data.view","sales.view","sales.manage","leads.view","leads.manage"],
    "officer": ["products.view","stocks.view","purchases.request.view","purchases.request.manage","sales.view","sales.manage","leads.view","leads.manage"],
    "staff": ["products.view","stocks.view","purchases.request.view","sales.view","leads.view"]
  }'::jsonb;
  r TEXT;
  p TEXT;
  all_perms TEXT[] := ARRAY[
    'locations.view','locations.manage','departments.view','departments.manage',
    'employees.view','employees.manage','products.view','products.manage',
    'stocks.view','stocks.adjust','purchases.view','purchases.manage','purchases.delete',
    'purchases.request.view','purchases.request.manage','purchases.request.approve',
    'purchases.order.view','purchases.order.manage','purchases.order.approve',
    'purchases.loadplan.view','purchases.loadplan.manage','purchases.loadplan.approve',
    'purchases.data.view','purchases.data.manage',
    'sales.view','sales.manage','sales.delete','leads.view','leads.manage','leads.delete','leads.report',
    'settings.company','settings.roles','settings.users','audit.view'
  ];
BEGIN
  FOR r IN SELECT jsonb_object_keys(defaults) LOOP
    FOREACH p IN ARRAY all_perms LOOP
      INSERT INTO public.role_permissions (workspace_id, role, permission_key, allowed)
      VALUES (NEW.id, r::app_role, p, (defaults -> r) ? p)
      ON CONFLICT DO NOTHING;
    END LOOP;
  END LOOP;

  INSERT INTO public.workspace_modules (workspace_id, module_key, enabled)
  SELECT NEW.id, m, true FROM unnest(ARRAY['locations','departments','employees','products','stocks','purchases','sales','leads']) m
  ON CONFLICT DO NOTHING;

  -- Seed default number-config rows (workspace-level; dealer overrides created on demand)
  INSERT INTO public.purchase_number_config (workspace_id, dealer_id, doc_type, prefix, next_seq)
  VALUES
    (NEW.id, NULL, 'request', 'PR-', 1),
    (NEW.id, NULL, 'order', 'PO-', 1),
    (NEW.id, NULL, 'load_plan', 'LP-', 1),
    (NEW.id, NULL, 'purchase', 'PUR-', 1)
  ON CONFLICT DO NOTHING;

  -- Seed default approval-config rows
  INSERT INTO public.purchase_approval_config (workspace_id, dealer_id, doc_type, approver_roles)
  VALUES
    (NEW.id, NULL, 'request', ARRAY['senior_manager','general_manager','admin']::app_role[]),
    (NEW.id, NULL, 'order', ARRAY['general_manager','admin']::app_role[]),
    (NEW.id, NULL, 'load_plan', ARRAY['general_manager','admin']::app_role[]),
    (NEW.id, NULL, 'purchase', ARRAY['general_manager','admin']::app_role[])
  ON CONFLICT DO NOTHING;

  RETURN NEW;
END;
$$;

-- Backfill: apply new keys/configs to every existing workspace
DO $$
DECLARE
  ws record;
  role_key text;
  perm text;
  defaults JSONB := '{
    "senior_manager": ["purchases.request.view","purchases.request.manage","purchases.request.approve","purchases.order.view","purchases.order.manage","purchases.order.approve","purchases.loadplan.view","purchases.loadplan.manage","purchases.loadplan.approve","purchases.data.view","purchases.data.manage"],
    "general_manager": ["purchases.request.view","purchases.request.manage","purchases.order.view","purchases.order.manage","purchases.order.approve","purchases.loadplan.view","purchases.loadplan.manage","purchases.loadplan.approve","purchases.data.view","purchases.data.manage"],
    "manager": ["purchases.request.view","purchases.request.manage","purchases.order.view","purchases.order.manage","purchases.loadplan.view","purchases.data.view"],
    "executive": ["purchases.request.view","purchases.request.manage","purchases.order.view","purchases.data.view"],
    "officer": ["purchases.request.view","purchases.request.manage"],
    "staff": ["purchases.request.view"]
  }'::jsonb;
  new_perms TEXT[] := ARRAY[
    'purchases.request.view','purchases.request.manage','purchases.request.approve',
    'purchases.order.view','purchases.order.manage','purchases.order.approve',
    'purchases.loadplan.view','purchases.loadplan.manage','purchases.loadplan.approve',
    'purchases.data.view','purchases.data.manage'
  ];
BEGIN
  FOR ws IN SELECT id FROM public.workspaces LOOP
    FOR role_key IN SELECT jsonb_object_keys(defaults) LOOP
      FOREACH perm IN ARRAY new_perms LOOP
        INSERT INTO public.role_permissions (workspace_id, role, permission_key, allowed)
        VALUES (ws.id, role_key::app_role, perm, (defaults -> role_key) ? perm)
        ON CONFLICT DO NOTHING;
      END LOOP;
    END LOOP;

    INSERT INTO public.purchase_number_config (workspace_id, dealer_id, doc_type, prefix, next_seq)
    VALUES
      (ws.id, NULL, 'request', 'PR-', 1),
      (ws.id, NULL, 'order', 'PO-', 1),
      (ws.id, NULL, 'load_plan', 'LP-', 1),
      (ws.id, NULL, 'purchase', 'PUR-', 1)
    ON CONFLICT DO NOTHING;

    INSERT INTO public.purchase_approval_config (workspace_id, dealer_id, doc_type, approver_roles)
    VALUES
      (ws.id, NULL, 'request', ARRAY['senior_manager','general_manager','admin']::app_role[]),
      (ws.id, NULL, 'order', ARRAY['general_manager','admin']::app_role[]),
      (ws.id, NULL, 'load_plan', ARRAY['general_manager','admin']::app_role[]),
      (ws.id, NULL, 'purchase', ARRAY['general_manager','admin']::app_role[])
    ON CONFLICT DO NOTHING;
  END LOOP;
END $$;

-- >>> MIGRATION: 20260710172533_afaf4762-7cab-4f36-8252-ec7069f5fc81.sql
REVOKE ALL ON FUNCTION public.next_purchase_number(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.next_purchase_number(uuid, uuid, text) TO authenticated;

REVOKE ALL ON FUNCTION public.post_purchase_stock_delta(uuid, text, text, uuid) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.trg_purchase_stock_posting() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trg_purchase_delete_reverse() FROM PUBLIC, anon, authenticated;

-- >>> MIGRATION: 20260710172558_05f6a29f-47b0-44ae-9903-8d07a423846f.sql
CREATE OR REPLACE FUNCTION public.next_purchase_number(_ws uuid, _dealer uuid, _doc_type text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  cfg_id uuid;
  new_prefix text;
  new_seq integer;
BEGIN
  IF NOT private.is_workspace_member(auth.uid(), _ws) THEN
    RAISE EXCEPTION 'Not a member of this workspace';
  END IF;

  SELECT id, prefix, next_seq INTO cfg_id, new_prefix, new_seq
    FROM public.purchase_number_config
   WHERE workspace_id = _ws
     AND doc_type = _doc_type
     AND dealer_id = _dealer
   FOR UPDATE;

  IF NOT FOUND THEN
    SELECT id, prefix, next_seq INTO cfg_id, new_prefix, new_seq
      FROM public.purchase_number_config
     WHERE workspace_id = _ws
       AND doc_type = _doc_type
       AND dealer_id IS NULL
     FOR UPDATE;
  END IF;

  IF NOT FOUND THEN
    new_prefix := CASE _doc_type
      WHEN 'request' THEN 'PR-'
      WHEN 'order' THEN 'PO-'
      WHEN 'load_plan' THEN 'LP-'
      WHEN 'purchase' THEN 'PUR-'
    END;
    new_seq := 1;
    INSERT INTO public.purchase_number_config (workspace_id, dealer_id, doc_type, prefix, next_seq)
    VALUES (_ws, NULL, _doc_type, new_prefix, new_seq + 1)
    RETURNING id INTO cfg_id;
  ELSE
    UPDATE public.purchase_number_config SET next_seq = new_seq + 1, updated_at = now() WHERE id = cfg_id;
  END IF;

  RETURN new_prefix || LPAD(new_seq::text, 4, '0');
END;
$$;

-- >>> MIGRATION: 20260711073607_31a17835-5d93-44de-b099-5ab7308f0d8c.sql
ALTER TABLE public.load_plans ADD COLUMN IF NOT EXISTS purchase_request_id uuid REFERENCES public.purchase_requests(id) ON DELETE SET NULL;
ALTER TABLE public.purchase_orders ADD COLUMN IF NOT EXISTS load_plan_id uuid REFERENCES public.load_plans(id) ON DELETE SET NULL;
ALTER TABLE public.purchases ADD COLUMN IF NOT EXISTS purchase_order_id uuid REFERENCES public.purchase_orders(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_load_plans_request ON public.load_plans(purchase_request_id);
CREATE INDEX IF NOT EXISTS idx_purchase_orders_loadplan ON public.purchase_orders(load_plan_id);
CREATE INDEX IF NOT EXISTS idx_purchases_order ON public.purchases(purchase_order_id);

-- >>> MIGRATION: 20260711080030_0de65652-c695-4f82-a9ff-7b6bfdde883e.sql
CREATE UNIQUE INDEX IF NOT EXISTS purchase_requests_ws_dealer_period_active_uidx
ON public.purchase_requests (workspace_id, dealer_id, period)
WHERE period IS NOT NULL AND status NOT IN ('cancelled', 'rejected');

-- >>> MIGRATION: 20260711080525_5457014f-1086-415d-8f4d-d464e0db8142.sql
CREATE OR REPLACE FUNCTION public.enforce_unique_request_per_period()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.period IS NULL THEN
    RETURN NEW;
  END IF;
  IF NEW.status IN ('cancelled', 'rejected') THEN
    RETURN NEW;
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.purchase_requests
    WHERE workspace_id = NEW.workspace_id
      AND dealer_id = NEW.dealer_id
      AND period = NEW.period
      AND status NOT IN ('cancelled', 'rejected')
      AND id <> NEW.id
  ) THEN
    RAISE EXCEPTION 'A purchase request for this dealer and period already exists.'
      USING ERRCODE = '23505';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_unique_request_per_period ON public.purchase_requests;
CREATE TRIGGER trg_enforce_unique_request_per_period
BEFORE INSERT OR UPDATE OF workspace_id, dealer_id, period, status
ON public.purchase_requests
FOR EACH ROW
EXECUTE FUNCTION public.enforce_unique_request_per_period();

-- >>> MIGRATION: 20260711080542_77880e13-ad06-4ba9-addb-4c324c97030a.sql
REVOKE EXECUTE ON FUNCTION public.enforce_unique_request_per_period() FROM PUBLIC, anon, authenticated;

-- >>> MIGRATION: 20260711081806_fcabff5f-b752-4ad4-bafd-35bb607650b3.sql
DROP INDEX IF EXISTS public.purchase_requests_ws_dealer_period_active_uidx;

CREATE UNIQUE INDEX IF NOT EXISTS purchase_requests_ws_dealer_period_approved_uidx
ON public.purchase_requests (workspace_id, dealer_id, period)
WHERE period IS NOT NULL AND status = 'approved';

CREATE OR REPLACE FUNCTION public.enforce_unique_request_per_period()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.period IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.status IS DISTINCT FROM 'approved' THEN
    RETURN NEW;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.purchase_requests
    WHERE workspace_id = NEW.workspace_id
      AND dealer_id = NEW.dealer_id
      AND period = NEW.period
      AND status = 'approved'
      AND id <> NEW.id
  ) THEN
    RAISE EXCEPTION 'An approved purchase request for this dealer and period already exists.'
      USING ERRCODE = '23505';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_unique_request_per_period ON public.purchase_requests;
CREATE TRIGGER trg_enforce_unique_request_per_period
BEFORE INSERT OR UPDATE OF workspace_id, dealer_id, period, status
ON public.purchase_requests
FOR EACH ROW
EXECUTE FUNCTION public.enforce_unique_request_per_period();

REVOKE EXECUTE ON FUNCTION public.enforce_unique_request_per_period() FROM PUBLIC, anon, authenticated;

-- >>> MIGRATION: 20260711083246_65c000a6-3fce-4d6b-b461-70ae07b431f9.sql
-- Revoke EXECUTE from anon/authenticated/public on SECURITY DEFINER functions
-- that should only be invoked by triggers or the system, not by signed-in users directly.

REVOKE EXECUTE ON FUNCTION public.grant_super_admin_on_confirm() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.trg_purchase_delete_reverse() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.trg_purchase_stock_posting() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.post_purchase_stock_delta(uuid, text, text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.enforce_unique_request_per_period() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.seed_role_permissions() FROM PUBLIC, anon, authenticated;

-- >>> MIGRATION: 20260711083331_6fb89b90-9ddb-4805-9e4f-06fd361554b3.sql
REVOKE EXECUTE ON FUNCTION public.get_workspace_by_slug(text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.get_workspace_branding(text) FROM PUBLIC, anon, authenticated;

-- Convert next_purchase_number to SECURITY INVOKER; membership check + RLS on purchase_number_config still apply.
CREATE OR REPLACE FUNCTION public.next_purchase_number(_ws uuid, _dealer uuid, _doc_type text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO 'public'
AS $function$
DECLARE
  cfg_id uuid;
  new_prefix text;
  new_seq integer;
BEGIN
  IF NOT private.is_workspace_member(auth.uid(), _ws) THEN
    RAISE EXCEPTION 'Not a member of this workspace';
  END IF;

  SELECT id, prefix, next_seq INTO cfg_id, new_prefix, new_seq
    FROM public.purchase_number_config
   WHERE workspace_id = _ws
     AND doc_type = _doc_type
     AND dealer_id = _dealer
   FOR UPDATE;

  IF NOT FOUND THEN
    SELECT id, prefix, next_seq INTO cfg_id, new_prefix, new_seq
      FROM public.purchase_number_config
     WHERE workspace_id = _ws
       AND doc_type = _doc_type
       AND dealer_id IS NULL
     FOR UPDATE;
  END IF;

  IF NOT FOUND THEN
    new_prefix := CASE _doc_type
      WHEN 'request' THEN 'PR-'
      WHEN 'order' THEN 'PO-'
      WHEN 'load_plan' THEN 'LP-'
      WHEN 'purchase' THEN 'PUR-'
    END;
    new_seq := 1;
    INSERT INTO public.purchase_number_config (workspace_id, dealer_id, doc_type, prefix, next_seq)
    VALUES (_ws, NULL, _doc_type, new_prefix, new_seq + 1)
    RETURNING id INTO cfg_id;
  ELSE
    UPDATE public.purchase_number_config SET next_seq = new_seq + 1, updated_at = now() WHERE id = cfg_id;
  END IF;

  RETURN new_prefix || LPAD(new_seq::text, 4, '0');
END;
$function$;

-- >>> MIGRATION: 20260711101904_13e5c1fa-729e-4b6c-ad0e-98171b032922.sql
-- 1. stock_transfers
CREATE TABLE public.stock_transfers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  number text,
  transfer_date date NOT NULL DEFAULT CURRENT_DATE,
  from_dealer_id uuid REFERENCES public.locations(id),
  from_location_id uuid REFERENCES public.locations(id),
  to_dealer_id uuid REFERENCES public.locations(id),
  to_location_id uuid REFERENCES public.locations(id),
  note text,
  status text NOT NULL DEFAULT 'draft',
  posted_at timestamptz,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT stock_transfers_status_chk CHECK (status IN ('draft','posted','cancelled'))
);
CREATE INDEX ON public.stock_transfers(workspace_id);
CREATE UNIQUE INDEX stock_transfers_ws_number_key ON public.stock_transfers(workspace_id, number) WHERE number IS NOT NULL;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.stock_transfers TO authenticated;
GRANT ALL ON public.stock_transfers TO service_role;
ALTER TABLE public.stock_transfers ENABLE ROW LEVEL SECURITY;

CREATE POLICY "ws members read transfers" ON public.stock_transfers
  FOR SELECT TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "ws members write transfers" ON public.stock_transfers
  FOR INSERT TO authenticated
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "ws members update transfers" ON public.stock_transfers
  FOR UPDATE TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id))
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "ws members delete draft transfers" ON public.stock_transfers
  FOR DELETE TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id) AND status <> 'posted');

CREATE TRIGGER trg_stock_transfers_updated_at
  BEFORE UPDATE ON public.stock_transfers
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 2. stock_transfer_items
CREATE TABLE public.stock_transfer_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  transfer_id uuid NOT NULL REFERENCES public.stock_transfers(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id),
  quantity numeric NOT NULL CHECK (quantity > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON public.stock_transfer_items(transfer_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.stock_transfer_items TO authenticated;
GRANT ALL ON public.stock_transfer_items TO service_role;
ALTER TABLE public.stock_transfer_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "ws members read transfer items" ON public.stock_transfer_items
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.stock_transfers t
                  WHERE t.id = transfer_id
                    AND private.is_workspace_member(auth.uid(), t.workspace_id)));
CREATE POLICY "ws members write transfer items" ON public.stock_transfer_items
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.stock_transfers t
                  WHERE t.id = transfer_id
                    AND private.is_workspace_member(auth.uid(), t.workspace_id)
                    AND t.status = 'draft'))
  WITH CHECK (EXISTS (SELECT 1 FROM public.stock_transfers t
                       WHERE t.id = transfer_id
                         AND private.is_workspace_member(auth.uid(), t.workspace_id)
                         AND t.status = 'draft'));

-- 3. next_stock_transfer_number
CREATE OR REPLACE FUNCTION public.next_stock_transfer_number(_ws uuid)
RETURNS text
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  n int;
BEGIN
  IF NOT private.is_workspace_member(auth.uid(), _ws) THEN
    RAISE EXCEPTION 'Not a member of this workspace';
  END IF;
  SELECT COALESCE(MAX(NULLIF(regexp_replace(number, '\D', '', 'g'), '')::int), 0) + 1
    INTO n FROM public.stock_transfers WHERE workspace_id = _ws;
  RETURN 'ST-' || LPAD(n::text, 4, '0');
END;
$$;
REVOKE ALL ON FUNCTION public.next_stock_transfer_number(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.next_stock_transfer_number(uuid) TO authenticated;

-- 4. post_stock_transfer — SECURITY DEFINER (writes ledger + stocks atomically)
CREATE OR REPLACE FUNCTION public.post_stock_transfer(_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  t record;
  it record;
  new_qty numeric;
  ref text;
BEGIN
  SELECT * INTO t FROM public.stock_transfers WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Transfer not found'; END IF;
  IF NOT private.is_workspace_member(auth.uid(), t.workspace_id) THEN
    RAISE EXCEPTION 'Not a member of this workspace';
  END IF;
  IF t.status <> 'draft' THEN
    RAISE EXCEPTION 'Only draft transfers can be posted';
  END IF;
  IF t.from_dealer_id IS NULL AND t.from_location_id IS NULL THEN
    RAISE EXCEPTION 'Source dealer/branch is required';
  END IF;
  IF t.to_dealer_id IS NULL AND t.to_location_id IS NULL THEN
    RAISE EXCEPTION 'Destination dealer/branch is required';
  END IF;
  IF (t.from_dealer_id, t.from_location_id) IS NOT DISTINCT FROM (t.to_dealer_id, t.to_location_id) THEN
    RAISE EXCEPTION 'Source and destination must differ';
  END IF;

  ref := COALESCE(t.number, t.id::text);

  FOR it IN SELECT * FROM public.stock_transfer_items WHERE transfer_id = _id LOOP
    -- OUT at source
    INSERT INTO public.stocks (workspace_id, product_id, location_id, dealer_id, quantity, updated_at)
    VALUES (t.workspace_id, it.product_id, t.from_location_id, t.from_dealer_id, -it.quantity, now())
    ON CONFLICT (workspace_id, product_id, location_id) DO UPDATE
      SET quantity = public.stocks.quantity - it.quantity,
          updated_at = now(),
          dealer_id = COALESCE(public.stocks.dealer_id, EXCLUDED.dealer_id)
    RETURNING quantity INTO new_qty;
    IF new_qty < 0 THEN
      RAISE EXCEPTION 'Insufficient stock at source for product %', it.product_id;
    END IF;

    INSERT INTO public.stock_ledger (workspace_id, dealer_id, location_id, product_id,
      qty_delta, direction, source_type, source_id, reference, created_by)
    VALUES (t.workspace_id, t.from_dealer_id, t.from_location_id, it.product_id,
      -it.quantity, 'out', 'transfer', t.id, ref, auth.uid());

    -- IN at destination
    INSERT INTO public.stocks (workspace_id, product_id, location_id, dealer_id, quantity, updated_at)
    VALUES (t.workspace_id, it.product_id, t.to_location_id, t.to_dealer_id, it.quantity, now())
    ON CONFLICT (workspace_id, product_id, location_id) DO UPDATE
      SET quantity = public.stocks.quantity + it.quantity,
          updated_at = now(),
          dealer_id = COALESCE(public.stocks.dealer_id, EXCLUDED.dealer_id);

    INSERT INTO public.stock_ledger (workspace_id, dealer_id, location_id, product_id,
      qty_delta, direction, source_type, source_id, reference, created_by)
    VALUES (t.workspace_id, t.to_dealer_id, t.to_location_id, it.product_id,
      it.quantity, 'in', 'transfer', t.id, ref, auth.uid());
  END LOOP;

  UPDATE public.stock_transfers SET status = 'posted', posted_at = now() WHERE id = _id;
END;
$$;
REVOKE ALL ON FUNCTION public.post_stock_transfer(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.post_stock_transfer(uuid) TO authenticated;

-- >>> MIGRATION: 20260711102012_b8c6135a-a34b-4bf3-b1a5-697c6c60169b.sql
-- Allow ws members to insert adjustment/transfer ledger rows (needed for
-- Stock Adjustment and Stock Transfer features). Admin-write policy remains.
CREATE POLICY "sl_member_insert_ops" ON public.stock_ledger
  FOR INSERT TO authenticated
  WITH CHECK (
    private.is_workspace_member(auth.uid(), workspace_id)
    AND source_type IN ('adjustment','transfer')
  );

-- Make post_stock_transfer SECURITY INVOKER so it runs under RLS
CREATE OR REPLACE FUNCTION public.post_stock_transfer(_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  t record;
  it record;
  new_qty numeric;
  ref text;
BEGIN
  SELECT * INTO t FROM public.stock_transfers WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Transfer not found'; END IF;
  IF t.status <> 'draft' THEN
    RAISE EXCEPTION 'Only draft transfers can be posted';
  END IF;
  IF t.from_dealer_id IS NULL AND t.from_location_id IS NULL THEN
    RAISE EXCEPTION 'Source dealer/branch is required';
  END IF;
  IF t.to_dealer_id IS NULL AND t.to_location_id IS NULL THEN
    RAISE EXCEPTION 'Destination dealer/branch is required';
  END IF;
  IF (t.from_dealer_id, t.from_location_id) IS NOT DISTINCT FROM (t.to_dealer_id, t.to_location_id) THEN
    RAISE EXCEPTION 'Source and destination must differ';
  END IF;

  ref := COALESCE(t.number, t.id::text);

  FOR it IN SELECT * FROM public.stock_transfer_items WHERE transfer_id = _id LOOP
    INSERT INTO public.stocks (workspace_id, product_id, location_id, dealer_id, quantity, updated_at)
    VALUES (t.workspace_id, it.product_id, t.from_location_id, t.from_dealer_id, -it.quantity, now())
    ON CONFLICT (workspace_id, product_id, location_id) DO UPDATE
      SET quantity = public.stocks.quantity - it.quantity,
          updated_at = now(),
          dealer_id = COALESCE(public.stocks.dealer_id, EXCLUDED.dealer_id)
    RETURNING quantity INTO new_qty;
    IF new_qty < 0 THEN
      RAISE EXCEPTION 'Insufficient stock at source for product %', it.product_id;
    END IF;

    INSERT INTO public.stock_ledger (workspace_id, dealer_id, location_id, product_id,
      qty_delta, direction, source_type, source_id, reference, created_by)
    VALUES (t.workspace_id, t.from_dealer_id, t.from_location_id, it.product_id,
      -it.quantity, 'out', 'transfer', t.id, ref, auth.uid());

    INSERT INTO public.stocks (workspace_id, product_id, location_id, dealer_id, quantity, updated_at)
    VALUES (t.workspace_id, it.product_id, t.to_location_id, t.to_dealer_id, it.quantity, now())
    ON CONFLICT (workspace_id, product_id, location_id) DO UPDATE
      SET quantity = public.stocks.quantity + it.quantity,
          updated_at = now(),
          dealer_id = COALESCE(public.stocks.dealer_id, EXCLUDED.dealer_id);

    INSERT INTO public.stock_ledger (workspace_id, dealer_id, location_id, product_id,
      qty_delta, direction, source_type, source_id, reference, created_by)
    VALUES (t.workspace_id, t.to_dealer_id, t.to_location_id, it.product_id,
      it.quantity, 'in', 'transfer', t.id, ref, auth.uid());
  END LOOP;

  UPDATE public.stock_transfers SET status = 'posted', posted_at = now() WHERE id = _id;
END;
$$;

-- >>> MIGRATION: 20260711170028_a06c2477-c93d-4fe4-b439-eb172e3e9326.sql
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS theme text NOT NULL DEFAULT 'indigo',
  ADD COLUMN IF NOT EXISTS color_mode text NOT NULL DEFAULT 'system',
  ADD COLUMN IF NOT EXISTS high_contrast boolean NOT NULL DEFAULT false;

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_theme_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_theme_check
  CHECK (theme IN ('indigo','emerald','crimson','slate'));

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_color_mode_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_color_mode_check
  CHECK (color_mode IN ('light','dark','system'));

-- >>> MIGRATION: 20260711171939_71026d97-2033-484d-90f7-81b9eed3fa6c.sql
ALTER TABLE public.workspaces
  ADD COLUMN IF NOT EXISTS theme text NOT NULL DEFAULT 'indigo',
  ADD COLUMN IF NOT EXISTS color_mode text NOT NULL DEFAULT 'system',
  ADD COLUMN IF NOT EXISTS high_contrast boolean NOT NULL DEFAULT false;

ALTER TABLE public.workspaces DROP CONSTRAINT IF EXISTS workspaces_theme_check;
ALTER TABLE public.workspaces ADD CONSTRAINT workspaces_theme_check
  CHECK (theme IN ('indigo','emerald','crimson','slate'));

ALTER TABLE public.workspaces DROP CONSTRAINT IF EXISTS workspaces_color_mode_check;
ALTER TABLE public.workspaces ADD CONSTRAINT workspaces_color_mode_check
  CHECK (color_mode IN ('light','dark','system'));

DROP FUNCTION IF EXISTS public.get_workspace_branding(text);
CREATE FUNCTION public.get_workspace_branding(_slug text)
RETURNS TABLE (
  id uuid, name text, slug text, logo_url text, date_format text, time_format text,
  theme text, color_mode text, high_contrast boolean
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT w.id, w.name, w.slug, w.logo_url, w.date_format, w.time_format,
         w.theme, w.color_mode, w.high_contrast
  FROM public.workspaces w
  WHERE lower(w.slug) = lower(_slug) AND w.is_active = true
  LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.get_workspace_branding(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_workspace_branding(text) TO anon, authenticated;

DROP FUNCTION IF EXISTS public.get_workspace_by_slug(text);
CREATE FUNCTION public.get_workspace_by_slug(_slug text)
RETURNS TABLE (
  id uuid, name text, slug text, is_active boolean, logo_url text, date_format text, time_format text,
  theme text, color_mode text, high_contrast boolean
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT w.id, w.name, w.slug, w.is_active, w.logo_url, w.date_format, w.time_format,
         w.theme, w.color_mode, w.high_contrast
  FROM public.workspaces w
  WHERE lower(w.slug) = lower(_slug)
  LIMIT 1;
$$;

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_theme_check;
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_color_mode_check;
ALTER TABLE public.profiles
  DROP COLUMN IF EXISTS theme,
  DROP COLUMN IF EXISTS color_mode,
  DROP COLUMN IF EXISTS high_contrast;

-- >>> MIGRATION: 20260711173618_7292cc09-ee55-4e83-bea2-7d3ec1a4049c.sql
-- Add color_system + rename existing theme values to premium set (wooden/slate/emerald/navy)
ALTER TABLE public.workspaces
  ADD COLUMN IF NOT EXISTS color_system text NOT NULL DEFAULT 'single';

ALTER TABLE public.workspaces DROP CONSTRAINT IF EXISTS workspaces_color_system_check;
ALTER TABLE public.workspaces ADD CONSTRAINT workspaces_color_system_check
  CHECK (color_system IN ('single','dual'));

-- Migrate legacy theme names before tightening the check constraint
ALTER TABLE public.workspaces DROP CONSTRAINT IF EXISTS workspaces_theme_check;
UPDATE public.workspaces SET theme = 'wooden' WHERE theme = 'indigo';
UPDATE public.workspaces SET theme = 'navy'   WHERE theme = 'crimson';
ALTER TABLE public.workspaces ALTER COLUMN theme SET DEFAULT 'wooden';
ALTER TABLE public.workspaces ADD CONSTRAINT workspaces_theme_check
  CHECK (theme IN ('wooden','slate','emerald','navy'));

-- Extend RPCs to expose color_system
DROP FUNCTION IF EXISTS public.get_workspace_branding(text);
CREATE FUNCTION public.get_workspace_branding(_slug text)
RETURNS TABLE (
  id uuid, name text, slug text, logo_url text, date_format text, time_format text,
  theme text, color_mode text, high_contrast boolean, color_system text
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT w.id, w.name, w.slug, w.logo_url, w.date_format, w.time_format,
         w.theme, w.color_mode, w.high_contrast, w.color_system
  FROM public.workspaces w
  WHERE lower(w.slug) = lower(_slug) AND w.is_active = true
  LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.get_workspace_branding(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_workspace_branding(text) TO anon, authenticated;

DROP FUNCTION IF EXISTS public.get_workspace_by_slug(text);
CREATE FUNCTION public.get_workspace_by_slug(_slug text)
RETURNS TABLE (
  id uuid, name text, slug text, is_active boolean, logo_url text, date_format text, time_format text,
  theme text, color_mode text, high_contrast boolean, color_system text
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT w.id, w.name, w.slug, w.is_active, w.logo_url, w.date_format, w.time_format,
         w.theme, w.color_mode, w.high_contrast, w.color_system
  FROM public.workspaces w
  WHERE lower(w.slug) = lower(_slug)
  LIMIT 1;
$$;

-- >>> MIGRATION: 20260711175803_10b0b1e4-3628-4d52-b6f9-baee56bbc287.sql
-- Revoke public/anon/authenticated EXECUTE on SECURITY DEFINER functions
-- that are not meant to be called as RPCs. Triggers still fire because they
-- execute as the table owner regardless of EXECUTE grants.

REVOKE EXECUTE ON FUNCTION public.grant_super_admin_on_confirm() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.trg_purchase_stock_posting() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.trg_purchase_delete_reverse() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.post_purchase_stock_delta(uuid, text, text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.enforce_unique_request_per_period() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.seed_role_permissions() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.get_workspace_branding(text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.get_workspace_by_slug(text) FROM PUBLIC, anon, authenticated;

-- >>> MIGRATION: 20260711181021_ba72863f-fa46-4cb8-b0b8-97f0c0b0ddc8.sql
-- Rename vehicle_types → categories, add code, rename FK columns
ALTER TABLE public.vehicle_types RENAME TO categories;
ALTER TABLE public.vehicle_models RENAME COLUMN vehicle_type_id TO category_id;
ALTER TABLE public.products RENAME COLUMN vehicle_type_id TO category_id;

ALTER TABLE public.categories ADD COLUMN code text;

-- Backfill code from uppercased slug of name, ensure uniqueness per workspace
WITH base AS (
  SELECT id, workspace_id,
    NULLIF(regexp_replace(upper(coalesce(name,'')), '[^A-Z0-9]+', '', 'g'), '') AS raw_code
  FROM public.categories
),
prepared AS (
  SELECT id, workspace_id,
    COALESCE(NULLIF(substring(raw_code from 1 for 8), ''), 'CAT') AS base_code
  FROM base
),
numbered AS (
  SELECT id, workspace_id, base_code,
    row_number() OVER (PARTITION BY workspace_id, base_code ORDER BY id) AS rn
  FROM prepared
)
UPDATE public.categories c
SET code = CASE WHEN n.rn = 1 THEN n.base_code ELSE n.base_code || n.rn::text END
FROM numbered n
WHERE c.id = n.id;

ALTER TABLE public.categories ALTER COLUMN code SET NOT NULL;
ALTER TABLE public.categories ADD CONSTRAINT categories_workspace_code_unique UNIQUE (workspace_id, code);

-- >>> MIGRATION: 20260712040420_a7442918-3b33-4607-a9be-3033f5cdb420.sql
CREATE TABLE public.vehicle_units (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  dealer_id uuid REFERENCES public.locations(id) ON DELETE SET NULL,
  location_id uuid REFERENCES public.locations(id) ON DELETE SET NULL,
  purchase_id uuid REFERENCES public.purchases(id) ON DELETE SET NULL,
  product_id uuid REFERENCES public.products(id) ON DELETE SET NULL,
  vehicle_model_id uuid REFERENCES public.vehicle_models(id) ON DELETE SET NULL,
  vehicle_variant_id uuid REFERENCES public.vehicle_variants(id) ON DELETE SET NULL,
  colour_id uuid REFERENCES public.colours(id) ON DELETE SET NULL,

  frame_number text NOT NULL,
  engine_number text,

  model_name text,
  model_category text,
  model_variant text,
  colour_name text,
  model_code text,
  type_code text,
  colour_code text,
  mtoc text,
  hsn_code text,
  key_no text,

  vehicle_status text,
  physical_status text,

  manufacturing_date date,
  mrn_date date,
  dispatch_date date,
  actual_delivery_date date,

  hmsi_load_ref text,
  hmsi_invoice_no text,
  hmsi_invoice_amount numeric(14,2),
  net_dealer_price numeric(14,2),
  dealer_billing_price numeric(14,2),
  ex_showroom_price numeric(14,2),
  cgst_amount numeric(14,2),
  sgst_amount numeric(14,2),
  igst_amount numeric(14,2),
  credit_of_gst numeric(14,2),

  truck_number text,
  transporter_code text,
  transporter_name text,
  plant_code text,

  selling_dealer_code text,
  selling_dealer_name text,
  inventory_location text,

  emission_norms text,
  reference_no text,
  purchase_order_no text,
  gr_no text,
  gr_date date,

  raw jsonb,

  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT vehicle_units_frame_unique UNIQUE (workspace_id, frame_number)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.vehicle_units TO authenticated;
GRANT ALL ON public.vehicle_units TO service_role;

ALTER TABLE public.vehicle_units ENABLE ROW LEVEL SECURITY;

CREATE POLICY "vehicle_units_all" ON public.vehicle_units
  FOR ALL TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id))
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));

CREATE INDEX vehicle_units_ws_idx ON public.vehicle_units (workspace_id);
CREATE INDEX vehicle_units_purchase_idx ON public.vehicle_units (purchase_id);
CREATE INDEX vehicle_units_product_idx ON public.vehicle_units (product_id);
CREATE INDEX vehicle_units_status_idx ON public.vehicle_units (workspace_id, vehicle_status);

CREATE TRIGGER trg_vehicle_units_updated_at
  BEFORE UPDATE ON public.vehicle_units
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- >>> MIGRATION: 20260712043454_e8e96041-b12f-4532-9190-26e990ec54df.sql
CREATE UNIQUE INDEX IF NOT EXISTS vehicle_units_engine_unique
  ON public.vehicle_units (workspace_id, lower(engine_number))
  WHERE engine_number IS NOT NULL AND engine_number <> '';

-- >>> MIGRATION: 20260712064442_d9511de8-a879-433d-a54b-d0ade064f461.sql
-- Bookings
CREATE TABLE public.sales_bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL,
  number text,
  booking_date date NOT NULL DEFAULT current_date,
  customer_name text NOT NULL,
  customer_phone text,
  customer_email text,
  dealer_id uuid,
  location_id uuid,
  vehicle_variant_id uuid,
  colour_id uuid,
  vehicle_unit_id uuid,
  price numeric NOT NULL DEFAULT 0,
  advance numeric NOT NULL DEFAULT 0,
  balance numeric NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'draft',
  notes text,
  booked_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sales_bookings TO authenticated;
GRANT ALL ON public.sales_bookings TO service_role;
ALTER TABLE public.sales_bookings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "ws members select bookings" ON public.sales_bookings FOR SELECT TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "ws members insert bookings" ON public.sales_bookings FOR INSERT TO authenticated WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "ws members update bookings" ON public.sales_bookings FOR UPDATE TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id)) WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "ws members delete bookings" ON public.sales_bookings FOR DELETE TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE TRIGGER update_sales_bookings_updated_at BEFORE UPDATE ON public.sales_bookings FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE INDEX sales_bookings_ws_idx ON public.sales_bookings(workspace_id);

-- Invoices
CREATE TABLE public.sales_invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL,
  number text,
  invoice_date date NOT NULL DEFAULT current_date,
  booking_id uuid REFERENCES public.sales_bookings(id) ON DELETE SET NULL,
  customer_name text NOT NULL,
  customer_phone text,
  customer_email text,
  dealer_id uuid,
  location_id uuid,
  vehicle_unit_id uuid,
  ex_showroom numeric NOT NULL DEFAULT 0,
  discount numeric NOT NULL DEFAULT 0,
  insurance numeric NOT NULL DEFAULT 0,
  accessories numeric NOT NULL DEFAULT 0,
  other_charges numeric NOT NULL DEFAULT 0,
  total numeric NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'draft',
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sales_invoices TO authenticated;
GRANT ALL ON public.sales_invoices TO service_role;
ALTER TABLE public.sales_invoices ENABLE ROW LEVEL SECURITY;
CREATE POLICY "ws members select invoices" ON public.sales_invoices FOR SELECT TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "ws members insert invoices" ON public.sales_invoices FOR INSERT TO authenticated WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "ws members update invoices" ON public.sales_invoices FOR UPDATE TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id)) WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "ws members delete invoices" ON public.sales_invoices FOR DELETE TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE TRIGGER update_sales_invoices_updated_at BEFORE UPDATE ON public.sales_invoices FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE INDEX sales_invoices_ws_idx ON public.sales_invoices(workspace_id);

-- Registrations
CREATE TABLE public.sales_registrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL,
  number text,
  registration_date date NOT NULL DEFAULT current_date,
  invoice_id uuid REFERENCES public.sales_invoices(id) ON DELETE SET NULL,
  customer_name text NOT NULL,
  dealer_id uuid,
  location_id uuid,
  vehicle_unit_id uuid,
  chassis_no text,
  engine_no text,
  temp_reg_no text,
  permanent_reg_no text,
  rto_office text,
  status text NOT NULL DEFAULT 'pending',
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sales_registrations TO authenticated;
GRANT ALL ON public.sales_registrations TO service_role;
ALTER TABLE public.sales_registrations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "ws members select regs" ON public.sales_registrations FOR SELECT TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "ws members insert regs" ON public.sales_registrations FOR INSERT TO authenticated WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "ws members update regs" ON public.sales_registrations FOR UPDATE TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id)) WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "ws members delete regs" ON public.sales_registrations FOR DELETE TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE TRIGGER update_sales_registrations_updated_at BEFORE UPDATE ON public.sales_registrations FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE INDEX sales_registrations_ws_idx ON public.sales_registrations(workspace_id);

-- Backfill new permission defaults for existing workspaces
DO $$
DECLARE
  ws record;
  new_perms text[] := ARRAY[
    'sales.search.view',
    'sales.bookings.view','sales.bookings.manage','sales.bookings.delete',
    'sales.invoices.view','sales.invoices.manage','sales.invoices.delete',
    'sales.registrations.view','sales.registrations.manage','sales.registrations.delete'
  ];
  view_perms text[] := ARRAY[
    'sales.search.view','sales.bookings.view','sales.invoices.view','sales.registrations.view'
  ];
  manage_perms text[] := ARRAY[
    'sales.bookings.manage','sales.invoices.manage','sales.registrations.manage'
  ];
  delete_perms text[] := ARRAY[
    'sales.bookings.delete','sales.invoices.delete','sales.registrations.delete'
  ];
  p text;
  r app_role;
  allow boolean;
BEGIN
  FOR ws IN SELECT id FROM public.workspaces LOOP
    FOREACH p IN ARRAY new_perms LOOP
      FOR r IN SELECT unnest(ARRAY['admin','senior_manager','general_manager','manager','executive','officer','staff']::app_role[]) LOOP
        allow := CASE
          WHEN r IN ('admin','senior_manager') THEN true
          WHEN r = 'general_manager' THEN (p = ANY(view_perms) OR p = ANY(manage_perms))
          WHEN r = 'manager' THEN (p = ANY(view_perms) OR p = ANY(manage_perms))
          WHEN r = 'executive' THEN (p = ANY(view_perms) OR p = ANY(manage_perms))
          WHEN r = 'officer' THEN (p = ANY(view_perms) OR p = ANY(manage_perms))
          WHEN r = 'staff' THEN (p = ANY(view_perms))
          ELSE false
        END;
        INSERT INTO public.role_permissions (workspace_id, role, permission_key, allowed)
        VALUES (ws.id, r, p, allow)
        ON CONFLICT DO NOTHING;
      END LOOP;
    END LOOP;
  END LOOP;
END $$;

-- Update seed function so future workspaces get the new permissions
CREATE OR REPLACE FUNCTION public.seed_role_permissions()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  defaults JSONB := '{
    "senior_manager": ["locations.view","locations.manage","departments.view","departments.manage","employees.view","employees.manage","products.view","products.manage","stocks.view","stocks.adjust","purchases.view","purchases.manage","purchases.delete","purchases.request.view","purchases.request.manage","purchases.request.approve","purchases.order.view","purchases.order.manage","purchases.order.approve","purchases.loadplan.view","purchases.loadplan.manage","purchases.loadplan.approve","purchases.data.view","purchases.data.manage","sales.view","sales.manage","sales.delete","sales.search.view","sales.bookings.view","sales.bookings.manage","sales.bookings.delete","sales.invoices.view","sales.invoices.manage","sales.invoices.delete","sales.registrations.view","sales.registrations.manage","sales.registrations.delete","leads.view","leads.manage","leads.delete","leads.report","settings.company","settings.users","audit.view"],
    "general_manager": ["locations.view","locations.manage","departments.view","departments.manage","employees.view","employees.manage","products.view","products.manage","stocks.view","stocks.adjust","purchases.view","purchases.manage","purchases.request.view","purchases.request.manage","purchases.order.view","purchases.order.manage","purchases.order.approve","purchases.loadplan.view","purchases.loadplan.manage","purchases.loadplan.approve","purchases.data.view","purchases.data.manage","sales.view","sales.manage","sales.search.view","sales.bookings.view","sales.bookings.manage","sales.invoices.view","sales.invoices.manage","sales.registrations.view","sales.registrations.manage","leads.view","leads.manage","leads.report","settings.users"],
    "manager": ["locations.view","departments.view","employees.view","products.view","products.manage","stocks.view","stocks.adjust","purchases.view","purchases.manage","purchases.request.view","purchases.request.manage","purchases.order.view","purchases.order.manage","purchases.loadplan.view","purchases.data.view","sales.view","sales.manage","sales.search.view","sales.bookings.view","sales.bookings.manage","sales.invoices.view","sales.invoices.manage","sales.registrations.view","sales.registrations.manage","leads.view","leads.manage","leads.report"],
    "executive": ["products.view","products.manage","stocks.view","purchases.view","purchases.manage","purchases.request.view","purchases.request.manage","purchases.order.view","purchases.data.view","sales.view","sales.manage","sales.search.view","sales.bookings.view","sales.bookings.manage","sales.invoices.view","sales.invoices.manage","leads.view","leads.manage"],
    "officer": ["products.view","stocks.view","purchases.request.view","purchases.request.manage","sales.view","sales.manage","sales.search.view","sales.bookings.view","sales.bookings.manage","leads.view","leads.manage"],
    "staff": ["products.view","stocks.view","purchases.request.view","sales.view","sales.search.view","sales.bookings.view","sales.invoices.view","sales.registrations.view","leads.view"]
  }'::jsonb;
  r TEXT;
  p TEXT;
  all_perms TEXT[] := ARRAY[
    'locations.view','locations.manage','departments.view','departments.manage',
    'employees.view','employees.manage','products.view','products.manage',
    'stocks.view','stocks.adjust','purchases.view','purchases.manage','purchases.delete',
    'purchases.request.view','purchases.request.manage','purchases.request.approve',
    'purchases.order.view','purchases.order.manage','purchases.order.approve',
    'purchases.loadplan.view','purchases.loadplan.manage','purchases.loadplan.approve',
    'purchases.data.view','purchases.data.manage',
    'sales.view','sales.manage','sales.delete',
    'sales.search.view',
    'sales.bookings.view','sales.bookings.manage','sales.bookings.delete',
    'sales.invoices.view','sales.invoices.manage','sales.invoices.delete',
    'sales.registrations.view','sales.registrations.manage','sales.registrations.delete',
    'leads.view','leads.manage','leads.delete','leads.report',
    'settings.company','settings.roles','settings.users','audit.view'
  ];
BEGIN
  FOR r IN SELECT jsonb_object_keys(defaults) LOOP
    FOREACH p IN ARRAY all_perms LOOP
      INSERT INTO public.role_permissions (workspace_id, role, permission_key, allowed)
      VALUES (NEW.id, r::app_role, p, (defaults -> r) ? p)
      ON CONFLICT DO NOTHING;
    END LOOP;
  END LOOP;

  INSERT INTO public.workspace_modules (workspace_id, module_key, enabled)
  SELECT NEW.id, m, true FROM unnest(ARRAY['locations','departments','employees','products','stocks','purchases','sales','leads']) m
  ON CONFLICT DO NOTHING;

  INSERT INTO public.purchase_number_config (workspace_id, dealer_id, doc_type, prefix, next_seq)
  VALUES
    (NEW.id, NULL, 'request', 'PR-', 1),
    (NEW.id, NULL, 'order', 'PO-', 1),
    (NEW.id, NULL, 'load_plan', 'LP-', 1),
    (NEW.id, NULL, 'purchase', 'PUR-', 1)
  ON CONFLICT DO NOTHING;

  INSERT INTO public.purchase_approval_config (workspace_id, dealer_id, doc_type, approver_roles)
  VALUES
    (NEW.id, NULL, 'request', ARRAY['senior_manager','general_manager','admin']::app_role[]),
    (NEW.id, NULL, 'order', ARRAY['general_manager','admin']::app_role[]),
    (NEW.id, NULL, 'load_plan', ARRAY['general_manager','admin']::app_role[]),
    (NEW.id, NULL, 'purchase', ARRAY['general_manager','admin']::app_role[])
  ON CONFLICT DO NOTHING;

  RETURN NEW;
END;
$function$;

-- >>> MIGRATION: 20260713041622_5d065f07-ba91-48ce-bb9f-6ba345a8200a.sql
ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS vehicle_model_id uuid REFERENCES public.vehicle_models(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS vehicle_variant_id uuid REFERENCES public.vehicle_variants(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS colour_id uuid REFERENCES public.colours(id) ON DELETE SET NULL;

-- >>> MIGRATION: 20260713081734_68e47323-2079-4a93-a302-d07b06f3d6ab.sql
ALTER TABLE public.workspaces DROP CONSTRAINT IF EXISTS workspaces_theme_check;
ALTER TABLE public.workspaces ADD CONSTRAINT workspaces_theme_check
  CHECK (theme = ANY (ARRAY['wooden'::text,'slate'::text,'emerald'::text,'navy'::text,'red'::text]));
UPDATE public.workspaces SET theme = 'red' WHERE theme IS NULL OR theme = 'wooden';
ALTER TABLE public.workspaces ALTER COLUMN theme SET DEFAULT 'red';

-- >>> MIGRATION: 20260717154624_e4ec2ccd-d3a0-40d2-ae11-7a55d1bcad3f.sql
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS follow_up_date DATE;

-- >>> MIGRATION: 20260801160030_5132ba54-ed58-448e-b672-f2d76ffe6b7d.sql
CREATE TABLE public.sales_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  number text,
  allocation_date date NOT NULL DEFAULT current_date,
  booking_id uuid REFERENCES public.sales_bookings(id) ON DELETE SET NULL,
  vehicle_unit_id uuid REFERENCES public.vehicle_units(id) ON DELETE SET NULL,
  customer_name text NOT NULL,
  customer_phone text,
  dealer_id uuid REFERENCES public.locations(id),
  location_id uuid REFERENCES public.locations(id),
  vehicle_model_id uuid REFERENCES public.vehicle_models(id),
  vehicle_variant_id uuid REFERENCES public.vehicle_variants(id),
  colour_id uuid REFERENCES public.colours(id),
  frame_number text,
  engine_number text,
  status text NOT NULL DEFAULT 'allocated',
  notes text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.sales_allocations TO authenticated;
GRANT ALL ON public.sales_allocations TO service_role;

ALTER TABLE public.sales_allocations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "ws members select allocations" ON public.sales_allocations
  FOR SELECT TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "ws members insert allocations" ON public.sales_allocations
  FOR INSERT TO authenticated WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "ws members update allocations" ON public.sales_allocations
  FOR UPDATE TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id))
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "ws members delete allocations" ON public.sales_allocations
  FOR DELETE TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id));

CREATE UNIQUE INDEX sales_allocations_unit_active_uidx
  ON public.sales_allocations (vehicle_unit_id)
  WHERE status <> 'cancelled' AND vehicle_unit_id IS NOT NULL;

CREATE INDEX sales_allocations_ws_idx ON public.sales_allocations (workspace_id, allocation_date DESC);
CREATE INDEX sales_allocations_booking_idx ON public.sales_allocations (booking_id);

CREATE TRIGGER update_sales_allocations_updated_at
  BEFORE UPDATE ON public.sales_allocations
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

ALTER TABLE public.sales_invoices
  ADD COLUMN allocation_id uuid REFERENCES public.sales_allocations(id) ON DELETE SET NULL;

-- >>> MIGRATION: 20260802162411_1bca3cd2-eefc-4d98-be64-d1a0f997f694.sql
CREATE UNIQUE INDEX IF NOT EXISTS employees_workspace_email_unique
  ON public.employees (workspace_id, lower(email))
  WHERE email IS NOT NULL AND btrim(email) <> '';

-- >>> MIGRATION: 20260806064908_f9f45ad1-9958-4910-863f-8135c142861c.sql
CREATE OR REPLACE FUNCTION public.seed_role_permissions()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  defaults JSONB := '{
    "senior_manager": ["dashboard.view","assistant.use","locations.view","locations.manage","departments.view","departments.manage","employees.view","employees.manage","products.view","products.manage","stocks.view","stocks.adjust","stocks.search.view","stocks.transfers.view","stocks.transfers.manage","stocks.ledger.view","stocks.units.manage","purchases.view","purchases.manage","purchases.delete","purchases.request.view","purchases.request.manage","purchases.request.approve","purchases.order.view","purchases.order.manage","purchases.order.approve","purchases.loadplan.view","purchases.loadplan.manage","purchases.loadplan.approve","purchases.data.view","purchases.data.manage","service.view","service.manage","marketing.view","marketing.manage","sales.view","sales.manage","sales.delete","sales.search.view","sales.bookings.view","sales.bookings.manage","sales.bookings.delete","sales.allocations.view","sales.allocations.manage","sales.allocations.delete","sales.invoices.view","sales.invoices.manage","sales.invoices.delete","sales.registrations.view","sales.registrations.manage","sales.registrations.delete","leads.view","leads.manage","leads.delete","leads.report","leads.convert","settings.company","settings.users","settings.modules","audit.view"],
    "general_manager": ["dashboard.view","assistant.use","locations.view","locations.manage","departments.view","departments.manage","employees.view","employees.manage","products.view","products.manage","stocks.view","stocks.adjust","stocks.search.view","stocks.transfers.view","stocks.transfers.manage","stocks.ledger.view","stocks.units.manage","purchases.view","purchases.manage","purchases.request.view","purchases.request.manage","purchases.order.view","purchases.order.manage","purchases.order.approve","purchases.loadplan.view","purchases.loadplan.manage","purchases.loadplan.approve","purchases.data.view","purchases.data.manage","service.view","marketing.view","sales.view","sales.manage","sales.search.view","sales.bookings.view","sales.bookings.manage","sales.allocations.view","sales.allocations.manage","sales.invoices.view","sales.invoices.manage","sales.registrations.view","sales.registrations.manage","leads.view","leads.manage","leads.report","leads.convert","settings.users"],
    "manager": ["dashboard.view","assistant.use","locations.view","departments.view","employees.view","products.view","products.manage","stocks.view","stocks.adjust","stocks.search.view","stocks.transfers.view","stocks.transfers.manage","stocks.ledger.view","stocks.units.manage","purchases.view","purchases.manage","purchases.request.view","purchases.request.manage","purchases.order.view","purchases.order.manage","purchases.loadplan.view","purchases.data.view","service.view","marketing.view","sales.view","sales.manage","sales.search.view","sales.bookings.view","sales.bookings.manage","sales.allocations.view","sales.allocations.manage","sales.invoices.view","sales.invoices.manage","sales.registrations.view","sales.registrations.manage","leads.view","leads.manage","leads.report","leads.convert"],
    "executive": ["sales.view","sales.manage","sales.search.view","sales.bookings.view","sales.bookings.manage","sales.allocations.view","sales.allocations.manage","sales.invoices.view","sales.invoices.manage","sales.registrations.view","sales.registrations.manage","leads.view","leads.manage","leads.report","leads.convert"],
    "officer": ["products.view","stocks.view","stocks.search.view","purchases.request.view","purchases.request.manage","sales.view","sales.manage","sales.search.view","sales.bookings.view","sales.bookings.manage","leads.view","leads.manage"],
    "staff": ["products.view","stocks.view","purchases.request.view","sales.view","sales.search.view","sales.bookings.view","sales.invoices.view","sales.registrations.view","leads.view"]
  }'::jsonb;
  r TEXT;
  p TEXT;
  all_perms TEXT[] := ARRAY[
    'dashboard.view','assistant.use',
    'locations.view','locations.manage','departments.view','departments.manage',
    'employees.view','employees.manage','products.view','products.manage',
    'stocks.view','stocks.adjust','stocks.search.view','stocks.transfers.view','stocks.transfers.manage','stocks.ledger.view','stocks.units.manage',
    'purchases.view','purchases.manage','purchases.delete',
    'purchases.request.view','purchases.request.manage','purchases.request.approve',
    'purchases.order.view','purchases.order.manage','purchases.order.approve',
    'purchases.loadplan.view','purchases.loadplan.manage','purchases.loadplan.approve',
    'purchases.data.view','purchases.data.manage',
    'service.view','service.manage','marketing.view','marketing.manage',
    'sales.view','sales.manage','sales.delete',
    'sales.search.view',
    'sales.bookings.view','sales.bookings.manage','sales.bookings.delete',
    'sales.allocations.view','sales.allocations.manage','sales.allocations.delete',
    'sales.invoices.view','sales.invoices.manage','sales.invoices.delete',
    'sales.registrations.view','sales.registrations.manage','sales.registrations.delete',
    'leads.view','leads.manage','leads.delete','leads.report','leads.convert',
    'settings.company','settings.roles','settings.users','settings.modules','audit.view'
  ];
BEGIN
  FOR r IN SELECT jsonb_object_keys(defaults) LOOP
    FOREACH p IN ARRAY all_perms LOOP
      INSERT INTO public.role_permissions (workspace_id, role, permission_key, allowed)
      VALUES (NEW.id, r::app_role, p, (defaults -> r) ? p)
      ON CONFLICT DO NOTHING;
    END LOOP;
  END LOOP;

  FOREACH p IN ARRAY all_perms LOOP
    INSERT INTO public.role_permissions (workspace_id, role, permission_key, allowed)
    VALUES (NEW.id, 'admin'::app_role, p, true)
    ON CONFLICT DO NOTHING;
  END LOOP;

  INSERT INTO public.workspace_modules (workspace_id, module_key, enabled)
  SELECT NEW.id, m, true FROM unnest(ARRAY['locations','departments','employees','products','stocks','purchases','sales','leads']) m
  ON CONFLICT DO NOTHING;

  INSERT INTO public.purchase_number_config (workspace_id, dealer_id, doc_type, prefix, next_seq)
  VALUES
    (NEW.id, NULL, 'request', 'PR-', 1),
    (NEW.id, NULL, 'order', 'PO-', 1),
    (NEW.id, NULL, 'load_plan', 'LP-', 1),
    (NEW.id, NULL, 'purchase', 'PUR-', 1)
  ON CONFLICT DO NOTHING;

  INSERT INTO public.purchase_approval_config (workspace_id, dealer_id, doc_type, approver_roles)
  VALUES
    (NEW.id, NULL, 'request', ARRAY['senior_manager','general_manager','admin']::app_role[]),
    (NEW.id, NULL, 'order', ARRAY['general_manager','admin']::app_role[]),
    (NEW.id, NULL, 'load_plan', ARRAY['general_manager','admin']::app_role[]),
    (NEW.id, NULL, 'purchase', ARRAY['general_manager','admin']::app_role[])
  ON CONFLICT DO NOTHING;

  RETURN NEW;
END;
$function$;

-- >>> MIGRATION: 20260806070057_576b5d9c-0fcf-487f-8891-6b701baccad9.sql
ALTER TABLE public.locations ADD COLUMN IF NOT EXISTS code text;

WITH base AS (
  SELECT id, workspace_id,
         UPPER(REGEXP_REPLACE(
           CASE WHEN array_length(regexp_split_to_array(trim(name), '\s+'), 1) > 1
                THEN array_to_string(ARRAY(SELECT left(w,1) FROM unnest(regexp_split_to_array(trim(name), '\s+')) w WHERE w <> ''), '')
                ELSE left(trim(name), 3)
           END, '[^A-Za-z0-9]', '', 'g')) AS raw
  FROM public.locations
  WHERE code IS NULL
), fixed AS (
  SELECT id, workspace_id, CASE WHEN raw = '' THEN 'LOC' ELSE raw END AS c FROM base
), numbered AS (
  SELECT id, c, ROW_NUMBER() OVER (PARTITION BY workspace_id, c ORDER BY id) AS rn FROM fixed
)
UPDATE public.locations l
SET code = CASE WHEN n.rn = 1 THEN n.c ELSE n.c || n.rn::text END
FROM numbered n
WHERE l.id = n.id;

ALTER TABLE public.locations ALTER COLUMN code SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS locations_workspace_code_unique
  ON public.locations (workspace_id, upper(code));

-- >>> MIGRATION: 20260806073713_17aeddc0-79e2-4e81-9cbd-57262a4507df.sql
ALTER TABLE public.vehicle_units
  ADD COLUMN IF NOT EXISTS booking_date date,
  ADD COLUMN IF NOT EXISTS booking_status text,
  ADD COLUMN IF NOT EXISTS exe_employee_id uuid REFERENCES public.employees(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS exe_name text,
  ADD COLUMN IF NOT EXISTS customer_name text,
  ADD COLUMN IF NOT EXISTS sub_status text,
  ADD COLUMN IF NOT EXISTS sold_date date,
  ADD COLUMN IF NOT EXISTS received_date date;

CREATE INDEX IF NOT EXISTS vehicle_units_exe_idx ON public.vehicle_units(workspace_id, exe_employee_id);
CREATE INDEX IF NOT EXISTS vehicle_units_load_idx ON public.vehicle_units(workspace_id, hmsi_load_ref);

ALTER TABLE public.sales_bookings ADD COLUMN IF NOT EXISTS booked_by_employee_id uuid REFERENCES public.employees(id) ON DELETE SET NULL;
ALTER TABLE public.sales_allocations ADD COLUMN IF NOT EXISTS booked_by_employee_id uuid REFERENCES public.employees(id) ON DELETE SET NULL;
ALTER TABLE public.sales_invoices ADD COLUMN IF NOT EXISTS booked_by_employee_id uuid REFERENCES public.employees(id) ON DELETE SET NULL;
ALTER TABLE public.sales_registrations ADD COLUMN IF NOT EXISTS booked_by_employee_id uuid REFERENCES public.employees(id) ON DELETE SET NULL;

-- >>> MIGRATION: 20260806152847_b057d494-9965-4d8e-b7f2-b11e59528d84.sql
ALTER TABLE public.products DROP COLUMN IF EXISTS sale_price, DROP COLUMN IF EXISTS cost_price;

ALTER TABLE public.purchase_items DROP COLUMN IF EXISTS unit_price, DROP COLUMN IF EXISTS total;
ALTER TABLE public.purchase_order_items DROP COLUMN IF EXISTS unit_price, DROP COLUMN IF EXISTS total;

ALTER TABLE public.purchases DROP COLUMN IF EXISTS total, DROP COLUMN IF EXISTS paid_by, DROP COLUMN IF EXISTS payment_ref;
ALTER TABLE public.purchase_orders DROP COLUMN IF EXISTS total;

ALTER TABLE public.sales DROP COLUMN IF EXISTS total;

ALTER TABLE public.sales_bookings DROP COLUMN IF EXISTS price, DROP COLUMN IF EXISTS advance, DROP COLUMN IF EXISTS balance;

ALTER TABLE public.sales_invoices
  DROP COLUMN IF EXISTS ex_showroom,
  DROP COLUMN IF EXISTS discount,
  DROP COLUMN IF EXISTS insurance,
  DROP COLUMN IF EXISTS accessories,
  DROP COLUMN IF EXISTS other_charges,
  DROP COLUMN IF EXISTS total;

ALTER TABLE public.leads DROP COLUMN IF EXISTS value;

ALTER TABLE public.vehicle_units
  DROP COLUMN IF EXISTS hmsi_invoice_amount,
  DROP COLUMN IF EXISTS net_dealer_price,
  DROP COLUMN IF EXISTS dealer_billing_price,
  DROP COLUMN IF EXISTS ex_showroom_price,
  DROP COLUMN IF EXISTS cgst_amount,
  DROP COLUMN IF EXISTS sgst_amount,
  DROP COLUMN IF EXISTS igst_amount,
  DROP COLUMN IF EXISTS credit_of_gst;

-- >>> MIGRATION: 20260810084421_95445743-f7f8-4e93-957f-627f6bd2b9ec.sql
CREATE TABLE public.customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  dealer_id uuid REFERENCES public.locations(id),
  name text NOT NULL,
  mobile text,
  alt_mobile text,
  email text,
  gender text,
  date_of_birth date,
  marriage_date date,
  relative_name text,
  relation text,
  customer_category text,
  address_line1 text,
  address_line2 text,
  city text,
  state text,
  zip text,
  country text,
  temp_address_line1 text,
  temp_address_line2 text,
  temp_city text,
  temp_state text,
  temp_zip text,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.customers TO authenticated;
GRANT ALL ON public.customers TO service_role;

ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;

CREATE POLICY "ws members select customers" ON public.customers FOR SELECT TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "ws members insert customers" ON public.customers FOR INSERT TO authenticated
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "ws members update customers" ON public.customers FOR UPDATE TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id))
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "ws members delete customers" ON public.customers FOR DELETE TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id));

CREATE UNIQUE INDEX customers_workspace_mobile_unique
  ON public.customers (workspace_id, mobile) WHERE mobile IS NOT NULL AND mobile <> '';
CREATE INDEX customers_workspace_name_idx ON public.customers (workspace_id, name);

CREATE TRIGGER customers_updated_at BEFORE UPDATE ON public.customers
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

ALTER TABLE public.sales_bookings ADD COLUMN customer_id uuid REFERENCES public.customers(id) ON DELETE SET NULL;
ALTER TABLE public.sales_allocations ADD COLUMN customer_id uuid REFERENCES public.customers(id) ON DELETE SET NULL;
ALTER TABLE public.sales_invoices ADD COLUMN customer_id uuid REFERENCES public.customers(id) ON DELETE SET NULL;
ALTER TABLE public.sales_registrations ADD COLUMN customer_id uuid REFERENCES public.customers(id) ON DELETE SET NULL;

ALTER TABLE public.sales_invoices
  ADD COLUMN purchase_type text,
  ADD COLUMN financier text,
  ADD COLUMN hypothecation text,
  ADD COLUMN reference_no text,
  ADD COLUMN booklet_number text,
  ADD COLUMN pdsa_given boolean,
  ADD COLUMN riding_trainer_experienced boolean,
  ADD COLUMN area_incharge text,
  ADD COLUMN division_area text,
  ADD COLUMN network_name text,
  ADD COLUMN insurance_name text,
  ADD COLUMN insurance_start_date date,
  ADD COLUMN insurance_end_date date,
  ADD COLUMN exe_name text;

ALTER TABLE public.vehicle_units ADD COLUMN battery_number text;

-- >>> MIGRATION: 20260810084642_dd8c912f-de06-4b09-85d0-8009c4dd3dc9.sql
CREATE OR REPLACE FUNCTION public.seed_role_permissions()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  defaults JSONB := '{
    "senior_manager": ["dashboard.view","assistant.use","locations.view","locations.manage","departments.view","departments.manage","employees.view","employees.manage","products.view","products.manage","stocks.view","stocks.adjust","stocks.search.view","stocks.transfers.view","stocks.transfers.manage","stocks.ledger.view","stocks.units.manage","purchases.view","purchases.manage","purchases.delete","purchases.request.view","purchases.request.manage","purchases.request.approve","purchases.order.view","purchases.order.manage","purchases.order.approve","purchases.loadplan.view","purchases.loadplan.manage","purchases.loadplan.approve","purchases.data.view","purchases.data.manage","service.view","service.manage","marketing.view","marketing.manage","sales.view","sales.manage","sales.delete","sales.search.view","sales.bookings.view","sales.bookings.manage","sales.bookings.delete","sales.allocations.view","sales.allocations.manage","sales.allocations.delete","sales.invoices.view","sales.invoices.manage","sales.invoices.delete","sales.registrations.view","sales.registrations.manage","sales.registrations.delete","sales.customers.view","sales.customers.manage","sales.customers.delete","leads.view","leads.manage","leads.delete","leads.report","leads.convert","settings.company","settings.users","settings.modules","audit.view"],
    "general_manager": ["dashboard.view","assistant.use","locations.view","locations.manage","departments.view","departments.manage","employees.view","employees.manage","products.view","products.manage","stocks.view","stocks.adjust","stocks.search.view","stocks.transfers.view","stocks.transfers.manage","stocks.ledger.view","stocks.units.manage","purchases.view","purchases.manage","purchases.request.view","purchases.request.manage","purchases.order.view","purchases.order.manage","purchases.order.approve","purchases.loadplan.view","purchases.loadplan.manage","purchases.loadplan.approve","purchases.data.view","purchases.data.manage","service.view","marketing.view","sales.view","sales.manage","sales.search.view","sales.bookings.view","sales.bookings.manage","sales.allocations.view","sales.allocations.manage","sales.invoices.view","sales.invoices.manage","sales.registrations.view","sales.registrations.manage","sales.customers.view","sales.customers.manage","leads.view","leads.manage","leads.report","leads.convert","settings.users"],
    "manager": ["dashboard.view","assistant.use","locations.view","departments.view","employees.view","products.view","products.manage","stocks.view","stocks.adjust","stocks.search.view","stocks.transfers.view","stocks.transfers.manage","stocks.ledger.view","stocks.units.manage","purchases.view","purchases.manage","purchases.request.view","purchases.request.manage","purchases.order.view","purchases.order.manage","purchases.loadplan.view","purchases.data.view","service.view","marketing.view","sales.view","sales.manage","sales.search.view","sales.bookings.view","sales.bookings.manage","sales.allocations.view","sales.allocations.manage","sales.invoices.view","sales.invoices.manage","sales.registrations.view","sales.registrations.manage","sales.customers.view","sales.customers.manage","leads.view","leads.manage","leads.report","leads.convert"],
    "executive": ["sales.view","sales.manage","sales.search.view","sales.bookings.view","sales.bookings.manage","sales.allocations.view","sales.allocations.manage","sales.invoices.view","sales.invoices.manage","sales.registrations.view","sales.registrations.manage","sales.customers.view","sales.customers.manage","leads.view","leads.manage","leads.report","leads.convert"],
    "officer": ["products.view","stocks.view","stocks.search.view","purchases.request.view","purchases.request.manage","sales.view","sales.manage","sales.search.view","sales.bookings.view","sales.bookings.manage","sales.customers.view","sales.customers.manage","leads.view","leads.manage"],
    "staff": ["products.view","stocks.view","purchases.request.view","sales.view","sales.search.view","sales.bookings.view","sales.invoices.view","sales.registrations.view","sales.customers.view","leads.view"]
  }'::jsonb;
  r TEXT;
  p TEXT;
  all_perms TEXT[] := ARRAY[
    'dashboard.view','assistant.use',
    'locations.view','locations.manage','departments.view','departments.manage',
    'employees.view','employees.manage','products.view','products.manage',
    'stocks.view','stocks.adjust','stocks.search.view','stocks.transfers.view','stocks.transfers.manage','stocks.ledger.view','stocks.units.manage',
    'purchases.view','purchases.manage','purchases.delete',
    'purchases.request.view','purchases.request.manage','purchases.request.approve',
    'purchases.order.view','purchases.order.manage','purchases.order.approve',
    'purchases.loadplan.view','purchases.loadplan.manage','purchases.loadplan.approve',
    'purchases.data.view','purchases.data.manage',
    'service.view','service.manage','marketing.view','marketing.manage',
    'sales.view','sales.manage','sales.delete',
    'sales.search.view',
    'sales.bookings.view','sales.bookings.manage','sales.bookings.delete',
    'sales.allocations.view','sales.allocations.manage','sales.allocations.delete',
    'sales.invoices.view','sales.invoices.manage','sales.invoices.delete',
    'sales.registrations.view','sales.registrations.manage','sales.registrations.delete',
    'sales.customers.view','sales.customers.manage','sales.customers.delete',
    'leads.view','leads.manage','leads.delete','leads.report','leads.convert',
    'settings.company','settings.roles','settings.users','settings.modules','audit.view'
  ];
BEGIN
  FOR r IN SELECT jsonb_object_keys(defaults) LOOP
    FOREACH p IN ARRAY all_perms LOOP
      INSERT INTO public.role_permissions (workspace_id, role, permission_key, allowed)
      VALUES (NEW.id, r::app_role, p, (defaults -> r) ? p)
      ON CONFLICT DO NOTHING;
    END LOOP;
  END LOOP;

  FOREACH p IN ARRAY all_perms LOOP
    INSERT INTO public.role_permissions (workspace_id, role, permission_key, allowed)
    VALUES (NEW.id, 'admin'::app_role, p, true)
    ON CONFLICT DO NOTHING;
  END LOOP;

  INSERT INTO public.workspace_modules (workspace_id, module_key, enabled)
  SELECT NEW.id, m, true FROM unnest(ARRAY['locations','departments','employees','products','stocks','purchases','sales','leads']) m
  ON CONFLICT DO NOTHING;

  INSERT INTO public.purchase_number_config (workspace_id, dealer_id, doc_type, prefix, next_seq)
  VALUES
    (NEW.id, NULL, 'request', 'PR-', 1),
    (NEW.id, NULL, 'order', 'PO-', 1),
    (NEW.id, NULL, 'load_plan', 'LP-', 1),
    (NEW.id, NULL, 'purchase', 'PUR-', 1)
  ON CONFLICT DO NOTHING;

  INSERT INTO public.purchase_approval_config (workspace_id, dealer_id, doc_type, approver_roles)
  VALUES
    (NEW.id, NULL, 'request', ARRAY['senior_manager','general_manager','admin']::app_role[]),
    (NEW.id, NULL, 'order', ARRAY['general_manager','admin']::app_role[]),
    (NEW.id, NULL, 'load_plan', ARRAY['general_manager','admin']::app_role[]),
    (NEW.id, NULL, 'purchase', ARRAY['general_manager','admin']::app_role[])
  ON CONFLICT DO NOTHING;

  RETURN NEW;
END;
$function$;

-- >>> MIGRATION: 20260810161030_ec5a8dab-1835-4730-a182-6ed08307496f.sql
-- 1) Clean up retired permission keys
DELETE FROM public.role_permissions
WHERE permission_key IN ('sales.manage','sales.delete','stocks.adjust','stocks.search.view','stocks.ledger.view','audit.view');

-- 2) Backfill new/missing keys for every workspace & role using defaults
WITH defaults(role, perms) AS (
  VALUES
    ('senior_manager'::app_role, ARRAY['dashboard.view','assistant.use','sales.view','sales.dashboard.view','sales.search.view','sales.bookings.view','sales.bookings.manage','sales.bookings.delete','sales.allocations.view','sales.allocations.manage','sales.allocations.delete','sales.invoices.view','sales.invoices.manage','sales.invoices.delete','sales.registrations.view','sales.registrations.manage','sales.registrations.delete','sales.customers.view','sales.customers.manage','sales.customers.delete','leads.view','leads.manage','leads.delete','leads.report','leads.convert','stocks.view','stocks.dashboard.view','stocks.current.view','stocks.aged.view','stocks.units.manage','stocks.transfers.view','stocks.transfers.manage','purchases.view','purchases.manage','purchases.delete','purchases.request.view','purchases.request.manage','purchases.request.approve','purchases.order.view','purchases.order.manage','purchases.order.approve','purchases.loadplan.view','purchases.loadplan.manage','purchases.loadplan.approve','purchases.data.view','purchases.data.manage','service.view','service.manage','marketing.view','marketing.manage','products.view','products.manage','employees.view','employees.manage','employees.logins','departments.view','departments.manage','locations.view','locations.manage','settings.company','settings.appearance','settings.roles','settings.users','settings.purchases','settings.modules']),
    ('general_manager'::app_role, ARRAY['dashboard.view','assistant.use','sales.view','sales.dashboard.view','sales.search.view','sales.bookings.view','sales.bookings.manage','sales.allocations.view','sales.allocations.manage','sales.invoices.view','sales.invoices.manage','sales.registrations.view','sales.registrations.manage','sales.customers.view','sales.customers.manage','leads.view','leads.manage','leads.report','leads.convert','stocks.view','stocks.dashboard.view','stocks.current.view','stocks.aged.view','stocks.units.manage','stocks.transfers.view','stocks.transfers.manage','purchases.view','purchases.manage','purchases.request.view','purchases.request.manage','purchases.request.approve','purchases.order.view','purchases.order.manage','purchases.order.approve','purchases.loadplan.view','purchases.loadplan.manage','purchases.loadplan.approve','purchases.data.view','purchases.data.manage','service.view','service.manage','marketing.view','marketing.manage','products.view','products.manage','employees.view','employees.manage','employees.logins','departments.view','departments.manage','locations.view','locations.manage','settings.users','settings.purchases']),
    ('manager'::app_role, ARRAY['dashboard.view','assistant.use','sales.view','sales.dashboard.view','sales.search.view','sales.bookings.view','sales.bookings.manage','sales.allocations.view','sales.allocations.manage','sales.invoices.view','sales.invoices.manage','sales.registrations.view','sales.registrations.manage','sales.customers.view','sales.customers.manage','leads.view','leads.manage','leads.report','leads.convert','stocks.view','stocks.dashboard.view','stocks.current.view','stocks.aged.view','stocks.units.manage','stocks.transfers.view','stocks.transfers.manage','purchases.view','purchases.manage','purchases.request.view','purchases.request.manage','purchases.order.view','purchases.order.manage','purchases.loadplan.view','purchases.loadplan.manage','purchases.data.view','purchases.data.manage','service.view','marketing.view','products.view','products.manage','employees.view','departments.view','locations.view']),
    ('executive'::app_role, ARRAY['sales.view','sales.dashboard.view','sales.search.view','sales.bookings.view','sales.bookings.manage','sales.allocations.view','sales.allocations.manage','sales.invoices.view','sales.invoices.manage','sales.registrations.view','sales.registrations.manage','sales.customers.view','sales.customers.manage','leads.view','leads.manage','leads.report','leads.convert']),
    ('officer'::app_role, ARRAY['products.view','stocks.view','stocks.current.view','purchases.view','purchases.request.view','purchases.request.manage','sales.view','sales.search.view','sales.bookings.view','sales.bookings.manage','sales.customers.view','sales.customers.manage','leads.view','leads.manage']),
    ('staff'::app_role, ARRAY['products.view','stocks.view','stocks.current.view','purchases.view','purchases.request.view','sales.view','sales.search.view','sales.bookings.view','sales.invoices.view','sales.registrations.view','sales.customers.view','leads.view'])
), all_perms(k) AS (
  SELECT unnest(ARRAY['dashboard.view','assistant.use','sales.view','sales.dashboard.view','sales.search.view','sales.bookings.view','sales.bookings.manage','sales.bookings.delete','sales.allocations.view','sales.allocations.manage','sales.allocations.delete','sales.invoices.view','sales.invoices.manage','sales.invoices.delete','sales.registrations.view','sales.registrations.manage','sales.registrations.delete','sales.customers.view','sales.customers.manage','sales.customers.delete','leads.view','leads.manage','leads.delete','leads.report','leads.convert','stocks.view','stocks.dashboard.view','stocks.current.view','stocks.aged.view','stocks.units.manage','stocks.transfers.view','stocks.transfers.manage','purchases.view','purchases.manage','purchases.delete','purchases.request.view','purchases.request.manage','purchases.request.approve','purchases.order.view','purchases.order.manage','purchases.order.approve','purchases.loadplan.view','purchases.loadplan.manage','purchases.loadplan.approve','purchases.data.view','purchases.data.manage','service.view','service.manage','marketing.view','marketing.manage','products.view','products.manage','employees.view','employees.manage','employees.logins','departments.view','departments.manage','locations.view','locations.manage','settings.company','settings.appearance','settings.roles','settings.users','settings.purchases','settings.modules'])
)
INSERT INTO public.role_permissions (workspace_id, role, permission_key, allowed)
SELECT w.id, d.role, p.k, (p.k = ANY(d.perms))
FROM public.workspaces w
CROSS JOIN defaults d
CROSS JOIN all_perms p
ON CONFLICT (workspace_id, role, permission_key) DO NOTHING;

-- admin: everything
WITH all_perms(k) AS (
  SELECT unnest(ARRAY['dashboard.view','assistant.use','sales.view','sales.dashboard.view','sales.search.view','sales.bookings.view','sales.bookings.manage','sales.bookings.delete','sales.allocations.view','sales.allocations.manage','sales.allocations.delete','sales.invoices.view','sales.invoices.manage','sales.invoices.delete','sales.registrations.view','sales.registrations.manage','sales.registrations.delete','sales.customers.view','sales.customers.manage','sales.customers.delete','leads.view','leads.manage','leads.delete','leads.report','leads.convert','stocks.view','stocks.dashboard.view','stocks.current.view','stocks.aged.view','stocks.units.manage','stocks.transfers.view','stocks.transfers.manage','purchases.view','purchases.manage','purchases.delete','purchases.request.view','purchases.request.manage','purchases.request.approve','purchases.order.view','purchases.order.manage','purchases.order.approve','purchases.loadplan.view','purchases.loadplan.manage','purchases.loadplan.approve','purchases.data.view','purchases.data.manage','service.view','service.manage','marketing.view','marketing.manage','products.view','products.manage','employees.view','employees.manage','employees.logins','departments.view','departments.manage','locations.view','locations.manage','settings.company','settings.appearance','settings.roles','settings.users','settings.purchases','settings.modules'])
)
INSERT INTO public.role_permissions (workspace_id, role, permission_key, allowed)
SELECT w.id, 'admin'::app_role, p.k, true
FROM public.workspaces w CROSS JOIN all_perms p
ON CONFLICT (workspace_id, role, permission_key) DO NOTHING;

-- 3) Keep new-workspace seeding in sync with the catalog above
CREATE OR REPLACE FUNCTION public.seed_role_permissions()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  defaults JSONB := '{
    "senior_manager": ["dashboard.view","assistant.use","sales.view","sales.dashboard.view","sales.search.view","sales.bookings.view","sales.bookings.manage","sales.bookings.delete","sales.allocations.view","sales.allocations.manage","sales.allocations.delete","sales.invoices.view","sales.invoices.manage","sales.invoices.delete","sales.registrations.view","sales.registrations.manage","sales.registrations.delete","sales.customers.view","sales.customers.manage","sales.customers.delete","leads.view","leads.manage","leads.delete","leads.report","leads.convert","stocks.view","stocks.dashboard.view","stocks.current.view","stocks.aged.view","stocks.units.manage","stocks.transfers.view","stocks.transfers.manage","purchases.view","purchases.manage","purchases.delete","purchases.request.view","purchases.request.manage","purchases.request.approve","purchases.order.view","purchases.order.manage","purchases.order.approve","purchases.loadplan.view","purchases.loadplan.manage","purchases.loadplan.approve","purchases.data.view","purchases.data.manage","service.view","service.manage","marketing.view","marketing.manage","products.view","products.manage","employees.view","employees.manage","employees.logins","departments.view","departments.manage","locations.view","locations.manage","settings.company","settings.appearance","settings.roles","settings.users","settings.purchases","settings.modules"],
    "general_manager": ["dashboard.view","assistant.use","sales.view","sales.dashboard.view","sales.search.view","sales.bookings.view","sales.bookings.manage","sales.allocations.view","sales.allocations.manage","sales.invoices.view","sales.invoices.manage","sales.registrations.view","sales.registrations.manage","sales.customers.view","sales.customers.manage","leads.view","leads.manage","leads.report","leads.convert","stocks.view","stocks.dashboard.view","stocks.current.view","stocks.aged.view","stocks.units.manage","stocks.transfers.view","stocks.transfers.manage","purchases.view","purchases.manage","purchases.request.view","purchases.request.manage","purchases.request.approve","purchases.order.view","purchases.order.manage","purchases.order.approve","purchases.loadplan.view","purchases.loadplan.manage","purchases.loadplan.approve","purchases.data.view","purchases.data.manage","service.view","service.manage","marketing.view","marketing.manage","products.view","products.manage","employees.view","employees.manage","employees.logins","departments.view","departments.manage","locations.view","locations.manage","settings.users","settings.purchases"],
    "manager": ["dashboard.view","assistant.use","sales.view","sales.dashboard.view","sales.search.view","sales.bookings.view","sales.bookings.manage","sales.allocations.view","sales.allocations.manage","sales.invoices.view","sales.invoices.manage","sales.registrations.view","sales.registrations.manage","sales.customers.view","sales.customers.manage","leads.view","leads.manage","leads.report","leads.convert","stocks.view","stocks.dashboard.view","stocks.current.view","stocks.aged.view","stocks.units.manage","stocks.transfers.view","stocks.transfers.manage","purchases.view","purchases.manage","purchases.request.view","purchases.request.manage","purchases.order.view","purchases.order.manage","purchases.loadplan.view","purchases.loadplan.manage","purchases.data.view","purchases.data.manage","service.view","marketing.view","products.view","products.manage","employees.view","departments.view","locations.view"],
    "executive": ["sales.view","sales.dashboard.view","sales.search.view","sales.bookings.view","sales.bookings.manage","sales.allocations.view","sales.allocations.manage","sales.invoices.view","sales.invoices.manage","sales.registrations.view","sales.registrations.manage","sales.customers.view","sales.customers.manage","leads.view","leads.manage","leads.report","leads.convert"],
    "officer": ["products.view","stocks.view","stocks.current.view","purchases.view","purchases.request.view","purchases.request.manage","sales.view","sales.search.view","sales.bookings.view","sales.bookings.manage","sales.customers.view","sales.customers.manage","leads.view","leads.manage"],
    "staff": ["products.view","stocks.view","stocks.current.view","purchases.view","purchases.request.view","sales.view","sales.search.view","sales.bookings.view","sales.invoices.view","sales.registrations.view","sales.customers.view","leads.view"]
  }'::jsonb;
  r TEXT;
  p TEXT;
  all_perms TEXT[] := ARRAY[
    'dashboard.view','assistant.use',
    'sales.view','sales.dashboard.view','sales.search.view',
    'sales.bookings.view','sales.bookings.manage','sales.bookings.delete',
    'sales.allocations.view','sales.allocations.manage','sales.allocations.delete',
    'sales.invoices.view','sales.invoices.manage','sales.invoices.delete',
    'sales.registrations.view','sales.registrations.manage','sales.registrations.delete',
    'sales.customers.view','sales.customers.manage','sales.customers.delete',
    'leads.view','leads.manage','leads.delete','leads.report','leads.convert',
    'stocks.view','stocks.dashboard.view','stocks.current.view','stocks.aged.view',
    'stocks.units.manage','stocks.transfers.view','stocks.transfers.manage',
    'purchases.view','purchases.manage','purchases.delete',
    'purchases.request.view','purchases.request.manage','purchases.request.approve',
    'purchases.order.view','purchases.order.manage','purchases.order.approve',
    'purchases.loadplan.view','purchases.loadplan.manage','purchases.loadplan.approve',
    'purchases.data.view','purchases.data.manage',
    'service.view','service.manage','marketing.view','marketing.manage',
    'products.view','products.manage',
    'employees.view','employees.manage','employees.logins',
    'departments.view','departments.manage',
    'locations.view','locations.manage',
    'settings.company','settings.appearance','settings.roles','settings.users',
    'settings.purchases','settings.modules'
  ];
BEGIN
  FOR r IN SELECT jsonb_object_keys(defaults) LOOP
    FOREACH p IN ARRAY all_perms LOOP
      INSERT INTO public.role_permissions (workspace_id, role, permission_key, allowed)
      VALUES (NEW.id, r::app_role, p, (defaults -> r) ? p)
      ON CONFLICT DO NOTHING;
    END LOOP;
  END LOOP;

  FOREACH p IN ARRAY all_perms LOOP
    INSERT INTO public.role_permissions (workspace_id, role, permission_key, allowed)
    VALUES (NEW.id, 'admin'::app_role, p, true)
    ON CONFLICT DO NOTHING;
  END LOOP;

  INSERT INTO public.workspace_modules (workspace_id, module_key, enabled)
  SELECT NEW.id, m, true FROM unnest(ARRAY['locations','departments','employees','products','stocks','purchases','sales','leads']) m
  ON CONFLICT DO NOTHING;

  INSERT INTO public.purchase_number_config (workspace_id, dealer_id, doc_type, prefix, next_seq)
  VALUES
    (NEW.id, NULL, 'request', 'PR-', 1),
    (NEW.id, NULL, 'order', 'PO-', 1),
    (NEW.id, NULL, 'load_plan', 'LP-', 1),
    (NEW.id, NULL, 'purchase', 'PUR-', 1)
  ON CONFLICT DO NOTHING;

  INSERT INTO public.purchase_approval_config (workspace_id, dealer_id, doc_type, approver_roles)
  VALUES
    (NEW.id, NULL, 'request', ARRAY['senior_manager','general_manager','admin']::app_role[]),
    (NEW.id, NULL, 'order', ARRAY['general_manager','admin']::app_role[]),
    (NEW.id, NULL, 'load_plan', ARRAY['general_manager','admin']::app_role[]),
    (NEW.id, NULL, 'purchase', ARRAY['general_manager','admin']::app_role[])
  ON CONFLICT DO NOTHING;

  RETURN NEW;
END;
$function$;

-- >>> MIGRATION: 20260811071013_21c5e37c-2768-4fa8-849f-a06edc1a792b.sql
ALTER TABLE public.workspaces
  ADD COLUMN IF NOT EXISTS logo_path text,
  ADD COLUMN IF NOT EXISTS logo_updated_at timestamptz;

-- >>> MIGRATION: 20260811172659_c99f0d5f-8703-4cbc-b83c-aba9dc1731a7.sql
ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS customer_id uuid REFERENCES public.customers(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS executive_employee_id uuid REFERENCES public.employees(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS sales_team_employee_id uuid REFERENCES public.employees(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS enquiry_no text,
  ADD COLUMN IF NOT EXISTS sales_cycle text,
  ADD COLUMN IF NOT EXISTS classification text,
  ADD COLUMN IF NOT EXISTS buying_time_frame text,
  ADD COLUMN IF NOT EXISTS purchase_type text,
  ADD COLUMN IF NOT EXISTS financier text,
  ADD COLUMN IF NOT EXISTS closure_reason text,
  ADD COLUMN IF NOT EXISTS customer_type text,
  ADD COLUMN IF NOT EXISTS gender text,
  ADD COLUMN IF NOT EXISTS date_of_birth date,
  ADD COLUMN IF NOT EXISTS demo_done boolean,
  ADD COLUMN IF NOT EXISTS quotation_date date,
  ADD COLUMN IF NOT EXISTS booking_date date,
  ADD COLUMN IF NOT EXISTS invoiced_date date,
  ADD COLUMN IF NOT EXISTS lost_date date,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS leads_workspace_created_idx ON public.leads (workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS leads_executive_idx ON public.leads (executive_employee_id);
CREATE UNIQUE INDEX IF NOT EXISTS leads_workspace_enquiry_no_unique
  ON public.leads (workspace_id, enquiry_no) WHERE enquiry_no IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS customers_workspace_mobile_unique
  ON public.customers (workspace_id, mobile)
  WHERE mobile IS NOT NULL AND btrim(mobile) <> '';

DROP TRIGGER IF EXISTS trg_leads_updated_at ON public.leads;
CREATE TRIGGER trg_leads_updated_at BEFORE UPDATE ON public.leads
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

UPDATE public.leads l
   SET executive_employee_id = e.id
  FROM public.employees e
 WHERE l.executive_employee_id IS NULL
   AND l.owner IS NOT NULL
   AND e.workspace_id = l.workspace_id
   AND lower(btrim(e.name)) = lower(btrim(l.owner));

-- >>> MIGRATION: 20260811180030_77429f74-6560-4f26-83ea-a7f5d12ac400.sql
ALTER TABLE public.sales_bookings ADD COLUMN IF NOT EXISTS lead_id uuid REFERENCES public.leads(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS sales_bookings_lead_id_idx ON public.sales_bookings (lead_id);

-- >>> MIGRATION: 20260812074222_7a50d0a6-c231-475c-adb6-55e21b3f31a1.sql
ALTER TABLE public.stock_transfer_items
  ADD COLUMN IF NOT EXISTS vehicle_unit_id uuid REFERENCES public.vehicle_units(id) ON DELETE SET NULL;

ALTER TABLE public.stock_transfer_items ALTER COLUMN product_id DROP NOT NULL;

CREATE INDEX IF NOT EXISTS idx_stock_transfer_items_vehicle_unit ON public.stock_transfer_items(vehicle_unit_id);

CREATE OR REPLACE FUNCTION public.post_stock_transfer(_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  t record;
  it record;
  new_qty numeric;
  ref text;
BEGIN
  SELECT * INTO t FROM public.stock_transfers WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Transfer not found'; END IF;
  IF t.status <> 'draft' THEN
    RAISE EXCEPTION 'Only draft transfers can be posted';
  END IF;
  IF t.from_dealer_id IS NULL AND t.from_location_id IS NULL THEN
    RAISE EXCEPTION 'Source dealer/branch is required';
  END IF;
  IF t.to_dealer_id IS NULL AND t.to_location_id IS NULL THEN
    RAISE EXCEPTION 'Destination dealer/branch is required';
  END IF;
  IF (t.from_dealer_id, t.from_location_id) IS NOT DISTINCT FROM (t.to_dealer_id, t.to_location_id) THEN
    RAISE EXCEPTION 'Source and destination must differ';
  END IF;

  ref := COALESCE(t.number, t.id::text);

  FOR it IN SELECT * FROM public.stock_transfer_items WHERE transfer_id = _id LOOP
    IF it.product_id IS NOT NULL THEN
      INSERT INTO public.stocks (workspace_id, product_id, location_id, dealer_id, quantity, updated_at)
      VALUES (t.workspace_id, it.product_id, t.from_location_id, t.from_dealer_id, -it.quantity, now())
      ON CONFLICT (workspace_id, product_id, location_id) DO UPDATE
        SET quantity = public.stocks.quantity - it.quantity,
            updated_at = now(),
            dealer_id = COALESCE(public.stocks.dealer_id, EXCLUDED.dealer_id)
      RETURNING quantity INTO new_qty;
      IF new_qty < 0 THEN
        RAISE EXCEPTION 'Insufficient stock at source for product %', it.product_id;
      END IF;

      INSERT INTO public.stock_ledger (workspace_id, dealer_id, location_id, product_id,
        qty_delta, direction, source_type, source_id, reference, created_by)
      VALUES (t.workspace_id, t.from_dealer_id, t.from_location_id, it.product_id,
        -it.quantity, 'out', 'transfer', t.id, ref, auth.uid());

      INSERT INTO public.stocks (workspace_id, product_id, location_id, dealer_id, quantity, updated_at)
      VALUES (t.workspace_id, it.product_id, t.to_location_id, t.to_dealer_id, it.quantity, now())
      ON CONFLICT (workspace_id, product_id, location_id) DO UPDATE
        SET quantity = public.stocks.quantity + it.quantity,
            updated_at = now(),
            dealer_id = COALESCE(public.stocks.dealer_id, EXCLUDED.dealer_id);

      INSERT INTO public.stock_ledger (workspace_id, dealer_id, location_id, product_id,
        qty_delta, direction, source_type, source_id, reference, created_by)
      VALUES (t.workspace_id, t.to_dealer_id, t.to_location_id, it.product_id,
        it.quantity, 'in', 'transfer', t.id, ref, auth.uid());
    END IF;

    IF it.vehicle_unit_id IS NOT NULL THEN
      UPDATE public.vehicle_units
        SET dealer_id = COALESCE(t.to_dealer_id, dealer_id),
            location_id = t.to_location_id,
            updated_at = now()
      WHERE id = it.vehicle_unit_id AND workspace_id = t.workspace_id;
    END IF;
  END LOOP;

  UPDATE public.stock_transfers SET status = 'posted', posted_at = now() WHERE id = _id;
END;
$function$;

-- >>> MIGRATION: 20260812075923_36d70c9c-fbd7-4c0b-9952-9281f339b686.sql
ALTER TABLE public.stock_transfers
  ADD COLUMN IF NOT EXISTS dispatched_at timestamptz,
  ADD COLUMN IF NOT EXISTS dispatched_by uuid,
  ADD COLUMN IF NOT EXISTS received_at timestamptz,
  ADD COLUMN IF NOT EXISTS received_by uuid;

UPDATE public.stock_transfers SET status = 'received', received_at = COALESCE(received_at, posted_at) WHERE status = 'posted';

CREATE OR REPLACE FUNCTION public.dispatch_stock_transfer(_id uuid)
RETURNS void
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
DECLARE
  t record;
  it record;
BEGIN
  SELECT * INTO t FROM public.stock_transfers WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Transfer not found'; END IF;
  IF t.status <> 'draft' THEN RAISE EXCEPTION 'Only draft transfers can be dispatched'; END IF;
  IF t.from_dealer_id IS NULL AND t.from_location_id IS NULL THEN
    RAISE EXCEPTION 'Source dealer/branch is required';
  END IF;
  IF t.to_dealer_id IS NULL AND t.to_location_id IS NULL THEN
    RAISE EXCEPTION 'Destination dealer/branch is required';
  END IF;
  IF (t.from_dealer_id, t.from_location_id) IS NOT DISTINCT FROM (t.to_dealer_id, t.to_location_id) THEN
    RAISE EXCEPTION 'Source and destination must differ';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.stock_transfer_items WHERE transfer_id = _id) THEN
    RAISE EXCEPTION 'Add at least one vehicle before dispatching';
  END IF;

  FOR it IN SELECT * FROM public.stock_transfer_items WHERE transfer_id = _id LOOP
    IF it.vehicle_unit_id IS NOT NULL THEN
      UPDATE public.vehicle_units
        SET vehicle_status = 'In Transit', physical_status = 'In Transit', updated_at = now()
      WHERE id = it.vehicle_unit_id AND workspace_id = t.workspace_id;
    END IF;
  END LOOP;

  UPDATE public.stock_transfers
     SET status = 'in_transit', dispatched_at = now(), dispatched_by = auth.uid()
   WHERE id = _id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.post_stock_transfer(_id uuid)
RETURNS void
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
DECLARE
  t record;
  it record;
  new_qty numeric;
  ref text;
BEGIN
  SELECT * INTO t FROM public.stock_transfers WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Transfer not found'; END IF;
  IF t.status NOT IN ('draft', 'in_transit') THEN
    RAISE EXCEPTION 'Only draft or in-transit transfers can be received';
  END IF;
  IF t.from_dealer_id IS NULL AND t.from_location_id IS NULL THEN
    RAISE EXCEPTION 'Source dealer/branch is required';
  END IF;
  IF t.to_dealer_id IS NULL AND t.to_location_id IS NULL THEN
    RAISE EXCEPTION 'Destination dealer/branch is required';
  END IF;
  IF (t.from_dealer_id, t.from_location_id) IS NOT DISTINCT FROM (t.to_dealer_id, t.to_location_id) THEN
    RAISE EXCEPTION 'Source and destination must differ';
  END IF;

  ref := COALESCE(t.number, t.id::text);

  FOR it IN SELECT * FROM public.stock_transfer_items WHERE transfer_id = _id LOOP
    IF it.product_id IS NOT NULL THEN
      INSERT INTO public.stocks (workspace_id, product_id, location_id, dealer_id, quantity, updated_at)
      VALUES (t.workspace_id, it.product_id, t.from_location_id, t.from_dealer_id, -it.quantity, now())
      ON CONFLICT (workspace_id, product_id, location_id) DO UPDATE
        SET quantity = public.stocks.quantity - it.quantity,
            updated_at = now(),
            dealer_id = COALESCE(public.stocks.dealer_id, EXCLUDED.dealer_id)
      RETURNING quantity INTO new_qty;
      IF new_qty < 0 THEN
        RAISE EXCEPTION 'Insufficient stock at source for product %', it.product_id;
      END IF;

      INSERT INTO public.stock_ledger (workspace_id, dealer_id, location_id, product_id,
        qty_delta, direction, source_type, source_id, reference, created_by)
      VALUES (t.workspace_id, t.from_dealer_id, t.from_location_id, it.product_id,
        -it.quantity, 'out', 'transfer', t.id, ref, auth.uid());

      INSERT INTO public.stocks (workspace_id, product_id, location_id, dealer_id, quantity, updated_at)
      VALUES (t.workspace_id, it.product_id, t.to_location_id, t.to_dealer_id, it.quantity, now())
      ON CONFLICT (workspace_id, product_id, location_id) DO UPDATE
        SET quantity = public.stocks.quantity + it.quantity,
            updated_at = now(),
            dealer_id = COALESCE(public.stocks.dealer_id, EXCLUDED.dealer_id);

      INSERT INTO public.stock_ledger (workspace_id, dealer_id, location_id, product_id,
        qty_delta, direction, source_type, source_id, reference, created_by)
      VALUES (t.workspace_id, t.to_dealer_id, t.to_location_id, it.product_id,
        it.quantity, 'in', 'transfer', t.id, ref, auth.uid());
    END IF;

    IF it.vehicle_unit_id IS NOT NULL THEN
      UPDATE public.vehicle_units
        SET dealer_id = COALESCE(t.to_dealer_id, dealer_id),
            location_id = t.to_location_id,
            vehicle_status = 'Available',
            physical_status = 'Available',
            received_date = CURRENT_DATE,
            updated_at = now()
      WHERE id = it.vehicle_unit_id AND workspace_id = t.workspace_id;
    END IF;
  END LOOP;

  UPDATE public.stock_transfers
     SET status = 'received', posted_at = COALESCE(posted_at, now()), received_at = now(), received_by = auth.uid()
   WHERE id = _id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.cancel_stock_transfer(_id uuid)
RETURNS void
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
DECLARE
  t record;
  it record;
BEGIN
  SELECT * INTO t FROM public.stock_transfers WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Transfer not found'; END IF;
  IF t.status NOT IN ('draft', 'in_transit') THEN
    RAISE EXCEPTION 'Only draft or in-transit transfers can be cancelled';
  END IF;

  IF t.status = 'in_transit' THEN
    FOR it IN SELECT * FROM public.stock_transfer_items WHERE transfer_id = _id LOOP
      IF it.vehicle_unit_id IS NOT NULL THEN
        UPDATE public.vehicle_units
          SET dealer_id = COALESCE(t.from_dealer_id, dealer_id),
              location_id = t.from_location_id,
              vehicle_status = 'Available',
              physical_status = 'Available',
              updated_at = now()
        WHERE id = it.vehicle_unit_id AND workspace_id = t.workspace_id;
      END IF;
    END LOOP;
  END IF;

  UPDATE public.stock_transfers SET status = 'cancelled' WHERE id = _id;
END;
$function$;

-- >>> MIGRATION: 20260812082359_d5bed6be-5f5a-466e-af30-c3623f79f521.sql
ALTER TABLE public.stock_transfers DROP CONSTRAINT IF EXISTS stock_transfers_status_chk;

UPDATE public.stock_transfers SET status = 'received' WHERE status = 'posted';

ALTER TABLE public.stock_transfers
  ADD CONSTRAINT stock_transfers_status_chk
  CHECK (status = ANY (ARRAY['draft'::text, 'in_transit'::text, 'received'::text, 'cancelled'::text]));

-- >>> MIGRATION: 20260812083322_943fe06a-99ce-484d-8d1f-f7ab81655589.sql
CREATE OR REPLACE FUNCTION public.dispatch_stock_transfer(_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  t record;
  it record;
BEGIN
  SELECT * INTO t FROM public.stock_transfers WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Transfer not found'; END IF;
  IF t.status <> 'draft' THEN RAISE EXCEPTION 'Only draft transfers can be dispatched'; END IF;
  IF t.from_dealer_id IS NULL AND t.from_location_id IS NULL THEN
    RAISE EXCEPTION 'Source dealer/branch is required';
  END IF;
  IF t.to_dealer_id IS NULL AND t.to_location_id IS NULL THEN
    RAISE EXCEPTION 'Destination dealer/branch is required';
  END IF;
  IF (t.from_dealer_id, t.from_location_id) IS NOT DISTINCT FROM (t.to_dealer_id, t.to_location_id) THEN
    RAISE EXCEPTION 'Source and destination must differ';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.stock_transfer_items WHERE transfer_id = _id) THEN
    RAISE EXCEPTION 'Add at least one vehicle before dispatching';
  END IF;

  FOR it IN SELECT * FROM public.stock_transfer_items WHERE transfer_id = _id LOOP
    IF it.vehicle_unit_id IS NOT NULL THEN
      UPDATE public.vehicle_units
        SET dealer_id = COALESCE(t.to_dealer_id, dealer_id),
            location_id = NULL,
            received_date = NULL,
            vehicle_status = 'In Transit',
            physical_status = 'In Transit',
            updated_at = now()
      WHERE id = it.vehicle_unit_id AND workspace_id = t.workspace_id;
    END IF;
  END LOOP;

  UPDATE public.stock_transfers
     SET status = 'in_transit', dispatched_at = now(), dispatched_by = auth.uid()
   WHERE id = _id;
END;
$function$;

-- >>> MIGRATION: 20260812084748_66fff7d3-7c1e-4e49-9cb5-b12dc0ef0f19.sql
ALTER TABLE public.vehicle_units
  ADD COLUMN IF NOT EXISTS sold_location_id uuid REFERENCES public.locations(id);

CREATE INDEX IF NOT EXISTS vehicle_units_sold_location_idx ON public.vehicle_units(sold_location_id);

-- >>> MIGRATION: 20260812150312_c9679177-7a0c-493b-a770-3abd878d0c22.sql
CREATE TABLE public.lead_enquiries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  enquiry_no text NOT NULL,
  first_name text,
  last_name text,
  customer_name text,
  mobile text,
  mobile_norm text,
  customer_email text,
  sales_cycle text,
  enquiry_date timestamptz,
  quotation_date timestamptz,
  booking_date timestamptz,
  invoiced_date timestamptz,
  division_name text,
  main_dealer_code text,
  main_dealer_name text,
  dealer_id uuid REFERENCES public.locations(id) ON DELETE SET NULL,
  location_id uuid REFERENCES public.locations(id) ON DELETE SET NULL,
  dse_name text,
  dse_employee_id uuid REFERENCES public.employees(id) ON DELETE SET NULL,
  sales_team text,
  enquiry_source text,
  classification text,
  customer_type text,
  gender text,
  date_of_birth date,
  buying_time_frame text,
  purchase_type text,
  financier text,
  model_name text,
  model_variant text,
  model_code text,
  model_category text,
  colour_name text,
  reason_for_closure text,
  test_ride_date date,
  demo text,
  status text,
  raw jsonb NOT NULL DEFAULT '{}'::jsonb,
  captured_lead_id uuid REFERENCES public.leads(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, enquiry_no)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.lead_enquiries TO authenticated;
GRANT ALL ON public.lead_enquiries TO service_role;
ALTER TABLE public.lead_enquiries ENABLE ROW LEVEL SECURITY;

CREATE POLICY lead_enquiries_select ON public.lead_enquiries FOR SELECT TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY lead_enquiries_insert ON public.lead_enquiries FOR INSERT TO authenticated
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY lead_enquiries_update ON public.lead_enquiries FOR UPDATE TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY lead_enquiries_delete ON public.lead_enquiries FOR DELETE TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id));

CREATE INDEX idx_lead_enquiries_ws_date ON public.lead_enquiries (workspace_id, enquiry_date DESC);
CREATE INDEX idx_lead_enquiries_mobile ON public.lead_enquiries (workspace_id, mobile_norm);

CREATE TRIGGER trg_lead_enquiries_updated_at BEFORE UPDATE ON public.lead_enquiries
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE public.lead_enquiry_imports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  file_name text,
  rows_read integer NOT NULL DEFAULT 0,
  rows_inserted integer NOT NULL DEFAULT 0,
  rows_updated integer NOT NULL DEFAULT 0,
  uploaded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.lead_enquiry_imports TO authenticated;
GRANT ALL ON public.lead_enquiry_imports TO service_role;
ALTER TABLE public.lead_enquiry_imports ENABLE ROW LEVEL SECURITY;

CREATE POLICY lead_enquiry_imports_select ON public.lead_enquiry_imports FOR SELECT TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY lead_enquiry_imports_insert ON public.lead_enquiry_imports FOR INSERT TO authenticated
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY lead_enquiry_imports_delete ON public.lead_enquiry_imports FOR DELETE TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id));

INSERT INTO public.role_permissions (workspace_id, role, permission_key, allowed)
SELECT DISTINCT rp.workspace_id, rp.role, k.key,
       COALESCE((SELECT r2.allowed FROM public.role_permissions r2
                 WHERE r2.workspace_id = rp.workspace_id AND r2.role = rp.role
                   AND r2.permission_key = 'leads.view'), false)
FROM public.role_permissions rp
CROSS JOIN (VALUES ('leads.import'), ('leads.enquiries.view')) AS k(key)
ON CONFLICT DO NOTHING;

-- >>> MIGRATION: 20260813081731_6aaf77b2-ecda-4490-81b8-2dd319bf84fe.sql
CREATE OR REPLACE FUNCTION public.import_supplier_vehicle_units(
  _workspace_id uuid,
  _dealer_id uuid,
  _location_id uuid,
  _number text,
  _supplier text,
  _file_name text,
  _items jsonb,
  _units jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  caller_role public.app_role;
  purchase_id uuid;
  unit_count integer;
  item_count integer;
  is_transit boolean := _location_id IS NULL;
BEGIN
  SELECT wm.role INTO caller_role
  FROM public.workspace_members wm
  WHERE wm.workspace_id = _workspace_id AND wm.user_id = auth.uid();

  IF caller_role IS NULL THEN
    RAISE EXCEPTION 'You are not a member of this company';
  END IF;

  IF caller_role <> 'admin'::public.app_role AND NOT EXISTS (
    SELECT 1 FROM public.role_permissions rp
    WHERE rp.workspace_id = _workspace_id
      AND rp.role = caller_role
      AND rp.permission_key = 'purchases.data.manage'
      AND rp.allowed = true
  ) THEN
    RAISE EXCEPTION 'You do not have permission to import in-transit units';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.locations l
    WHERE l.id = _dealer_id AND l.workspace_id = _workspace_id AND l.kind = 'dealer'
  ) THEN
    RAISE EXCEPTION 'The selected dealer is invalid';
  END IF;

  IF _location_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.locations l
    WHERE l.id = _location_id AND l.workspace_id = _workspace_id
      AND l.kind = 'branch' AND l.parent_id = _dealer_id
  ) THEN
    RAISE EXCEPTION 'The selected branch does not belong to this dealer';
  END IF;

  IF jsonb_typeof(_units) IS DISTINCT FROM 'array' OR jsonb_array_length(_units) = 0 THEN
    RAISE EXCEPTION 'No importable vehicle units were supplied';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(_units) u
    WHERE nullif(btrim(u->>'frame_number'), '') IS NULL
       OR nullif(btrim(u->>'engine_number'), '') IS NULL
       OR nullif(u->>'product_id', '') IS NULL
       OR nullif(u->>'vehicle_model_id', '') IS NULL
       OR nullif(u->>'vehicle_variant_id', '') IS NULL
       OR nullif(u->>'colour_id', '') IS NULL
  ) THEN
    RAISE EXCEPTION 'Every unit needs frame, engine, product, model, variant and colour links';
  END IF;

  IF EXISTS (
    SELECT 1 FROM (
      SELECT lower(btrim(u->>'frame_number')) AS value
      FROM jsonb_array_elements(_units) u
      GROUP BY lower(btrim(u->>'frame_number')) HAVING count(*) > 1
    ) duplicates
  ) THEN
    RAISE EXCEPTION 'The file contains duplicate frame numbers';
  END IF;

  IF EXISTS (
    SELECT 1 FROM (
      SELECT lower(btrim(u->>'engine_number')) AS value
      FROM jsonb_array_elements(_units) u
      GROUP BY lower(btrim(u->>'engine_number')) HAVING count(*) > 1
    ) duplicates
  ) THEN
    RAISE EXCEPTION 'The file contains duplicate engine numbers';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(_units) u
    JOIN public.vehicle_units vu ON vu.workspace_id = _workspace_id
      AND lower(btrim(vu.frame_number)) = lower(btrim(u->>'frame_number'))
  ) THEN
    RAISE EXCEPTION 'One or more frame numbers already exist; refresh the preview and retry';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(_units) u
    JOIN public.vehicle_units vu ON vu.workspace_id = _workspace_id
      AND lower(btrim(vu.engine_number)) = lower(btrim(u->>'engine_number'))
  ) THEN
    RAISE EXCEPTION 'One or more engine numbers already exist; refresh the preview and retry';
  END IF;

  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(_units) u
    LEFT JOIN public.products p ON p.id = (u->>'product_id')::uuid
      AND p.workspace_id = _workspace_id AND p.active = true
    LEFT JOIN public.vehicle_models vm ON vm.id = (u->>'vehicle_model_id')::uuid
      AND vm.workspace_id = _workspace_id
    LEFT JOIN public.vehicle_variants vv ON vv.id = (u->>'vehicle_variant_id')::uuid
      AND vv.workspace_id = _workspace_id
    LEFT JOIN public.colours c ON c.id = (u->>'colour_id')::uuid
      AND c.workspace_id = _workspace_id
    WHERE p.id IS NULL OR vm.id IS NULL OR vv.id IS NULL OR c.id IS NULL
  ) THEN
    RAISE EXCEPTION 'One or more units have missing or invalid catalog links';
  END IF;

  INSERT INTO public.purchases (
    workspace_id, dealer_id, location_id, number, reference, supplier,
    date, status, notes, created_by
  ) VALUES (
    _workspace_id, _dealer_id, _location_id, _number, _number,
    coalesce(nullif(btrim(_supplier), ''), 'HMSI'), current_date, 'draft',
    'Imported from supplier file: ' || coalesce(_file_name, ''), auth.uid()
  ) RETURNING id INTO purchase_id;

  INSERT INTO public.purchase_items (
    purchase_id, workspace_id, product_id, vehicle_model_id,
    vehicle_variant_id, colour_id, quantity
  )
  SELECT purchase_id, _workspace_id,
    (i->>'product_id')::uuid, (i->>'vehicle_model_id')::uuid,
    (i->>'vehicle_variant_id')::uuid, (i->>'colour_id')::uuid,
    (i->>'quantity')::numeric
  FROM jsonb_array_elements(_items) i;
  GET DIAGNOSTICS item_count = ROW_COUNT;

  INSERT INTO public.vehicle_units
  SELECT (jsonb_populate_record(
    NULL::public.vehicle_units,
    (u - 'id' - 'workspace_id' - 'dealer_id' - 'location_id' - 'purchase_id'
       - 'vehicle_status' - 'physical_status' - 'received_date' - 'created_at' - 'updated_at')
    || jsonb_build_object(
      'id', gen_random_uuid(),
      'workspace_id', _workspace_id,
      'dealer_id', _dealer_id,
      'location_id', _location_id,
      'purchase_id', purchase_id,
      'vehicle_status', CASE WHEN is_transit THEN 'In Transit' ELSE 'Available' END,
      'physical_status', CASE WHEN is_transit THEN 'In Transit' ELSE 'Available' END,
      'received_date', CASE WHEN is_transit THEN NULL ELSE current_date END,
      'created_at', now(),
      'updated_at', now()
    )
  )).*
  FROM jsonb_array_elements(_units) u;
  GET DIAGNOSTICS unit_count = ROW_COUNT;

  IF NOT is_transit THEN
    UPDATE public.purchases
    SET status = 'received', received_at = now()
    WHERE id = purchase_id;
  END IF;

  RETURN jsonb_build_object(
    'purchaseId', purchase_id,
    'number', _number,
    'units', unit_count,
    'items', item_count,
    'inTransit', CASE WHEN is_transit THEN unit_count ELSE 0 END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.import_supplier_vehicle_units(uuid, uuid, uuid, text, text, text, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.import_supplier_vehicle_units(uuid, uuid, uuid, text, text, text, jsonb, jsonb) TO authenticated, service_role;

-- >>> MIGRATION: 20260813081757_d1f72e5c-5053-4437-b2fd-957cf75d5cc4.sql
ALTER FUNCTION public.import_supplier_vehicle_units(uuid, uuid, uuid, text, text, text, jsonb, jsonb) SECURITY INVOKER;

-- >>> MIGRATION: 20260813153508_1e75a65f-6a21-4244-9e96-f1545c25428e.sql
CREATE OR REPLACE FUNCTION public.next_purchase_number(_ws uuid, _dealer uuid, _doc_type text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  cfg_id uuid;
  new_prefix text;
  new_seq integer;
BEGIN
  IF NOT private.is_workspace_member(auth.uid(), _ws) THEN
    RAISE EXCEPTION 'Not a member of this workspace';
  END IF;

  SELECT id, prefix, next_seq INTO cfg_id, new_prefix, new_seq
    FROM public.purchase_number_config
   WHERE workspace_id = _ws
     AND doc_type = _doc_type
     AND dealer_id = _dealer
   FOR UPDATE;

  IF NOT FOUND THEN
    SELECT id, prefix, next_seq INTO cfg_id, new_prefix, new_seq
      FROM public.purchase_number_config
     WHERE workspace_id = _ws
       AND doc_type = _doc_type
       AND dealer_id IS NULL
     FOR UPDATE;
  END IF;

  IF NOT FOUND THEN
    new_prefix := CASE _doc_type
      WHEN 'request' THEN 'PR-'
      WHEN 'order' THEN 'PO-'
      WHEN 'load_plan' THEN 'LP-'
      WHEN 'purchase' THEN 'PUR-'
    END;
    new_seq := 1;
    INSERT INTO public.purchase_number_config (workspace_id, dealer_id, doc_type, prefix, next_seq)
    VALUES (_ws, NULL, _doc_type, new_prefix, new_seq + 1)
    RETURNING id INTO cfg_id;
  ELSE
    UPDATE public.purchase_number_config SET next_seq = new_seq + 1, updated_at = now() WHERE id = cfg_id;
  END IF;

  RETURN new_prefix || LPAD(new_seq::text, 4, '0');
END;
$function$;

INSERT INTO public.role_permissions (workspace_id, role, permission_key, allowed)
SELECT w.id, r.role, 'purchases.transit.upload',
       r.role IN ('admin','senior_manager','general_manager','manager')
FROM public.workspaces w
CROSS JOIN (SELECT unnest(enum_range(NULL::public.app_role)) AS role) r
WHERE r.role <> 'platform_admin'
ON CONFLICT DO NOTHING;

UPDATE public.role_permissions rp
SET allowed = true
WHERE rp.permission_key = 'purchases.transit.upload'
  AND EXISTS (
    SELECT 1 FROM public.role_permissions src
    WHERE src.workspace_id = rp.workspace_id
      AND src.role = rp.role
      AND src.permission_key = 'purchases.data.manage'
      AND src.allowed = true
  );

CREATE OR REPLACE FUNCTION public.import_supplier_vehicle_units(_workspace_id uuid, _dealer_id uuid, _location_id uuid, _number text, _supplier text, _file_name text, _items jsonb, _units jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
  caller_role public.app_role;
  purchase_id uuid;
  unit_count integer;
  item_count integer;
  is_transit boolean := _location_id IS NULL;
BEGIN
  SELECT wm.role INTO caller_role
  FROM public.workspace_members wm
  WHERE wm.workspace_id = _workspace_id AND wm.user_id = auth.uid();

  IF caller_role IS NULL THEN
    RAISE EXCEPTION 'You are not a member of this company';
  END IF;

  IF caller_role <> 'admin'::public.app_role AND NOT EXISTS (
    SELECT 1 FROM public.role_permissions rp
    WHERE rp.workspace_id = _workspace_id
      AND rp.role = caller_role
      AND rp.permission_key IN ('purchases.transit.upload', 'purchases.data.manage')
      AND rp.allowed = true
  ) THEN
    RAISE EXCEPTION 'You do not have permission to import in-transit units';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.locations l
    WHERE l.id = _dealer_id AND l.workspace_id = _workspace_id AND l.kind = 'dealer'
  ) THEN
    RAISE EXCEPTION 'The selected dealer is invalid';
  END IF;

  IF _location_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.locations l
    WHERE l.id = _location_id AND l.workspace_id = _workspace_id
      AND l.kind = 'branch' AND l.parent_id = _dealer_id
  ) THEN
    RAISE EXCEPTION 'The selected branch does not belong to this dealer';
  END IF;

  IF jsonb_typeof(_units) IS DISTINCT FROM 'array' OR jsonb_array_length(_units) = 0 THEN
    RAISE EXCEPTION 'No importable vehicle units were supplied';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(_units) u
    WHERE nullif(btrim(u->>'frame_number'), '') IS NULL
       OR nullif(btrim(u->>'engine_number'), '') IS NULL
       OR nullif(u->>'product_id', '') IS NULL
       OR nullif(u->>'vehicle_model_id', '') IS NULL
       OR nullif(u->>'vehicle_variant_id', '') IS NULL
       OR nullif(u->>'colour_id', '') IS NULL
  ) THEN
    RAISE EXCEPTION 'Every unit needs frame, engine, product, model, variant and colour links';
  END IF;

  IF EXISTS (
    SELECT 1 FROM (
      SELECT lower(btrim(u->>'frame_number')) AS value
      FROM jsonb_array_elements(_units) u
      GROUP BY lower(btrim(u->>'frame_number')) HAVING count(*) > 1
    ) duplicates
  ) THEN
    RAISE EXCEPTION 'The file contains duplicate frame numbers';
  END IF;

  IF EXISTS (
    SELECT 1 FROM (
      SELECT lower(btrim(u->>'engine_number')) AS value
      FROM jsonb_array_elements(_units) u
      GROUP BY lower(btrim(u->>'engine_number')) HAVING count(*) > 1
    ) duplicates
  ) THEN
    RAISE EXCEPTION 'The file contains duplicate engine numbers';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(_units) u
    JOIN public.vehicle_units vu ON vu.workspace_id = _workspace_id
      AND lower(btrim(vu.frame_number)) = lower(btrim(u->>'frame_number'))
  ) THEN
    RAISE EXCEPTION 'One or more frame numbers already exist; refresh the preview and retry';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(_units) u
    JOIN public.vehicle_units vu ON vu.workspace_id = _workspace_id
      AND lower(btrim(vu.engine_number)) = lower(btrim(u->>'engine_number'))
  ) THEN
    RAISE EXCEPTION 'One or more engine numbers already exist; refresh the preview and retry';
  END IF;

  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(_units) u
    LEFT JOIN public.products p ON p.id = (u->>'product_id')::uuid
      AND p.workspace_id = _workspace_id AND p.active = true
    LEFT JOIN public.vehicle_models vm ON vm.id = (u->>'vehicle_model_id')::uuid
      AND vm.workspace_id = _workspace_id
    LEFT JOIN public.vehicle_variants vv ON vv.id = (u->>'vehicle_variant_id')::uuid
      AND vv.workspace_id = _workspace_id
    LEFT JOIN public.colours c ON c.id = (u->>'colour_id')::uuid
      AND c.workspace_id = _workspace_id
    WHERE p.id IS NULL OR vm.id IS NULL OR vv.id IS NULL OR c.id IS NULL
  ) THEN
    RAISE EXCEPTION 'One or more units have missing or invalid catalog links';
  END IF;

  INSERT INTO public.purchases (
    workspace_id, dealer_id, location_id, number, reference, supplier,
    date, status, notes, created_by
  ) VALUES (
    _workspace_id, _dealer_id, _location_id, _number, _number,
    coalesce(nullif(btrim(_supplier), ''), 'HMSI'), current_date, 'draft',
    'Imported from supplier file: ' || coalesce(_file_name, ''), auth.uid()
  ) RETURNING id INTO purchase_id;

  INSERT INTO public.purchase_items (
    purchase_id, workspace_id, product_id, vehicle_model_id,
    vehicle_variant_id, colour_id, quantity
  )
  SELECT purchase_id, _workspace_id,
    (i->>'product_id')::uuid, (i->>'vehicle_model_id')::uuid,
    (i->>'vehicle_variant_id')::uuid, (i->>'colour_id')::uuid,
    (i->>'quantity')::numeric
  FROM jsonb_array_elements(_items) i;
  GET DIAGNOSTICS item_count = ROW_COUNT;

  INSERT INTO public.vehicle_units
  SELECT (jsonb_populate_record(
    NULL::public.vehicle_units,
    (u - 'id' - 'workspace_id' - 'dealer_id' - 'location_id' - 'purchase_id'
       - 'vehicle_status' - 'physical_status' - 'received_date' - 'created_at' - 'updated_at')
    || jsonb_build_object(
      'id', gen_random_uuid(),
      'workspace_id', _workspace_id,
      'dealer_id', _dealer_id,
      'location_id', _location_id,
      'purchase_id', purchase_id,
      'vehicle_status', CASE WHEN is_transit THEN 'In Transit' ELSE 'Available' END,
      'physical_status', CASE WHEN is_transit THEN 'In Transit' ELSE 'Available' END,
      'received_date', CASE WHEN is_transit THEN NULL ELSE current_date END,
      'created_at', now(),
      'updated_at', now()
    )
  )).*
  FROM jsonb_array_elements(_units) u;
  GET DIAGNOSTICS unit_count = ROW_COUNT;

  IF NOT is_transit THEN
    UPDATE public.purchases
    SET status = 'received', received_at = now()
    WHERE id = purchase_id;
  END IF;

  RETURN jsonb_build_object(
    'purchaseId', purchase_id,
    'number', _number,
    'units', unit_count,
    'items', item_count,
    'inTransit', CASE WHEN is_transit THEN unit_count ELSE 0 END
  );
END;
$function$;

-- >>> MIGRATION: 20260814085434_79ff8df6-1589-48a0-b692-21e6b55d7fcd.sql
CREATE TABLE public.sales_insurances (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  number text,
  policy_number text,
  insurance_date date NOT NULL DEFAULT current_date,
  cover_start_date date,
  cover_end_date date,
  agency_name text,
  agent_name text,
  agent_phone text,
  premium_amount numeric,
  policy_type text,
  invoice_id uuid REFERENCES public.sales_invoices(id) ON DELETE SET NULL,
  vehicle_unit_id uuid REFERENCES public.vehicle_units(id) ON DELETE SET NULL,
  customer_id uuid REFERENCES public.customers(id) ON DELETE SET NULL,
  customer_name text NOT NULL,
  dealer_id uuid REFERENCES public.locations(id) ON DELETE SET NULL,
  location_id uuid REFERENCES public.locations(id) ON DELETE SET NULL,
  chassis_no text,
  engine_no text,
  booked_by_employee_id uuid REFERENCES public.employees(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'active',
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.sales_insurances TO authenticated;
GRANT ALL ON public.sales_insurances TO service_role;

ALTER TABLE public.sales_insurances ENABLE ROW LEVEL SECURITY;

CREATE POLICY "ws members select insurances" ON public.sales_insurances
  FOR SELECT TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "ws members insert insurances" ON public.sales_insurances
  FOR INSERT TO authenticated
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "ws members update insurances" ON public.sales_insurances
  FOR UPDATE TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id))
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "ws members delete insurances" ON public.sales_insurances
  FOR DELETE TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id));

CREATE INDEX sales_insurances_ws_idx ON public.sales_insurances (workspace_id);
CREATE INDEX sales_insurances_invoice_idx ON public.sales_insurances (invoice_id);
CREATE INDEX sales_insurances_unit_idx ON public.sales_insurances (vehicle_unit_id);

CREATE TRIGGER update_sales_insurances_updated_at
  BEFORE UPDATE ON public.sales_insurances
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER trg_sync_dealer_insurances
  BEFORE INSERT OR UPDATE ON public.sales_insurances
  FOR EACH ROW EXECUTE FUNCTION public.sync_dealer_from_branch();

-- Backfill from invoices that already carry insurance details.
INSERT INTO public.sales_insurances (
  workspace_id, insurance_date, cover_start_date, cover_end_date, agency_name,
  invoice_id, vehicle_unit_id, customer_id, customer_name, dealer_id, location_id,
  booked_by_employee_id, status, notes
)
SELECT i.workspace_id,
       COALESCE(i.insurance_start_date, i.invoice_date),
       i.insurance_start_date,
       i.insurance_end_date,
       i.insurance_name,
       i.id, i.vehicle_unit_id, i.customer_id, i.customer_name,
       i.dealer_id, i.location_id, i.booked_by_employee_id,
       CASE WHEN i.insurance_end_date IS NOT NULL AND i.insurance_end_date < current_date
            THEN 'expired' ELSE 'active' END,
       'Created from invoice insurance details'
FROM public.sales_invoices i
WHERE nullif(btrim(i.insurance_name), '') IS NOT NULL;

-- Role permissions: mirror registration rights.
INSERT INTO public.role_permissions (workspace_id, role, permission_key, allowed)
SELECT rp.workspace_id, rp.role,
       replace(rp.permission_key, 'sales.registrations.', 'sales.insurance.'),
       rp.allowed
FROM public.role_permissions rp
WHERE rp.permission_key IN ('sales.registrations.view', 'sales.registrations.manage', 'sales.registrations.delete')
ON CONFLICT DO NOTHING;

-- >>> MIGRATION: 20260817164616_d3345319-c67f-48fb-9e9e-c18bafc2f9b5.sql
DROP POLICY IF EXISTS "leads_delete" ON public.leads;
CREATE POLICY "leads_delete_admin" ON public.leads FOR DELETE TO authenticated USING (private.is_workspace_admin(auth.uid(), workspace_id));

DROP POLICY IF EXISTS "ws members delete bookings" ON public.sales_bookings;
CREATE POLICY "admins delete bookings" ON public.sales_bookings FOR DELETE TO authenticated USING (private.is_workspace_admin(auth.uid(), workspace_id));

DROP POLICY IF EXISTS "ws members delete invoices" ON public.sales_invoices;
CREATE POLICY "admins delete invoices" ON public.sales_invoices FOR DELETE TO authenticated USING (private.is_workspace_admin(auth.uid(), workspace_id));

DROP POLICY IF EXISTS "ws members delete allocations" ON public.sales_allocations;
CREATE POLICY "admins delete allocations" ON public.sales_allocations FOR DELETE TO authenticated USING (private.is_workspace_admin(auth.uid(), workspace_id));

-- >>> MIGRATION: 20260817172001_dd9dbc0f-b4b8-4c3f-8767-34010377bf7d.sql
ALTER TABLE public.sales_invoices ADD COLUMN IF NOT EXISTS credit_status boolean;

-- >>> MIGRATION: 20260818100450_85cbf4f6-21df-411a-a0d3-cf952f3030b3.sql
-- 1. Seed the new capture-lead keys for every existing workspace/role
WITH new_keys(k) AS (
  VALUES ('sales.leads.view'), ('sales.leads.manage'), ('sales.leads.delete'), ('sales.leads.convert')
), grants(role_name, k) AS (
  VALUES
    ('admin','sales.leads.view'),('admin','sales.leads.manage'),('admin','sales.leads.delete'),('admin','sales.leads.convert'),
    ('senior_manager','sales.leads.view'),('senior_manager','sales.leads.manage'),('senior_manager','sales.leads.delete'),('senior_manager','sales.leads.convert'),
    ('general_manager','sales.leads.view'),('general_manager','sales.leads.manage'),('general_manager','sales.leads.convert'),
    ('manager','sales.leads.view'),('manager','sales.leads.manage'),('manager','sales.leads.convert'),
    ('executive','sales.leads.view'),('executive','sales.leads.manage'),('executive','sales.leads.convert'),
    ('officer','sales.leads.view'),('officer','sales.leads.manage'),
    ('staff','sales.leads.view')
)
INSERT INTO public.role_permissions (workspace_id, role, permission_key, allowed)
SELECT w.id, r.role, n.k,
       EXISTS (SELECT 1 FROM grants g WHERE g.role_name = r.role::text AND g.k = n.k)
FROM public.workspaces w
CROSS JOIN (SELECT unnest(enum_range(NULL::app_role)) AS role) r
CROSS JOIN new_keys n
WHERE r.role <> 'platform_admin'
ON CONFLICT DO NOTHING;

-- 2. Insurance defaults for roles that should have it
UPDATE public.role_permissions SET allowed = true
WHERE permission_key IN ('sales.insurance.view','sales.insurance.manage')
  AND role IN ('admin','senior_manager','general_manager','manager','executive');
UPDATE public.role_permissions SET allowed = true
WHERE permission_key = 'sales.insurance.view' AND role IN ('officer','staff');

-- 3. Retire the shared convert key
DELETE FROM public.role_permissions WHERE permission_key = 'leads.convert';

-- 4. New companies get the full, current catalog
CREATE OR REPLACE FUNCTION public.seed_role_permissions()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  defaults JSONB := '{
    "senior_manager": ["dashboard.view","assistant.use","sales.view","sales.dashboard.view","sales.search.view","sales.leads.view","sales.leads.manage","sales.leads.delete","sales.leads.convert","sales.bookings.view","sales.bookings.manage","sales.bookings.delete","sales.allocations.view","sales.allocations.manage","sales.allocations.delete","sales.invoices.view","sales.invoices.manage","sales.invoices.delete","sales.insurance.view","sales.insurance.manage","sales.insurance.delete","sales.registrations.view","sales.registrations.manage","sales.registrations.delete","sales.customers.view","sales.customers.manage","sales.customers.delete","sales.retail.view","leads.view","leads.manage","leads.delete","leads.report","leads.import","stocks.view","stocks.dashboard.view","stocks.current.view","stocks.aged.view","stocks.units.manage","stocks.transfers.view","stocks.transfers.manage","purchases.view","purchases.manage","purchases.delete","purchases.request.view","purchases.request.manage","purchases.request.approve","purchases.order.view","purchases.order.manage","purchases.order.approve","purchases.loadplan.view","purchases.loadplan.manage","purchases.loadplan.approve","purchases.data.view","purchases.data.manage","purchases.transit.upload","service.view","service.manage","marketing.view","marketing.manage","products.view","products.manage","employees.view","employees.manage","employees.logins","departments.view","departments.manage","locations.view","locations.manage","settings.company","settings.appearance","settings.roles","settings.users","settings.purchases","settings.modules"],
    "general_manager": ["dashboard.view","assistant.use","sales.view","sales.dashboard.view","sales.search.view","sales.leads.view","sales.leads.manage","sales.leads.convert","sales.bookings.view","sales.bookings.manage","sales.allocations.view","sales.allocations.manage","sales.invoices.view","sales.invoices.manage","sales.insurance.view","sales.insurance.manage","sales.registrations.view","sales.registrations.manage","sales.customers.view","sales.customers.manage","sales.retail.view","leads.view","leads.manage","leads.report","leads.import","stocks.view","stocks.dashboard.view","stocks.current.view","stocks.aged.view","stocks.units.manage","stocks.transfers.view","stocks.transfers.manage","purchases.view","purchases.manage","purchases.request.view","purchases.request.manage","purchases.request.approve","purchases.order.view","purchases.order.manage","purchases.order.approve","purchases.loadplan.view","purchases.loadplan.manage","purchases.loadplan.approve","purchases.data.view","purchases.data.manage","purchases.transit.upload","service.view","service.manage","marketing.view","marketing.manage","products.view","products.manage","employees.view","employees.manage","employees.logins","departments.view","departments.manage","locations.view","locations.manage","settings.users","settings.purchases"],
    "manager": ["dashboard.view","assistant.use","sales.view","sales.dashboard.view","sales.search.view","sales.leads.view","sales.leads.manage","sales.leads.convert","sales.bookings.view","sales.bookings.manage","sales.allocations.view","sales.allocations.manage","sales.invoices.view","sales.invoices.manage","sales.insurance.view","sales.insurance.manage","sales.registrations.view","sales.registrations.manage","sales.customers.view","sales.customers.manage","sales.retail.view","leads.view","leads.manage","leads.report","leads.import","stocks.view","stocks.dashboard.view","stocks.current.view","stocks.aged.view","stocks.units.manage","stocks.transfers.view","stocks.transfers.manage","purchases.view","purchases.manage","purchases.request.view","purchases.request.manage","purchases.order.view","purchases.order.manage","purchases.loadplan.view","purchases.loadplan.manage","purchases.data.view","purchases.data.manage","purchases.transit.upload","service.view","marketing.view","products.view","products.manage","employees.view","departments.view","locations.view"],
    "executive": ["sales.view","sales.dashboard.view","sales.search.view","sales.leads.view","sales.leads.manage","sales.leads.convert","sales.bookings.view","sales.bookings.manage","sales.allocations.view","sales.allocations.manage","sales.invoices.view","sales.invoices.manage","sales.insurance.view","sales.insurance.manage","sales.registrations.view","sales.registrations.manage","sales.customers.view","sales.customers.manage","sales.retail.view","leads.view"],
    "officer": ["products.view","stocks.view","stocks.current.view","purchases.view","purchases.request.view","purchases.request.manage","sales.view","sales.search.view","sales.leads.view","sales.leads.manage","sales.bookings.view","sales.bookings.manage","sales.insurance.view","sales.customers.view","sales.customers.manage"],
    "staff": ["products.view","stocks.view","stocks.current.view","purchases.view","purchases.request.view","sales.view","sales.search.view","sales.leads.view","sales.bookings.view","sales.invoices.view","sales.insurance.view","sales.registrations.view","sales.customers.view"]
  }'::jsonb;
  r TEXT;
  p TEXT;
  all_perms TEXT[] := ARRAY[
    'dashboard.view','assistant.use',
    'sales.view','sales.dashboard.view','sales.search.view',
    'sales.leads.view','sales.leads.manage','sales.leads.delete','sales.leads.convert',
    'sales.bookings.view','sales.bookings.manage','sales.bookings.delete',
    'sales.allocations.view','sales.allocations.manage','sales.allocations.delete',
    'sales.invoices.view','sales.invoices.manage','sales.invoices.delete',
    'sales.insurance.view','sales.insurance.manage','sales.insurance.delete',
    'sales.registrations.view','sales.registrations.manage','sales.registrations.delete',
    'sales.customers.view','sales.customers.manage','sales.customers.delete',
    'sales.retail.view',
    'leads.view','leads.manage','leads.delete','leads.report','leads.import',
    'stocks.view','stocks.dashboard.view','stocks.current.view','stocks.aged.view',
    'stocks.units.manage','stocks.transfers.view','stocks.transfers.manage',
    'purchases.view','purchases.manage','purchases.delete',
    'purchases.request.view','purchases.request.manage','purchases.request.approve',
    'purchases.order.view','purchases.order.manage','purchases.order.approve',
    'purchases.loadplan.view','purchases.loadplan.manage','purchases.loadplan.approve',
    'purchases.data.view','purchases.data.manage','purchases.transit.upload',
    'service.view','service.manage','marketing.view','marketing.manage',
    'products.view','products.manage',
    'employees.view','employees.manage','employees.logins',
    'departments.view','departments.manage',
    'locations.view','locations.manage',
    'settings.company','settings.appearance','settings.roles','settings.users',
    'settings.purchases','settings.modules'
  ];
BEGIN
  FOR r IN SELECT jsonb_object_keys(defaults) LOOP
    FOREACH p IN ARRAY all_perms LOOP
      INSERT INTO public.role_permissions (workspace_id, role, permission_key, allowed)
      VALUES (NEW.id, r::app_role, p, (defaults -> r) ? p)
      ON CONFLICT DO NOTHING;
    END LOOP;
  END LOOP;

  FOREACH p IN ARRAY all_perms LOOP
    INSERT INTO public.role_permissions (workspace_id, role, permission_key, allowed)
    VALUES (NEW.id, 'admin'::app_role, p, true)
    ON CONFLICT DO NOTHING;
  END LOOP;

  INSERT INTO public.workspace_modules (workspace_id, module_key, enabled)
  SELECT NEW.id, m, true FROM unnest(ARRAY['locations','departments','employees','products','stocks','purchases','sales','leads']) m
  ON CONFLICT DO NOTHING;

  INSERT INTO public.purchase_number_config (workspace_id, dealer_id, doc_type, prefix, next_seq)
  VALUES
    (NEW.id, NULL, 'request', 'PR-', 1),
    (NEW.id, NULL, 'order', 'PO-', 1),
    (NEW.id, NULL, 'load_plan', 'LP-', 1),
    (NEW.id, NULL, 'purchase', 'PUR-', 1)
  ON CONFLICT DO NOTHING;

  INSERT INTO public.purchase_approval_config (workspace_id, dealer_id, doc_type, approver_roles)
  VALUES
    (NEW.id, NULL, 'request', ARRAY['senior_manager','general_manager','admin']::app_role[]),
    (NEW.id, NULL, 'order', ARRAY['general_manager','admin']::app_role[]),
    (NEW.id, NULL, 'load_plan', ARRAY['general_manager','admin']::app_role[]),
    (NEW.id, NULL, 'purchase', ARRAY['general_manager','admin']::app_role[])
  ON CONFLICT DO NOTHING;

  RETURN NEW;
END;
$function$;

-- >>> MIGRATION: 20260818100510_5ff93f30-0523-4e68-a682-1e5af3f7cc3b.sql
REVOKE EXECUTE ON FUNCTION public.seed_role_permissions() FROM PUBLIC, anon, authenticated;

-- >>> MIGRATION: 20260821083807_cc94aeda-b34c-4a53-aa7c-c9752eb0ba62.sql
ALTER TABLE public.vehicle_units
  ADD COLUMN IF NOT EXISTS fitting_status text,
  ADD COLUMN IF NOT EXISTS condition_status text,
  ADD COLUMN IF NOT EXISTS damage_note text;

ALTER TABLE public.vehicle_units
  DROP CONSTRAINT IF EXISTS vehicle_units_condition_status_check;
ALTER TABLE public.vehicle_units
  ADD CONSTRAINT vehicle_units_condition_status_check
  CHECK (condition_status IS NULL OR condition_status IN ('Good','Damaged'));

ALTER TABLE public.vehicle_units
  DROP CONSTRAINT IF EXISTS vehicle_units_fitting_status_check;
ALTER TABLE public.vehicle_units
  ADD CONSTRAINT vehicle_units_fitting_status_check
  CHECK (fitting_status IS NULL OR fitting_status IN ('Full Fitting','Unfitted'));

UPDATE public.vehicle_units
   SET fitting_status = 'Full Fitting', customer_name = NULL
 WHERE upper(btrim(coalesce(customer_name,''))) IN ('FULL FITTING','FULL FITTINGS');

UPDATE public.vehicle_units
   SET condition_status = 'Damaged',
       damage_note = COALESCE(damage_note, sub_status)
 WHERE condition_status IS NULL
   AND sub_status IS NOT NULL
   AND (sub_status ILIKE '%damage%' OR sub_status ILIKE '%painting%');

-- >>> MIGRATION: 20260822031026_71493614-178a-43d0-9839-0743764b8f70.sql
GRANT SELECT, INSERT, UPDATE, DELETE ON public.vehicle_units TO authenticated;
GRANT ALL ON public.vehicle_units TO service_role;

-- >>> MIGRATION: 20260822075206_4a05c3d2-8c01-4075-9c77-f4bcf4e86fb9.sql
CREATE TABLE public.insurance_agencies (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name text NOT NULL,
  contact_name text,
  phone text,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX insurance_agencies_ws_name_unique ON public.insurance_agencies (workspace_id, lower(name));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.insurance_agencies TO authenticated;
GRANT ALL ON public.insurance_agencies TO service_role;

ALTER TABLE public.insurance_agencies ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Workspace members read insurance_agencies"
ON public.insurance_agencies FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = insurance_agencies.workspace_id AND wm.user_id = auth.uid()));

CREATE POLICY "ws members manage insurance_agencies"
ON public.insurance_agencies FOR ALL TO authenticated
USING (EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = insurance_agencies.workspace_id AND m.user_id = auth.uid()))
WITH CHECK (EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = insurance_agencies.workspace_id AND m.user_id = auth.uid()));

CREATE TRIGGER update_insurance_agencies_updated_at
BEFORE UPDATE ON public.insurance_agencies
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

INSERT INTO public.insurance_agencies (workspace_id, name)
SELECT DISTINCT si.workspace_id, btrim(si.agency_name)
FROM public.sales_insurances si
WHERE nullif(btrim(si.agency_name), '') IS NOT NULL
ON CONFLICT DO NOTHING;

-- >>> MIGRATION: 20260822083107_822a252b-5792-4ae0-8b63-8617ebb4f567.sql
CREATE OR REPLACE FUNCTION public.post_stock_transfer(_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  t record;
  it record;
  new_qty numeric;
  ref text;
BEGIN
  SELECT * INTO t FROM public.stock_transfers WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Transfer not found'; END IF;
  IF t.status NOT IN ('draft', 'in_transit') THEN
    RAISE EXCEPTION 'Only draft or in-transit transfers can be received';
  END IF;
  IF t.from_dealer_id IS NULL AND t.from_location_id IS NULL THEN
    RAISE EXCEPTION 'Source dealer/branch is required';
  END IF;
  IF t.to_dealer_id IS NULL AND t.to_location_id IS NULL THEN
    RAISE EXCEPTION 'Destination dealer/branch is required';
  END IF;
  IF (t.from_dealer_id, t.from_location_id) IS NOT DISTINCT FROM (t.to_dealer_id, t.to_location_id) THEN
    RAISE EXCEPTION 'Source and destination must differ';
  END IF;

  ref := COALESCE(t.number, t.id::text);

  FOR it IN SELECT * FROM public.stock_transfer_items WHERE transfer_id = _id LOOP
    IF it.vehicle_unit_id IS NULL AND it.product_id IS NOT NULL THEN
      INSERT INTO public.stocks (workspace_id, product_id, location_id, dealer_id, quantity, updated_at)
      VALUES (t.workspace_id, it.product_id, t.from_location_id, t.from_dealer_id, -it.quantity, now())
      ON CONFLICT (workspace_id, product_id, location_id) DO UPDATE
        SET quantity = public.stocks.quantity - it.quantity,
            updated_at = now(),
            dealer_id = COALESCE(public.stocks.dealer_id, EXCLUDED.dealer_id)
      RETURNING quantity INTO new_qty;
      IF new_qty < 0 THEN
        RAISE EXCEPTION 'Insufficient stock at source for product %', it.product_id;
      END IF;

      INSERT INTO public.stocks (workspace_id, product_id, location_id, dealer_id, quantity, updated_at)
      VALUES (t.workspace_id, it.product_id, t.to_location_id, t.to_dealer_id, it.quantity, now())
      ON CONFLICT (workspace_id, product_id, location_id) DO UPDATE
        SET quantity = public.stocks.quantity + it.quantity,
            updated_at = now(),
            dealer_id = COALESCE(public.stocks.dealer_id, EXCLUDED.dealer_id);
    END IF;

    IF it.product_id IS NOT NULL THEN
      INSERT INTO public.stock_ledger (workspace_id, dealer_id, location_id, product_id,
        qty_delta, direction, source_type, source_id, reference, created_by)
      VALUES (t.workspace_id, t.from_dealer_id, t.from_location_id, it.product_id,
        -it.quantity, 'out', 'transfer', t.id, ref, auth.uid());

      INSERT INTO public.stock_ledger (workspace_id, dealer_id, location_id, product_id,
        qty_delta, direction, source_type, source_id, reference, created_by)
      VALUES (t.workspace_id, t.to_dealer_id, t.to_location_id, it.product_id,
        it.quantity, 'in', 'transfer', t.id, ref, auth.uid());
    END IF;

    IF it.vehicle_unit_id IS NOT NULL THEN
      UPDATE public.vehicle_units
        SET dealer_id = COALESCE(t.to_dealer_id, dealer_id),
            location_id = t.to_location_id,
            vehicle_status = 'Available',
            physical_status = 'Available',
            received_date = CURRENT_DATE,
            updated_at = now()
      WHERE id = it.vehicle_unit_id AND workspace_id = t.workspace_id;
    END IF;
  END LOOP;

  UPDATE public.stock_transfers
     SET status = 'received', posted_at = COALESCE(posted_at, now()), received_at = now(), received_by = auth.uid()
   WHERE id = _id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.dispatch_stock_transfer(_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  t record;
  it record;
BEGIN
  SELECT * INTO t FROM public.stock_transfers WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Transfer not found'; END IF;
  IF t.status <> 'draft' THEN RAISE EXCEPTION 'Only draft transfers can be dispatched'; END IF;
  IF t.from_dealer_id IS NULL AND t.from_location_id IS NULL THEN
    RAISE EXCEPTION 'Source dealer/branch is required';
  END IF;
  IF t.to_dealer_id IS NULL AND t.to_location_id IS NULL THEN
    RAISE EXCEPTION 'Destination dealer/branch is required';
  END IF;
  IF (t.from_dealer_id, t.from_location_id) IS NOT DISTINCT FROM (t.to_dealer_id, t.to_location_id) THEN
    RAISE EXCEPTION 'Source and destination must differ';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.stock_transfer_items WHERE transfer_id = _id) THEN
    RAISE EXCEPTION 'Add at least one vehicle before dispatching';
  END IF;

  FOR it IN SELECT * FROM public.stock_transfer_items WHERE transfer_id = _id LOOP
    IF it.vehicle_unit_id IS NOT NULL THEN
      UPDATE public.vehicle_units
        SET dealer_id = COALESCE(t.to_dealer_id, dealer_id),
            location_id = NULL,
            received_date = NULL,
            vehicle_status = 'In Transit',
            physical_status = 'In Transit',
            updated_at = now()
      WHERE id = it.vehicle_unit_id AND workspace_id = t.workspace_id;
    END IF;
  END LOOP;

  UPDATE public.stock_transfers
     SET status = 'in_transit', dispatched_at = now(), dispatched_by = auth.uid()
   WHERE id = _id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.cancel_stock_transfer(_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  t record;
  it record;
BEGIN
  SELECT * INTO t FROM public.stock_transfers WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Transfer not found'; END IF;
  IF t.status NOT IN ('draft', 'in_transit') THEN
    RAISE EXCEPTION 'Only draft or in-transit transfers can be cancelled';
  END IF;

  IF t.status = 'in_transit' THEN
    FOR it IN SELECT * FROM public.stock_transfer_items WHERE transfer_id = _id LOOP
      IF it.vehicle_unit_id IS NOT NULL THEN
        UPDATE public.vehicle_units
          SET dealer_id = COALESCE(t.from_dealer_id, dealer_id),
              location_id = t.from_location_id,
              vehicle_status = 'Available',
              physical_status = 'Available',
              updated_at = now()
        WHERE id = it.vehicle_unit_id AND workspace_id = t.workspace_id;
      END IF;
    END LOOP;
  END IF;

  UPDATE public.stock_transfers SET status = 'cancelled' WHERE id = _id;
END;
$function$;

-- >>> MIGRATION: 20260822083133_01a8f9df-f2d1-4858-887e-381f3e6b2769.sql
CREATE OR REPLACE FUNCTION public.assert_transfer_member(_ws uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.workspace_members m
     WHERE m.workspace_id = _ws AND m.user_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'Not allowed for this company';
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.assert_transfer_member(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assert_transfer_member(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.post_stock_transfer(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.dispatch_stock_transfer(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.cancel_stock_transfer(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.post_stock_transfer(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.dispatch_stock_transfer(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_stock_transfer(uuid) TO authenticated;

-- >>> MIGRATION: 20260822083218_30af3624-1e3f-4a27-9201-16ace10dfa8b.sql
CREATE OR REPLACE FUNCTION public.post_stock_transfer(_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  t record;
  it record;
  new_qty numeric;
  ref text;
BEGIN
  SELECT * INTO t FROM public.stock_transfers WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Transfer not found'; END IF;
  PERFORM public.assert_transfer_member(t.workspace_id);
  IF t.status NOT IN ('draft', 'in_transit') THEN
    RAISE EXCEPTION 'Only draft or in-transit transfers can be received';
  END IF;
  IF t.from_dealer_id IS NULL AND t.from_location_id IS NULL THEN
    RAISE EXCEPTION 'Source dealer/branch is required';
  END IF;
  IF t.to_dealer_id IS NULL AND t.to_location_id IS NULL THEN
    RAISE EXCEPTION 'Destination dealer/branch is required';
  END IF;
  IF (t.from_dealer_id, t.from_location_id) IS NOT DISTINCT FROM (t.to_dealer_id, t.to_location_id) THEN
    RAISE EXCEPTION 'Source and destination must differ';
  END IF;

  ref := COALESCE(t.number, t.id::text);

  FOR it IN SELECT * FROM public.stock_transfer_items WHERE transfer_id = _id LOOP
    IF it.vehicle_unit_id IS NULL AND it.product_id IS NOT NULL THEN
      INSERT INTO public.stocks (workspace_id, product_id, location_id, dealer_id, quantity, updated_at)
      VALUES (t.workspace_id, it.product_id, t.from_location_id, t.from_dealer_id, -it.quantity, now())
      ON CONFLICT (workspace_id, product_id, location_id) DO UPDATE
        SET quantity = public.stocks.quantity - it.quantity,
            updated_at = now(),
            dealer_id = COALESCE(public.stocks.dealer_id, EXCLUDED.dealer_id)
      RETURNING quantity INTO new_qty;
      IF new_qty < 0 THEN
        RAISE EXCEPTION 'Insufficient stock at source for product %', it.product_id;
      END IF;

      INSERT INTO public.stocks (workspace_id, product_id, location_id, dealer_id, quantity, updated_at)
      VALUES (t.workspace_id, it.product_id, t.to_location_id, t.to_dealer_id, it.quantity, now())
      ON CONFLICT (workspace_id, product_id, location_id) DO UPDATE
        SET quantity = public.stocks.quantity + it.quantity,
            updated_at = now(),
            dealer_id = COALESCE(public.stocks.dealer_id, EXCLUDED.dealer_id);
    END IF;

    IF it.product_id IS NOT NULL THEN
      INSERT INTO public.stock_ledger (workspace_id, dealer_id, location_id, product_id,
        qty_delta, direction, source_type, source_id, reference, created_by)
      VALUES (t.workspace_id, t.from_dealer_id, t.from_location_id, it.product_id,
        -it.quantity, 'out', 'transfer', t.id, ref, auth.uid());

      INSERT INTO public.stock_ledger (workspace_id, dealer_id, location_id, product_id,
        qty_delta, direction, source_type, source_id, reference, created_by)
      VALUES (t.workspace_id, t.to_dealer_id, t.to_location_id, it.product_id,
        it.quantity, 'in', 'transfer', t.id, ref, auth.uid());
    END IF;

    IF it.vehicle_unit_id IS NOT NULL THEN
      UPDATE public.vehicle_units
        SET dealer_id = COALESCE(t.to_dealer_id, dealer_id),
            location_id = t.to_location_id,
            vehicle_status = 'Available',
            physical_status = 'Available',
            received_date = CURRENT_DATE,
            updated_at = now()
      WHERE id = it.vehicle_unit_id AND workspace_id = t.workspace_id;
    END IF;
  END LOOP;

  UPDATE public.stock_transfers
     SET status = 'received', posted_at = COALESCE(posted_at, now()), received_at = now(), received_by = auth.uid()
   WHERE id = _id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.dispatch_stock_transfer(_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  t record;
  it record;
BEGIN
  SELECT * INTO t FROM public.stock_transfers WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Transfer not found'; END IF;
  PERFORM public.assert_transfer_member(t.workspace_id);
  IF t.status <> 'draft' THEN RAISE EXCEPTION 'Only draft transfers can be dispatched'; END IF;
  IF t.from_dealer_id IS NULL AND t.from_location_id IS NULL THEN
    RAISE EXCEPTION 'Source dealer/branch is required';
  END IF;
  IF t.to_dealer_id IS NULL AND t.to_location_id IS NULL THEN
    RAISE EXCEPTION 'Destination dealer/branch is required';
  END IF;
  IF (t.from_dealer_id, t.from_location_id) IS NOT DISTINCT FROM (t.to_dealer_id, t.to_location_id) THEN
    RAISE EXCEPTION 'Source and destination must differ';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.stock_transfer_items WHERE transfer_id = _id) THEN
    RAISE EXCEPTION 'Add at least one vehicle before dispatching';
  END IF;

  FOR it IN SELECT * FROM public.stock_transfer_items WHERE transfer_id = _id LOOP
    IF it.vehicle_unit_id IS NOT NULL THEN
      UPDATE public.vehicle_units
        SET dealer_id = COALESCE(t.to_dealer_id, dealer_id),
            location_id = NULL,
            received_date = NULL,
            vehicle_status = 'In Transit',
            physical_status = 'In Transit',
            updated_at = now()
      WHERE id = it.vehicle_unit_id AND workspace_id = t.workspace_id;
    END IF;
  END LOOP;

  UPDATE public.stock_transfers
     SET status = 'in_transit', dispatched_at = now(), dispatched_by = auth.uid()
   WHERE id = _id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.cancel_stock_transfer(_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  t record;
  it record;
BEGIN
  SELECT * INTO t FROM public.stock_transfers WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Transfer not found'; END IF;
  PERFORM public.assert_transfer_member(t.workspace_id);
  IF t.status NOT IN ('draft', 'in_transit') THEN
    RAISE EXCEPTION 'Only draft or in-transit transfers can be cancelled';
  END IF;

  IF t.status = 'in_transit' THEN
    FOR it IN SELECT * FROM public.stock_transfer_items WHERE transfer_id = _id LOOP
      IF it.vehicle_unit_id IS NOT NULL THEN
        UPDATE public.vehicle_units
          SET dealer_id = COALESCE(t.from_dealer_id, dealer_id),
              location_id = t.from_location_id,
              vehicle_status = 'Available',
              physical_status = 'Available',
              updated_at = now()
        WHERE id = it.vehicle_unit_id AND workspace_id = t.workspace_id;
      END IF;
    END LOOP;
  END IF;

  UPDATE public.stock_transfers SET status = 'cancelled' WHERE id = _id;
END;
$function$;

-- >>> MIGRATION: 20260822090206_b4e6b17b-6126-44a0-8e9a-123ce0124f10.sql
CREATE OR REPLACE FUNCTION public.unit_is_committed(_unit uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT CASE
    WHEN EXISTS (SELECT 1 FROM public.sales_invoices i WHERE i.vehicle_unit_id = _unit AND lower(coalesce(i.status,'')) <> 'cancelled') THEN 'invoiced'
    WHEN EXISTS (SELECT 1 FROM public.sales_allocations a WHERE a.vehicle_unit_id = _unit AND lower(coalesce(a.status,'')) <> 'cancelled') THEN 'allocated'
    ELSE NULL
  END
$$;

REVOKE ALL ON FUNCTION public.unit_is_committed(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.unit_is_committed(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.dispatch_stock_transfer(_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  t record;
  it record;
  committed text;
BEGIN
  SELECT * INTO t FROM public.stock_transfers WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Transfer not found'; END IF;
  PERFORM public.assert_transfer_member(t.workspace_id);
  IF t.status <> 'draft' THEN RAISE EXCEPTION 'Only draft transfers can be dispatched'; END IF;
  IF t.from_dealer_id IS NULL AND t.from_location_id IS NULL THEN
    RAISE EXCEPTION 'Source dealer/branch is required';
  END IF;
  IF t.to_dealer_id IS NULL AND t.to_location_id IS NULL THEN
    RAISE EXCEPTION 'Destination dealer/branch is required';
  END IF;
  IF (t.from_dealer_id, t.from_location_id) IS NOT DISTINCT FROM (t.to_dealer_id, t.to_location_id) THEN
    RAISE EXCEPTION 'Source and destination must differ';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.stock_transfer_items WHERE transfer_id = _id) THEN
    RAISE EXCEPTION 'Add at least one vehicle before dispatching';
  END IF;

  FOR it IN SELECT * FROM public.stock_transfer_items WHERE transfer_id = _id LOOP
    IF it.vehicle_unit_id IS NOT NULL THEN
      committed := public.unit_is_committed(it.vehicle_unit_id);
      IF committed = 'invoiced' THEN
        RAISE EXCEPTION 'This vehicle is already invoiced and cannot be transferred';
      END IF;
      UPDATE public.vehicle_units
        SET dealer_id = COALESCE(t.to_dealer_id, dealer_id),
            location_id = NULL,
            received_date = NULL,
            vehicle_status = CASE WHEN committed IS NULL THEN 'In Transit' ELSE vehicle_status END,
            physical_status = CASE WHEN committed IS NULL THEN 'In Transit' ELSE physical_status END,
            updated_at = now()
      WHERE id = it.vehicle_unit_id AND workspace_id = t.workspace_id;
    END IF;
  END LOOP;

  UPDATE public.stock_transfers
     SET status = 'in_transit', dispatched_at = now(), dispatched_by = auth.uid()
   WHERE id = _id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.post_stock_transfer(_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  t record;
  it record;
  new_qty numeric;
  ref text;
  committed text;
BEGIN
  SELECT * INTO t FROM public.stock_transfers WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Transfer not found'; END IF;
  PERFORM public.assert_transfer_member(t.workspace_id);
  IF t.status NOT IN ('draft', 'in_transit') THEN
    RAISE EXCEPTION 'Only draft or in-transit transfers can be received';
  END IF;
  IF t.from_dealer_id IS NULL AND t.from_location_id IS NULL THEN
    RAISE EXCEPTION 'Source dealer/branch is required';
  END IF;
  IF t.to_dealer_id IS NULL AND t.to_location_id IS NULL THEN
    RAISE EXCEPTION 'Destination dealer/branch is required';
  END IF;
  IF (t.from_dealer_id, t.from_location_id) IS NOT DISTINCT FROM (t.to_dealer_id, t.to_location_id) THEN
    RAISE EXCEPTION 'Source and destination must differ';
  END IF;

  ref := COALESCE(t.number, t.id::text);

  FOR it IN SELECT * FROM public.stock_transfer_items WHERE transfer_id = _id LOOP
    IF it.vehicle_unit_id IS NULL AND it.product_id IS NOT NULL THEN
      INSERT INTO public.stocks (workspace_id, product_id, location_id, dealer_id, quantity, updated_at)
      VALUES (t.workspace_id, it.product_id, t.from_location_id, t.from_dealer_id, -it.quantity, now())
      ON CONFLICT (workspace_id, product_id, location_id) DO UPDATE
        SET quantity = public.stocks.quantity - it.quantity,
            updated_at = now(),
            dealer_id = COALESCE(public.stocks.dealer_id, EXCLUDED.dealer_id)
      RETURNING quantity INTO new_qty;
      IF new_qty < 0 THEN
        RAISE EXCEPTION 'Insufficient stock at source for product %', it.product_id;
      END IF;

      INSERT INTO public.stocks (workspace_id, product_id, location_id, dealer_id, quantity, updated_at)
      VALUES (t.workspace_id, it.product_id, t.to_location_id, t.to_dealer_id, it.quantity, now())
      ON CONFLICT (workspace_id, product_id, location_id) DO UPDATE
        SET quantity = public.stocks.quantity + it.quantity,
            updated_at = now(),
            dealer_id = COALESCE(public.stocks.dealer_id, EXCLUDED.dealer_id);
    END IF;

    IF it.product_id IS NOT NULL THEN
      INSERT INTO public.stock_ledger (workspace_id, dealer_id, location_id, product_id,
        qty_delta, direction, source_type, source_id, reference, created_by)
      VALUES (t.workspace_id, t.from_dealer_id, t.from_location_id, it.product_id,
        -it.quantity, 'out', 'transfer', t.id, ref, auth.uid());

      INSERT INTO public.stock_ledger (workspace_id, dealer_id, location_id, product_id,
        qty_delta, direction, source_type, source_id, reference, created_by)
      VALUES (t.workspace_id, t.to_dealer_id, t.to_location_id, it.product_id,
        it.quantity, 'in', 'transfer', t.id, ref, auth.uid());
    END IF;

    IF it.vehicle_unit_id IS NOT NULL THEN
      committed := public.unit_is_committed(it.vehicle_unit_id);
      UPDATE public.vehicle_units
        SET dealer_id = COALESCE(t.to_dealer_id, dealer_id),
            location_id = t.to_location_id,
            vehicle_status = CASE WHEN committed IS NULL THEN 'Available' ELSE vehicle_status END,
            physical_status = CASE WHEN committed IS NULL THEN 'Available' ELSE physical_status END,
            received_date = CURRENT_DATE,
            updated_at = now()
      WHERE id = it.vehicle_unit_id AND workspace_id = t.workspace_id;
    END IF;
  END LOOP;

  UPDATE public.stock_transfers
     SET status = 'received', posted_at = COALESCE(posted_at, now()), received_at = now(), received_by = auth.uid()
   WHERE id = _id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.cancel_stock_transfer(_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  t record;
  it record;
  committed text;
BEGIN
  SELECT * INTO t FROM public.stock_transfers WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Transfer not found'; END IF;
  PERFORM public.assert_transfer_member(t.workspace_id);
  IF t.status NOT IN ('draft', 'in_transit') THEN
    RAISE EXCEPTION 'Only draft or in-transit transfers can be cancelled';
  END IF;

  IF t.status = 'in_transit' THEN
    FOR it IN SELECT * FROM public.stock_transfer_items WHERE transfer_id = _id LOOP
      IF it.vehicle_unit_id IS NOT NULL THEN
        committed := public.unit_is_committed(it.vehicle_unit_id);
        UPDATE public.vehicle_units
          SET dealer_id = COALESCE(t.from_dealer_id, dealer_id),
              location_id = t.from_location_id,
              vehicle_status = CASE WHEN committed IS NULL THEN 'Available' ELSE vehicle_status END,
              physical_status = CASE WHEN committed IS NULL THEN 'Available' ELSE physical_status END,
              updated_at = now()
        WHERE id = it.vehicle_unit_id AND workspace_id = t.workspace_id;
      END IF;
    END LOOP;
  END IF;

  UPDATE public.stock_transfers SET status = 'cancelled' WHERE id = _id;
END;
$function$;

-- >>> MIGRATION: 20260822090235_97e5fa6f-c3e9-4c80-b901-3b3eb24c22d3.sql
CREATE OR REPLACE FUNCTION public.unit_is_committed(_unit uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path TO 'public'
AS $$
  SELECT CASE
    WHEN EXISTS (SELECT 1 FROM public.sales_invoices i WHERE i.vehicle_unit_id = _unit AND lower(coalesce(i.status,'')) <> 'cancelled') THEN 'invoiced'
    WHEN EXISTS (SELECT 1 FROM public.sales_allocations a WHERE a.vehicle_unit_id = _unit AND lower(coalesce(a.status,'')) <> 'cancelled') THEN 'allocated'
    ELSE NULL
  END
$$;

REVOKE ALL ON FUNCTION public.unit_is_committed(uuid) FROM public, anon, authenticated;

-- >>> MIGRATION: 20260822174219_22472a9d-97e8-449d-93fe-fefa5f0f55cd.sql
CREATE TABLE public.financiers (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name text NOT NULL,
  contact_name text,
  phone text,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.hypothecations (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name text NOT NULL,
  contact_name text,
  phone text,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.financiers TO authenticated;
GRANT ALL ON public.financiers TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hypothecations TO authenticated;
GRANT ALL ON public.hypothecations TO service_role;
ALTER TABLE public.financiers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hypothecations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Workspace members read financiers" ON public.financiers FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = financiers.workspace_id AND wm.user_id = auth.uid()));
CREATE POLICY "ws members manage financiers" ON public.financiers FOR ALL TO authenticated
USING (EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = financiers.workspace_id AND m.user_id = auth.uid()))
WITH CHECK (EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = financiers.workspace_id AND m.user_id = auth.uid()));
CREATE POLICY "Workspace members read hypothecations" ON public.hypothecations FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.workspace_members wm WHERE wm.workspace_id = hypothecations.workspace_id AND wm.user_id = auth.uid()));
CREATE POLICY "ws members manage hypothecations" ON public.hypothecations FOR ALL TO authenticated
USING (EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = hypothecations.workspace_id AND m.user_id = auth.uid()))
WITH CHECK (EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = hypothecations.workspace_id AND m.user_id = auth.uid()));
CREATE UNIQUE INDEX financiers_ws_name_key ON public.financiers (workspace_id, lower(name));
CREATE UNIQUE INDEX hypothecations_ws_name_key ON public.hypothecations (workspace_id, lower(name));
CREATE TRIGGER update_financiers_updated_at BEFORE UPDATE ON public.financiers FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_hypothecations_updated_at BEFORE UPDATE ON public.hypothecations FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- >>> MIGRATION: 20260824084550_5cd68bd5-2e54-486f-ba6e-e1850931d268.sql
ALTER TABLE public.lead_enquiries
  ADD COLUMN IF NOT EXISTS dse_code text,
  ADD COLUMN IF NOT EXISTS follow_up_count integer,
  ADD COLUMN IF NOT EXISTS last_follow_up_date timestamp with time zone,
  ADD COLUMN IF NOT EXISTS next_follow_up_date timestamp with time zone,
  ADD COLUMN IF NOT EXISTS enquiry_status text,
  ADD COLUMN IF NOT EXISTS enquiry_type text,
  ADD COLUMN IF NOT EXISTS address_line1 text,
  ADD COLUMN IF NOT EXISTS address_line2 text;

ALTER TABLE public.lead_enquiry_imports
  ADD COLUMN IF NOT EXISTS source text DEFAULT 'enquiry_export';

-- >>> MIGRATION: 20260827063410_1dd07ca5-32b7-4007-b42b-ca79753459a4.sql
CREATE TABLE public.audit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL,
  table_name text NOT NULL,
  record_id uuid,
  record_number text,
  customer_name text,
  dealer_id uuid,
  location_id uuid,
  action text NOT NULL,
  changed_fields jsonb NOT NULL DEFAULT '{}'::jsonb,
  actor_user_id uuid,
  actor_label text,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.audit_events TO authenticated;
GRANT ALL ON public.audit_events TO service_role;

ALTER TABLE public.audit_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Members can read their company audit history"
ON public.audit_events FOR SELECT TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.workspace_members m
  WHERE m.workspace_id = audit_events.workspace_id AND m.user_id = auth.uid()
));

CREATE INDEX idx_audit_events_ws_created ON public.audit_events (workspace_id, created_at DESC);
CREATE INDEX idx_audit_events_record ON public.audit_events (record_id);

CREATE OR REPLACE FUNCTION public.log_audit_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  row_data jsonb;
  old_data jsonb;
  new_data jsonb;
  diff jsonb := '{}'::jsonb;
  k text;
  act text;
  label text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    row_data := to_jsonb(OLD);
    act := 'delete';
  ELSIF TG_OP = 'INSERT' THEN
    row_data := to_jsonb(NEW);
    act := 'insert';
  ELSE
    row_data := to_jsonb(NEW);
    act := 'update';
    old_data := to_jsonb(OLD);
    new_data := to_jsonb(NEW);
    FOR k IN SELECT jsonb_object_keys(new_data) LOOP
      IF k IN ('updated_at', 'created_at') THEN CONTINUE; END IF;
      IF (old_data -> k) IS DISTINCT FROM (new_data -> k) THEN
        diff := diff || jsonb_build_object(k, jsonb_build_object('from', old_data -> k, 'to', new_data -> k));
      END IF;
    END LOOP;
    IF diff = '{}'::jsonb THEN RETURN NEW; END IF;
  END IF;

  IF act = 'insert' THEN
    diff := jsonb_build_object('__row', row_data);
  ELSIF act = 'delete' THEN
    diff := jsonb_build_object('__row', row_data);
  END IF;

  SELECT COALESCE(p.full_name, e.name) INTO label
  FROM public.profiles p
  FULL JOIN public.employees e ON e.user_id = auth.uid()
  WHERE p.id = auth.uid() OR e.user_id = auth.uid()
  LIMIT 1;

  INSERT INTO public.audit_events (
    workspace_id, table_name, record_id, record_number, customer_name,
    dealer_id, location_id, action, changed_fields, actor_user_id, actor_label
  ) VALUES (
    (row_data ->> 'workspace_id')::uuid,
    TG_TABLE_NAME,
    (row_data ->> 'id')::uuid,
    row_data ->> 'number',
    row_data ->> 'customer_name',
    NULLIF(row_data ->> 'dealer_id', '')::uuid,
    NULLIF(row_data ->> 'location_id', '')::uuid,
    act,
    diff,
    auth.uid(),
    COALESCE(label, CASE WHEN auth.uid() IS NULL THEN 'System / data sync' ELSE NULL END)
  );

  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_audit_sales_invoices
AFTER INSERT OR UPDATE OR DELETE ON public.sales_invoices
FOR EACH ROW EXECUTE FUNCTION public.log_audit_event();

CREATE TRIGGER trg_audit_sales_insurances
AFTER INSERT OR UPDATE OR DELETE ON public.sales_insurances
FOR EACH ROW EXECUTE FUNCTION public.log_audit_event();

CREATE TRIGGER trg_audit_sales_registrations
AFTER INSERT OR UPDATE OR DELETE ON public.sales_registrations
FOR EACH ROW EXECUTE FUNCTION public.log_audit_event();

-- >>> MIGRATION: 20260827063434_552a34c6-b575-440e-9a0e-5828d4ea59c8.sql
REVOKE EXECUTE ON FUNCTION public.log_audit_event() FROM PUBLIC, anon, authenticated;

-- >>> MIGRATION: 20260827070146_21e4faa3-801e-4550-a0c2-70aa2c5dc043.sql
CREATE OR REPLACE FUNCTION public.log_audit_event()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  row_data jsonb;
  old_data jsonb;
  new_data jsonb;
  diff jsonb := '{}'::jsonb;
  k text;
  act text;
  label text;
  actor_email text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    row_data := to_jsonb(OLD);
    act := 'delete';
  ELSIF TG_OP = 'INSERT' THEN
    row_data := to_jsonb(NEW);
    act := 'insert';
  ELSE
    row_data := to_jsonb(NEW);
    act := 'update';
    old_data := to_jsonb(OLD);
    new_data := to_jsonb(NEW);
    FOR k IN SELECT jsonb_object_keys(new_data) LOOP
      IF k IN ('updated_at', 'created_at') THEN CONTINUE; END IF;
      IF (old_data -> k) IS DISTINCT FROM (new_data -> k) THEN
        diff := diff || jsonb_build_object(k, jsonb_build_object('from', old_data -> k, 'to', new_data -> k));
      END IF;
    END LOOP;
    IF diff = '{}'::jsonb THEN RETURN NEW; END IF;
  END IF;

  IF act IN ('insert', 'delete') THEN
    diff := jsonb_build_object('__row', row_data);
  END IF;

  SELECT p.full_name INTO label FROM public.profiles p WHERE p.id = auth.uid();

  IF label IS NULL AND auth.uid() IS NOT NULL THEN
    SELECT u.email INTO actor_email FROM auth.users u WHERE u.id = auth.uid();
    IF actor_email IS NOT NULL THEN
      SELECT e.name INTO label
      FROM public.employees e
      WHERE lower(e.email) = lower(actor_email)
      LIMIT 1;
    END IF;
  END IF;

  INSERT INTO public.audit_events (
    workspace_id, table_name, record_id, record_number, customer_name,
    dealer_id, location_id, action, changed_fields, actor_user_id, actor_label
  ) VALUES (
    (row_data ->> 'workspace_id')::uuid,
    TG_TABLE_NAME,
    (row_data ->> 'id')::uuid,
    row_data ->> 'number',
    row_data ->> 'customer_name',
    NULLIF(row_data ->> 'dealer_id', '')::uuid,
    NULLIF(row_data ->> 'location_id', '')::uuid,
    act,
    diff,
    auth.uid(),
    COALESCE(label, CASE WHEN auth.uid() IS NULL THEN 'System / data sync' ELSE NULL END)
  );

  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$function$;

-- >>> MIGRATION: 20260827072114_bdf780aa-c4ae-4166-8397-42e10a3aeeda.sql
DROP TRIGGER IF EXISTS trg_audit_sales_invoices ON public.sales_invoices;
DROP TRIGGER IF EXISTS trg_audit_sales_insurances ON public.sales_insurances;
DROP TRIGGER IF EXISTS trg_audit_sales_registrations ON public.sales_registrations;

CREATE TRIGGER trg_audit_sales_invoices AFTER UPDATE OR DELETE ON public.sales_invoices FOR EACH ROW EXECUTE FUNCTION public.log_audit_event();
CREATE TRIGGER trg_audit_sales_insurances AFTER UPDATE OR DELETE ON public.sales_insurances FOR EACH ROW EXECUTE FUNCTION public.log_audit_event();
CREATE TRIGGER trg_audit_sales_registrations AFTER UPDATE OR DELETE ON public.sales_registrations FOR EACH ROW EXECUTE FUNCTION public.log_audit_event();

-- >>> MIGRATION: 20260828063141_c1088c28-c9b5-46f6-bd9b-0d125ac60c1a.sql
REVOKE EXECUTE ON FUNCTION public.assert_transfer_member(uuid) FROM authenticated, anon, public;

-- >>> MIGRATION: 20260904082153_7fb8ebbf-0d42-430c-b0d2-0c2321f79f13.sql
CREATE TRIGGER trg_audit_vehicle_units
AFTER UPDATE OF hmsi_load_ref, location_id, dealer_id, vehicle_status, physical_status, received_date, dispatch_date
ON public.vehicle_units
FOR EACH ROW EXECUTE FUNCTION public.log_audit_event();

-- >>> MIGRATION: 20260904171845_99aae594-bf8a-4ef5-96b8-1ad6c6a2aee1.sql
CREATE OR REPLACE FUNCTION public.import_supplier_vehicle_units(_workspace_id uuid, _dealer_id uuid, _location_id uuid, _number text, _supplier text, _file_name text, _items jsonb, _units jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
DECLARE
  caller_role public.app_role;
  purchase_id uuid;
  unit_count integer;
  item_count integer;
  transit_count integer;
  invalid_frame text;
BEGIN
  SELECT wm.role INTO caller_role
  FROM public.workspace_members wm
  WHERE wm.workspace_id = _workspace_id AND wm.user_id = auth.uid();

  IF caller_role IS NULL THEN
    RAISE EXCEPTION 'You are not a member of this company';
  END IF;

  IF caller_role <> 'admin'::public.app_role AND NOT EXISTS (
    SELECT 1 FROM public.role_permissions rp
    WHERE rp.workspace_id = _workspace_id
      AND rp.role = caller_role
      AND rp.permission_key IN ('purchases.transit.upload', 'purchases.data.manage')
      AND rp.allowed = true
  ) THEN
    RAISE EXCEPTION 'You do not have permission to import stock units';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.locations l
    WHERE l.id = _dealer_id AND l.workspace_id = _workspace_id AND l.kind = 'dealer'
  ) THEN
    RAISE EXCEPTION 'The selected dealer is invalid';
  END IF;

  IF _location_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.locations l
    WHERE l.id = _location_id AND l.workspace_id = _workspace_id
      AND l.kind = 'branch' AND l.parent_id = _dealer_id
  ) THEN
    RAISE EXCEPTION 'The selected branch does not belong to this dealer';
  END IF;

  IF jsonb_typeof(_units) IS DISTINCT FROM 'array' OR jsonb_array_length(_units) = 0 THEN
    RAISE EXCEPTION 'No importable vehicle units were supplied';
  END IF;

  SELECT u->>'frame_number' INTO invalid_frame
  FROM jsonb_array_elements(_units) u
  WHERE nullif(btrim(u->>'frame_number'), '') IS NULL
     OR nullif(btrim(u->>'engine_number'), '') IS NULL
     OR nullif(u->>'product_id', '') IS NULL
     OR nullif(u->>'vehicle_model_id', '') IS NULL
     OR nullif(u->>'vehicle_variant_id', '') IS NULL
     OR nullif(u->>'colour_id', '') IS NULL
  LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION 'Frame % needs frame, engine, product, model, variant and colour links', coalesce(nullif(invalid_frame, ''), '(blank)');
  END IF;

  IF EXISTS (
    SELECT 1 FROM (
      SELECT lower(btrim(u->>'frame_number')) AS value
      FROM jsonb_array_elements(_units) u
      GROUP BY lower(btrim(u->>'frame_number')) HAVING count(*) > 1
    ) duplicates
  ) THEN
    RAISE EXCEPTION 'The selected rows contain duplicate frame numbers';
  END IF;

  IF EXISTS (
    SELECT 1 FROM (
      SELECT lower(btrim(u->>'engine_number')) AS value
      FROM jsonb_array_elements(_units) u
      GROUP BY lower(btrim(u->>'engine_number')) HAVING count(*) > 1
    ) duplicates
  ) THEN
    RAISE EXCEPTION 'The selected rows contain duplicate engine numbers';
  END IF;

  SELECT u->>'frame_number' INTO invalid_frame
  FROM jsonb_array_elements(_units) u
  JOIN public.vehicle_units vu ON vu.workspace_id = _workspace_id
    AND lower(btrim(vu.frame_number)) = lower(btrim(u->>'frame_number'))
  LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION 'Frame % already exists; refresh the preview and retry', invalid_frame;
  END IF;

  SELECT u->>'frame_number' INTO invalid_frame
  FROM jsonb_array_elements(_units) u
  JOIN public.vehicle_units vu ON vu.workspace_id = _workspace_id
    AND lower(btrim(vu.engine_number)) = lower(btrim(u->>'engine_number'))
  LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION 'The engine for frame % already belongs to another unit', invalid_frame;
  END IF;

  SELECT u->>'frame_number' INTO invalid_frame
  FROM jsonb_array_elements(_units) u
  LEFT JOIN public.products p ON p.id = (u->>'product_id')::uuid
    AND p.workspace_id = _workspace_id AND p.active = true
  LEFT JOIN public.vehicle_models vm ON vm.id = (u->>'vehicle_model_id')::uuid
    AND vm.workspace_id = _workspace_id
  LEFT JOIN public.vehicle_variants vv ON vv.id = (u->>'vehicle_variant_id')::uuid
    AND vv.workspace_id = _workspace_id
  LEFT JOIN public.colours c ON c.id = (u->>'colour_id')::uuid
    AND c.workspace_id = _workspace_id
  WHERE p.id IS NULL OR vm.id IS NULL OR vv.id IS NULL OR c.id IS NULL
  LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION 'Frame % has missing or invalid product links', invalid_frame;
  END IF;

  SELECT u->>'frame_number' INTO invalid_frame
  FROM jsonb_array_elements(_units) u
  LEFT JOIN public.locations l ON l.id = nullif(u->>'location_id', '')::uuid
    AND l.workspace_id = _workspace_id AND l.kind = 'branch' AND l.parent_id = _dealer_id
  WHERE nullif(u->>'location_id', '') IS NOT NULL AND l.id IS NULL
  LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION 'Frame % has a branch that does not belong to the selected dealer', invalid_frame;
  END IF;

  INSERT INTO public.purchases (
    workspace_id, dealer_id, location_id, number, reference, supplier,
    date, status, notes, created_by
  ) VALUES (
    _workspace_id, _dealer_id, _location_id, _number, _number,
    coalesce(nullif(btrim(_supplier), ''), 'HMSI'), current_date, 'draft',
    'Imported from supplier file: ' || coalesce(_file_name, ''), auth.uid()
  ) RETURNING id INTO purchase_id;

  INSERT INTO public.purchase_items (
    purchase_id, workspace_id, product_id, vehicle_model_id,
    vehicle_variant_id, colour_id, quantity
  )
  SELECT purchase_id, _workspace_id,
    (i->>'product_id')::uuid, (i->>'vehicle_model_id')::uuid,
    (i->>'vehicle_variant_id')::uuid, (i->>'colour_id')::uuid,
    (i->>'quantity')::numeric
  FROM jsonb_array_elements(_items) i;
  GET DIAGNOSTICS item_count = ROW_COUNT;

  INSERT INTO public.vehicle_units
  SELECT (jsonb_populate_record(
    NULL::public.vehicle_units,
    (u - 'id' - 'workspace_id' - 'dealer_id' - 'purchase_id' - 'created_at' - 'updated_at')
    || jsonb_build_object(
      'id', gen_random_uuid(),
      'workspace_id', _workspace_id,
      'dealer_id', _dealer_id,
      'location_id', CASE
        WHEN lower(coalesce(u->>'vehicle_status', '')) LIKE '%transit%' OR nullif(u->>'location_id', '') IS NULL THEN NULL
        ELSE (u->>'location_id')::uuid
      END,
      'purchase_id', purchase_id,
      'vehicle_status', CASE
        WHEN lower(coalesce(u->>'vehicle_status', '')) LIKE '%transit%' OR nullif(u->>'location_id', '') IS NULL THEN 'In Transit'
        ELSE 'Available'
      END,
      'physical_status', CASE
        WHEN lower(coalesce(u->>'vehicle_status', '')) LIKE '%transit%' OR nullif(u->>'location_id', '') IS NULL THEN 'In Transit'
        ELSE 'Available'
      END,
      'received_date', CASE
        WHEN lower(coalesce(u->>'vehicle_status', '')) LIKE '%transit%' OR nullif(u->>'location_id', '') IS NULL THEN NULL
        ELSE coalesce(nullif(u->>'received_date', '')::date, current_date)
      END,
      'created_at', now(),
      'updated_at', now()
    )
  )).*
  FROM jsonb_array_elements(_units) u;
  GET DIAGNOSTICS unit_count = ROW_COUNT;

  SELECT count(*) INTO transit_count
  FROM jsonb_array_elements(_units) u
  WHERE lower(coalesce(u->>'vehicle_status', '')) LIKE '%transit%'
     OR nullif(u->>'location_id', '') IS NULL;

  RETURN jsonb_build_object(
    'purchaseId', purchase_id,
    'number', _number,
    'units', unit_count,
    'items', item_count,
    'inTransit', transit_count
  );
END;
$function$;

-- >>> MIGRATION: 20260904183713_bf117b1d-4bf4-430a-9024-3e8d912b1f59.sql
CREATE OR REPLACE FUNCTION public.validate_vehicle_unit_workspace_links()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.dealer_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.locations l
    WHERE l.id = NEW.dealer_id AND l.workspace_id = NEW.workspace_id
  ) THEN
    RAISE EXCEPTION 'Vehicle unit dealer must belong to the same workspace';
  END IF;

  IF NEW.location_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.locations l
    WHERE l.id = NEW.location_id AND l.workspace_id = NEW.workspace_id
  ) THEN
    RAISE EXCEPTION 'Vehicle unit location must belong to the same workspace';
  END IF;

  IF NEW.product_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.products p
    WHERE p.id = NEW.product_id AND p.workspace_id = NEW.workspace_id
  ) THEN
    RAISE EXCEPTION 'Vehicle unit product must belong to the same workspace';
  END IF;

  IF NEW.vehicle_model_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.vehicle_models m
    WHERE m.id = NEW.vehicle_model_id AND m.workspace_id = NEW.workspace_id
  ) THEN
    RAISE EXCEPTION 'Vehicle unit model must belong to the same workspace';
  END IF;

  IF NEW.vehicle_variant_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.vehicle_variants v
    WHERE v.id = NEW.vehicle_variant_id AND v.workspace_id = NEW.workspace_id
  ) THEN
    RAISE EXCEPTION 'Vehicle unit variant must belong to the same workspace';
  END IF;

  IF NEW.colour_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.colours c
    WHERE c.id = NEW.colour_id AND c.workspace_id = NEW.workspace_id
  ) THEN
    RAISE EXCEPTION 'Vehicle unit colour must belong to the same workspace';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.validate_vehicle_unit_workspace_links() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.validate_vehicle_unit_workspace_links() TO service_role;

DROP TRIGGER IF EXISTS trg_validate_vehicle_unit_workspace_links ON public.vehicle_units;
CREATE TRIGGER trg_validate_vehicle_unit_workspace_links
BEFORE INSERT OR UPDATE OF workspace_id, dealer_id, location_id, product_id, vehicle_model_id, vehicle_variant_id, colour_id
ON public.vehicle_units
FOR EACH ROW EXECUTE FUNCTION public.validate_vehicle_unit_workspace_links();

-- >>> MIGRATION: 20260909133915_2062f4a8-77e4-4317-a222-4d41b0d58ead.sql
DROP INDEX IF EXISTS public.sales_allocations_unit_active_uidx;
CREATE UNIQUE INDEX sales_allocations_unit_active_uidx
  ON public.sales_allocations (vehicle_unit_id)
  WHERE (status NOT IN ('cancelled','canceled','void','voided') AND vehicle_unit_id IS NOT NULL);

-- >>> MIGRATION: 20260922100148_0d07762b-0e7e-4bfb-b268-8a56006aa65b.sql
ALTER TABLE public.sales_bookings ADD COLUMN IF NOT EXISTS archived_at timestamptz;
ALTER TABLE public.sales_allocations ADD COLUMN IF NOT EXISTS archived_at timestamptz;
ALTER TABLE public.sales_invoices ADD COLUMN IF NOT EXISTS archived_at timestamptz;
ALTER TABLE public.sales_insurances ADD COLUMN IF NOT EXISTS archived_at timestamptz;
ALTER TABLE public.sales_registrations ADD COLUMN IF NOT EXISTS archived_at timestamptz;
ALTER TABLE public.vehicle_units ADD COLUMN IF NOT EXISTS archived_at timestamptz;

CREATE INDEX IF NOT EXISTS sales_bookings_archive_idx ON public.sales_bookings(workspace_id, archived_at);
CREATE INDEX IF NOT EXISTS sales_allocations_archive_idx ON public.sales_allocations(workspace_id, archived_at);
CREATE INDEX IF NOT EXISTS sales_invoices_archive_idx ON public.sales_invoices(workspace_id, archived_at);
CREATE INDEX IF NOT EXISTS sales_insurances_archive_idx ON public.sales_insurances(workspace_id, archived_at);
CREATE INDEX IF NOT EXISTS sales_registrations_archive_idx ON public.sales_registrations(workspace_id, archived_at);
CREATE INDEX IF NOT EXISTS vehicle_units_archive_idx ON public.vehicle_units(workspace_id, archived_at);

CREATE OR REPLACE FUNCTION public.archive_completed_sales(_workspace_id uuid DEFAULT NULL)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  cutoff date := date_trunc('month', timezone('Asia/Kolkata', now()))::date;
  archived_on timestamptz := now();
  archived_count integer := 0;
BEGIN
  CREATE TEMP TABLE IF NOT EXISTS archive_invoice_ids(id uuid primary key) ON COMMIT DROP;
  TRUNCATE archive_invoice_ids;

  INSERT INTO archive_invoice_ids(id)
  SELECT DISTINCT i.id
  FROM public.sales_invoices i
  JOIN public.sales_registrations r ON r.invoice_id = i.id
  JOIN public.vehicle_units u ON u.id = i.vehicle_unit_id
  WHERE (_workspace_id IS NULL OR i.workspace_id = _workspace_id)
    AND i.archived_at IS NULL
    AND r.archived_at IS NULL
    AND r.registration_date < cutoff
    AND lower(btrim(coalesce(r.status, ''))) = 'registered'
    AND lower(btrim(coalesce(i.status, ''))) NOT IN ('cancelled','canceled','void','voided','draft')
    AND lower(btrim(coalesce(u.vehicle_status, ''))) = 'sold';

  GET DIAGNOSTICS archived_count = ROW_COUNT;

  UPDATE public.sales_registrations r
     SET archived_at = archived_on
   WHERE r.invoice_id IN (SELECT id FROM archive_invoice_ids);

  UPDATE public.sales_insurances s
     SET archived_at = archived_on
   WHERE s.invoice_id IN (SELECT id FROM archive_invoice_ids)
     AND lower(btrim(coalesce(s.status, ''))) NOT IN ('cancelled','canceled','void','voided');

  UPDATE public.sales_invoices i
     SET archived_at = archived_on
   WHERE i.id IN (SELECT id FROM archive_invoice_ids);

  UPDATE public.sales_allocations a
     SET archived_at = archived_on
   WHERE a.id IN (
     SELECT i.allocation_id FROM public.sales_invoices i
     WHERE i.id IN (SELECT id FROM archive_invoice_ids) AND i.allocation_id IS NOT NULL
     UNION
     SELECT a2.id FROM public.sales_allocations a2
     JOIN public.sales_invoices i2 ON i2.vehicle_unit_id = a2.vehicle_unit_id
     WHERE i2.id IN (SELECT id FROM archive_invoice_ids)
       AND lower(btrim(coalesce(a2.status, ''))) = 'invoiced'
   );

  UPDATE public.sales_bookings b
     SET archived_at = archived_on
   WHERE b.id IN (
     SELECT i.booking_id FROM public.sales_invoices i
     WHERE i.id IN (SELECT id FROM archive_invoice_ids) AND i.booking_id IS NOT NULL
     UNION
     SELECT a.booking_id FROM public.sales_allocations a
     JOIN public.sales_invoices i ON i.vehicle_unit_id = a.vehicle_unit_id
     WHERE i.id IN (SELECT id FROM archive_invoice_ids) AND a.booking_id IS NOT NULL
     UNION
     SELECT b2.id FROM public.sales_bookings b2
     JOIN public.sales_invoices i2 ON i2.vehicle_unit_id = b2.vehicle_unit_id
     WHERE i2.id IN (SELECT id FROM archive_invoice_ids)
       AND lower(btrim(coalesce(b2.status, ''))) = 'converted'
   );

  UPDATE public.vehicle_units u
     SET archived_at = archived_on
   WHERE u.id IN (
     SELECT i.vehicle_unit_id FROM public.sales_invoices i
     WHERE i.id IN (SELECT id FROM archive_invoice_ids) AND i.vehicle_unit_id IS NOT NULL
   );

  RETURN archived_count;
END;
$$;

REVOKE ALL ON FUNCTION public.archive_completed_sales(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.archive_completed_sales(uuid) TO service_role;

INSERT INTO public.role_permissions(workspace_id, role, permission_key, allowed)
SELECT w.id, r.role, 'sales.archive.view', r.role IN ('admin','senior_manager','general_manager')
FROM public.workspaces w
CROSS JOIN (VALUES ('admin'::public.app_role),('senior_manager'::public.app_role),('general_manager'::public.app_role),('manager'::public.app_role),('executive'::public.app_role),('officer'::public.app_role),('staff'::public.app_role)) r(role)
ON CONFLICT (workspace_id, role, permission_key) DO UPDATE SET allowed = EXCLUDED.allowed;

SELECT public.archive_completed_sales(NULL);

CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'archive-completed-sales-monthly') THEN
    PERFORM cron.unschedule((SELECT jobid FROM cron.job WHERE jobname = 'archive-completed-sales-monthly' LIMIT 1));
  END IF;
  PERFORM cron.schedule(
    'archive-completed-sales-monthly',
    '35 18 1 * *',
    'SELECT public.archive_completed_sales(NULL);'
  );
END;
$$;

-- >>> MIGRATION: 20260922100222_13dd1573-6ce6-48ba-9d22-d7cd835e3f29.sql
REVOKE EXECUTE ON FUNCTION public.archive_completed_sales(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.archive_completed_sales(uuid) TO service_role;

-- >>> MIGRATION: 20260923075444_88283084-37c1-4102-bdb1-59a7e63448c5.sql
CREATE TABLE public.operational_locations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name text NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.operational_locations TO authenticated;
GRANT ALL ON public.operational_locations TO service_role;

ALTER TABLE public.operational_locations ENABLE ROW LEVEL SECURITY;

CREATE POLICY operational_locations_select ON public.operational_locations FOR SELECT TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY operational_locations_insert ON public.operational_locations FOR INSERT TO authenticated WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY operational_locations_update ON public.operational_locations FOR UPDATE TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY operational_locations_delete ON public.operational_locations FOR DELETE TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id));

CREATE UNIQUE INDEX operational_locations_ws_name_uidx ON public.operational_locations (workspace_id, lower(name));
CREATE INDEX operational_locations_ws_idx ON public.operational_locations (workspace_id, sort_order);

CREATE TRIGGER update_operational_locations_updated_at
BEFORE UPDATE ON public.operational_locations
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

INSERT INTO public.operational_locations (workspace_id, name, sort_order)
SELECT w.id, v.name, v.ord
FROM public.workspaces w
CROSS JOIN (VALUES
  ('Showroom Display', 1),
  ('Showroom Outside', 2),
  ('Showroom Test Drive', 3),
  ('PDI Damage', 4),
  ('BigWing', 5),
  ('Demo Van', 6)
) AS v(name, ord)
ON CONFLICT DO NOTHING;

-- >>> MIGRATION: 20260923171217_e3ae91a3-1f7b-4a9e-84a5-f86a0dcb801f.sql
create index if not exists sales_invoices_ws_date_idx on public.sales_invoices (workspace_id, invoice_date);
create index if not exists sales_bookings_ws_date_idx on public.sales_bookings (workspace_id, booking_date);
create index if not exists sales_allocations_ws_date_idx on public.sales_allocations (workspace_id, allocation_date);
create index if not exists sales_insurances_ws_date_idx on public.sales_insurances (workspace_id, insurance_date);
create index if not exists sales_registrations_ws_date_idx on public.sales_registrations (workspace_id, registration_date);
create index if not exists vehicle_units_ws_status_idx on public.vehicle_units (workspace_id, vehicle_status);
create index if not exists lead_enquiries_ws_date_idx on public.lead_enquiries (workspace_id, enquiry_date);

-- >>> MIGRATION: 20260923235507_c1f7159f-38b5-4065-8cf8-a95987d61d05.sql
ALTER TABLE public.sales_bookings
  ADD COLUMN expected_delivery_date date;

ALTER TABLE public.sales_allocations
  ADD COLUMN customer_engagement text;

ALTER TABLE public.sales_allocations
  ADD CONSTRAINT sales_allocations_customer_engagement_check
  CHECK (customer_engagement IS NULL OR customer_engagement IN ('fixed', 'open'));

-- >>> MIGRATION: 20260924003142_dc4e1ff1-1c01-4dfb-9120-4f3a03222342.sql
DELETE FROM public.role_permissions WHERE permission_key IN ('sales.leads.view','sales.leads.manage','sales.leads.delete','sales.leads.convert');

INSERT INTO public.role_permissions (workspace_id, role, permission_key, allowed)
SELECT w.id, r.role::app_role, k.key, true
FROM public.workspaces w
CROSS JOIN (VALUES ('senior_manager'),('general_manager'),('manager'),('executive'),('officer'),('staff')) r(role)
CROSS JOIN (VALUES ('dashboard.self'),('uploads.view'),('sales.archive.view'),('stocks.current.manage')) k(key)
WHERE (k.key='dashboard.self' AND r.role IN ('executive','officer','staff'))
   OR (k.key='uploads.view' AND r.role IN ('senior_manager','general_manager','manager'))
   OR (k.key='sales.archive.view' AND r.role IN ('senior_manager','general_manager','manager'))
   OR (k.key='stocks.current.manage' AND r.role IN ('senior_manager','general_manager','manager'))
ON CONFLICT (workspace_id, role, permission_key) DO NOTHING;

-- Existing roles with delete switches previously ignored: keep current behaviour (admin-only) for bookings/invoices by leaving grants as stored.

CREATE OR REPLACE FUNCTION public.seed_new_permission_defaults()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.role_permissions (workspace_id, role, permission_key, allowed)
  SELECT NEW.id, r.role::app_role, k.key, true
  FROM (VALUES ('senior_manager'),('general_manager'),('manager'),('executive'),('officer'),('staff')) r(role)
  CROSS JOIN (VALUES ('dashboard.self'),('uploads.view'),('sales.archive.view'),('stocks.current.manage')) k(key)
  WHERE (k.key='dashboard.self' AND r.role IN ('executive','officer','staff'))
     OR (k.key<>'dashboard.self' AND r.role IN ('senior_manager','general_manager','manager'))
  ON CONFLICT (workspace_id, role, permission_key) DO NOTHING;
  DELETE FROM public.role_permissions WHERE workspace_id = NEW.id AND permission_key LIKE 'sales.leads.%';
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.seed_new_permission_defaults() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS zz_seed_new_permission_defaults ON public.workspaces;
CREATE TRIGGER zz_seed_new_permission_defaults AFTER INSERT ON public.workspaces
FOR EACH ROW EXECUTE FUNCTION public.seed_new_permission_defaults();

-- >>> MIGRATION: 20260924005345_d8526001-afdb-48a0-aba9-93085159d3c6.sql
ALTER TABLE public.vehicle_models ADD COLUMN IF NOT EXISTS image_url text, ADD COLUMN IF NOT EXISTS description text;

CREATE TABLE public.product_usps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  vehicle_model_id uuid NOT NULL REFERENCES public.vehicle_models(id) ON DELETE CASCADE,
  title text NOT NULL,
  detail text,
  sort_order int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.product_usps TO authenticated;
GRANT ALL ON public.product_usps TO service_role;
ALTER TABLE public.product_usps ENABLE ROW LEVEL SECURITY;
CREATE POLICY usps_select ON public.product_usps FOR SELECT TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY usps_write ON public.product_usps FOR ALL TO authenticated
  USING (private.is_workspace_admin(auth.uid(), workspace_id) OR private.has_permission(auth.uid(), workspace_id, 'products.usp.manage'))
  WITH CHECK (private.is_workspace_admin(auth.uid(), workspace_id) OR private.has_permission(auth.uid(), workspace_id, 'products.usp.manage'));
CREATE TRIGGER product_usps_updated BEFORE UPDATE ON public.product_usps FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE INDEX ON public.product_usps (workspace_id, vehicle_model_id, sort_order);

CREATE TABLE public.product_offers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  title text NOT NULL,
  model_ids uuid[] NOT NULL DEFAULT '{}',
  discount_amount numeric NOT NULL DEFAULT 0,
  start_date date NOT NULL,
  end_date date NOT NULL,
  notes text,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (end_date >= start_date)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.product_offers TO authenticated;
GRANT ALL ON public.product_offers TO service_role;
ALTER TABLE public.product_offers ENABLE ROW LEVEL SECURITY;
CREATE POLICY offers_select ON public.product_offers FOR SELECT TO authenticated USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY offers_write ON public.product_offers FOR ALL TO authenticated
  USING (private.is_workspace_admin(auth.uid(), workspace_id) OR private.has_permission(auth.uid(), workspace_id, 'products.offers.manage'))
  WITH CHECK (private.is_workspace_admin(auth.uid(), workspace_id) OR private.has_permission(auth.uid(), workspace_id, 'products.offers.manage'));
CREATE TRIGGER product_offers_updated BEFORE UPDATE ON public.product_offers FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- default view switches for all existing roles
INSERT INTO public.role_permissions (workspace_id, role, permission_key, allowed)
SELECT w.id, r.role::app_role, k.key, true
FROM public.workspaces w
CROSS JOIN (VALUES ('senior_manager'),('general_manager'),('manager'),('executive'),('officer'),('staff')) r(role)
CROSS JOIN (VALUES ('products.catalogue.view'),('products.usp.view'),('products.offers.view')) k(key)
ON CONFLICT (workspace_id, role, permission_key) DO NOTHING;

-- >>> MIGRATION: 20260924013137_61c023df-bd81-402f-84d3-3f5eb17b12e8.sql
ALTER TABLE public.load_plans
  ADD COLUMN IF NOT EXISTS plan_group text,
  ADD COLUMN IF NOT EXISTS source_file text;

ALTER TABLE public.load_plan_items
  ADD COLUMN IF NOT EXISTS option_code text,
  ADD COLUMN IF NOT EXISTS model_name text,
  ADD COLUMN IF NOT EXISTS variant_name text,
  ADD COLUMN IF NOT EXISTS colour_name text;

CREATE INDEX IF NOT EXISTS load_plans_ws_planned_date_idx
  ON public.load_plans (workspace_id, planned_date DESC);

CREATE INDEX IF NOT EXISTS load_plan_items_ws_model_idx
  ON public.load_plan_items (workspace_id, vehicle_model_id, colour_id);

-- >>> MIGRATION: 20260924014530_240dffa0-c227-446d-9117-e1e00da32e53.sql
ALTER TABLE public.load_plans DROP CONSTRAINT IF EXISTS load_plans_status_check;

ALTER TABLE public.load_plans
  ADD CONSTRAINT load_plans_status_check CHECK (
    status = ANY (ARRAY['draft','submitted','approved','rejected','planned','dispatched','received','cancelled'])
  );

-- >>> MIGRATION: 20260924020948_ca6c4c09-5962-4f48-8d70-7262767bb92a.sql
ALTER TABLE public.load_plans DROP CONSTRAINT load_plans_workspace_id_number_key;
ALTER TABLE public.load_plans ADD CONSTRAINT load_plans_ws_dealer_number_key UNIQUE (workspace_id, dealer_id, number);

-- >>> MIGRATION: 20260924022427_f49fb789-5d3d-4a30-acfc-6b3c61c07562.sql
ALTER TABLE public.load_plans DROP CONSTRAINT IF EXISTS load_plans_status_check;
ALTER TABLE public.load_plans ADD CONSTRAINT load_plans_status_check CHECK (status = ANY (ARRAY['draft','submitted','approved','rejected','planned','part_dispatched','dispatched','received','cancelled']));

CREATE OR REPLACE FUNCTION public.purge_old_load_plans() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n integer; cutoff date := date_trunc('month', (now() at time zone 'Asia/Kolkata'))::date;
BEGIN
  DELETE FROM public.load_plan_items WHERE load_plan_id IN (SELECT id FROM public.load_plans WHERE planned_date < cutoff);
  DELETE FROM public.load_plans WHERE planned_date < cutoff;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE EXECUTE ON FUNCTION public.purge_old_load_plans() FROM public, anon, authenticated;

CREATE EXTENSION IF NOT EXISTS pg_cron;
SELECT cron.schedule('purge-old-load-plans', '40 18 * * *', $$SELECT public.purge_old_load_plans()$$);

-- >>> MIGRATION: 20260924043841_a57975d7-9310-448d-b659-813af7e3a08f.sql
CREATE OR REPLACE FUNCTION private.scope_level(_ws uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT CASE
    WHEN private.is_platform_admin(auth.uid()) THEN 'all'
    ELSE (SELECT CASE
      WHEN wm.role IN ('admin','senior_manager','platform_admin') THEN 'all'
      WHEN wm.role IN ('general_manager','manager') THEN
        CASE WHEN (SELECT e.dealer_id FROM public.employees e JOIN auth.users u ON lower(u.email)=lower(e.email)
                   WHERE u.id=auth.uid() AND e.workspace_id=_ws LIMIT 1) IS NULL THEN 'all' ELSE 'dealer' END
      ELSE 'own' END
      FROM public.workspace_members wm WHERE wm.user_id=auth.uid() AND wm.workspace_id=_ws LIMIT 1)
  END
$$;

CREATE OR REPLACE FUNCTION private.my_employee(_ws uuid) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT e.id FROM public.employees e JOIN auth.users u ON lower(u.email)=lower(e.email)
  WHERE u.id=auth.uid() AND e.workspace_id=_ws LIMIT 1
$$;

CREATE OR REPLACE FUNCTION private.my_dealer(_ws uuid) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT e.dealer_id FROM public.employees e JOIN auth.users u ON lower(u.email)=lower(e.email)
  WHERE u.id=auth.uid() AND e.workspace_id=_ws LIMIT 1
$$;

CREATE OR REPLACE FUNCTION private.dealer_ok(_ws uuid, _dealer uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT _dealer IS NULL OR _dealer = private.my_dealer(_ws) OR private.my_dealer(_ws) IS NULL
$$;

CREATE OR REPLACE FUNCTION private.booking_owned(_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT _id IS NOT NULL AND EXISTS (SELECT 1 FROM public.sales_bookings b WHERE b.id=_id
    AND ((b.booked_by_employee_id IS NOT NULL AND b.booked_by_employee_id = private.my_employee(b.workspace_id))
      OR (b.booked_by_employee_id IS NULL AND private.dealer_ok(b.workspace_id, b.dealer_id))))
$$;

CREATE OR REPLACE FUNCTION private.allocation_owned(_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT _id IS NOT NULL AND EXISTS (SELECT 1 FROM public.sales_allocations a WHERE a.id=_id
    AND ((a.booked_by_employee_id IS NOT NULL AND a.booked_by_employee_id = private.my_employee(a.workspace_id))
      OR private.booking_owned(a.booking_id)
      OR (a.booked_by_employee_id IS NULL AND a.booking_id IS NULL AND a.created_by = auth.uid())))
$$;

CREATE OR REPLACE FUNCTION private.invoice_owned(_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT _id IS NOT NULL AND EXISTS (SELECT 1 FROM public.sales_invoices i WHERE i.id=_id
    AND ((i.booked_by_employee_id IS NOT NULL AND i.booked_by_employee_id = private.my_employee(i.workspace_id))
      OR private.booking_owned(i.booking_id)
      OR private.allocation_owned(i.allocation_id)))
$$;

CREATE OR REPLACE FUNCTION private.sale_visible(_ws uuid, _dealer uuid, _owner uuid, _linked boolean) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT CASE private.scope_level(_ws)
    WHEN 'all' THEN true
    WHEN 'dealer' THEN private.dealer_ok(_ws, _dealer)
    WHEN 'own' THEN (_owner IS NOT NULL AND _owner = private.my_employee(_ws)) OR coalesce(_linked,false)
    ELSE false END
$$;

-- bookings
DROP POLICY IF EXISTS "ws members select bookings" ON public.sales_bookings;
DROP POLICY IF EXISTS "ws members update bookings" ON public.sales_bookings;
DROP POLICY IF EXISTS "admins delete bookings" ON public.sales_bookings;
CREATE POLICY "scoped select bookings" ON public.sales_bookings FOR SELECT TO authenticated
  USING (private.sale_visible(workspace_id, dealer_id, booked_by_employee_id,
    booked_by_employee_id IS NULL AND private.dealer_ok(workspace_id, dealer_id)));
CREATE POLICY "scoped update bookings" ON public.sales_bookings FOR UPDATE TO authenticated
  USING (private.sale_visible(workspace_id, dealer_id, booked_by_employee_id,
    booked_by_employee_id IS NULL AND private.dealer_ok(workspace_id, dealer_id)))
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "perm delete bookings" ON public.sales_bookings FOR DELETE TO authenticated
  USING (private.has_permission(auth.uid(), workspace_id, 'sales.bookings.delete'));

-- allocations
DROP POLICY IF EXISTS "ws members select allocations" ON public.sales_allocations;
DROP POLICY IF EXISTS "ws members update allocations" ON public.sales_allocations;
DROP POLICY IF EXISTS "admins delete allocations" ON public.sales_allocations;
CREATE POLICY "scoped select allocations" ON public.sales_allocations FOR SELECT TO authenticated
  USING (private.sale_visible(workspace_id, dealer_id, booked_by_employee_id,
    private.booking_owned(booking_id) OR (booked_by_employee_id IS NULL AND created_by = auth.uid())));
CREATE POLICY "scoped update allocations" ON public.sales_allocations FOR UPDATE TO authenticated
  USING (private.sale_visible(workspace_id, dealer_id, booked_by_employee_id,
    private.booking_owned(booking_id) OR (booked_by_employee_id IS NULL AND created_by = auth.uid())))
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "perm delete allocations" ON public.sales_allocations FOR DELETE TO authenticated
  USING (private.has_permission(auth.uid(), workspace_id, 'sales.allocations.delete'));

-- invoices
DROP POLICY IF EXISTS "ws members select invoices" ON public.sales_invoices;
DROP POLICY IF EXISTS "ws members update invoices" ON public.sales_invoices;
DROP POLICY IF EXISTS "admins delete invoices" ON public.sales_invoices;
CREATE POLICY "scoped select invoices" ON public.sales_invoices FOR SELECT TO authenticated
  USING (private.sale_visible(workspace_id, dealer_id, booked_by_employee_id,
    private.booking_owned(booking_id) OR private.allocation_owned(allocation_id)));
CREATE POLICY "scoped update invoices" ON public.sales_invoices FOR UPDATE TO authenticated
  USING (private.sale_visible(workspace_id, dealer_id, booked_by_employee_id,
    private.booking_owned(booking_id) OR private.allocation_owned(allocation_id)))
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "perm delete invoices" ON public.sales_invoices FOR DELETE TO authenticated
  USING (private.has_permission(auth.uid(), workspace_id, 'sales.invoices.delete'));

-- insurances
DROP POLICY IF EXISTS "ws members select insurances" ON public.sales_insurances;
DROP POLICY IF EXISTS "ws members update insurances" ON public.sales_insurances;
DROP POLICY IF EXISTS "ws members delete insurances" ON public.sales_insurances;
CREATE POLICY "scoped select insurances" ON public.sales_insurances FOR SELECT TO authenticated
  USING (private.sale_visible(workspace_id, dealer_id, booked_by_employee_id, private.invoice_owned(invoice_id)));
CREATE POLICY "scoped update insurances" ON public.sales_insurances FOR UPDATE TO authenticated
  USING (private.sale_visible(workspace_id, dealer_id, booked_by_employee_id, private.invoice_owned(invoice_id)))
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "perm delete insurances" ON public.sales_insurances FOR DELETE TO authenticated
  USING (private.has_permission(auth.uid(), workspace_id, 'sales.insurance.delete'));

-- registrations
DROP POLICY IF EXISTS "ws members select regs" ON public.sales_registrations;
DROP POLICY IF EXISTS "ws members update regs" ON public.sales_registrations;
DROP POLICY IF EXISTS "ws members delete regs" ON public.sales_registrations;
CREATE POLICY "scoped select regs" ON public.sales_registrations FOR SELECT TO authenticated
  USING (private.sale_visible(workspace_id, dealer_id, booked_by_employee_id, private.invoice_owned(invoice_id)));
CREATE POLICY "scoped update regs" ON public.sales_registrations FOR UPDATE TO authenticated
  USING (private.sale_visible(workspace_id, dealer_id, booked_by_employee_id, private.invoice_owned(invoice_id)))
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "perm delete regs" ON public.sales_registrations FOR DELETE TO authenticated
  USING (private.has_permission(auth.uid(), workspace_id, 'sales.registrations.delete'));

-- lead enquiries
DROP POLICY IF EXISTS lead_enquiries_select ON public.lead_enquiries;
CREATE POLICY lead_enquiries_select ON public.lead_enquiries FOR SELECT TO authenticated
  USING (private.sale_visible(workspace_id, dealer_id, dse_employee_id, false));

-- >>> MIGRATION: 20260924044521_c68b7801-18d2-4063-9700-c81bca31ada5.sql
CREATE OR REPLACE FUNCTION private.my_platform() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$ SELECT private.is_platform_admin(auth.uid()) $$;
CREATE OR REPLACE FUNCTION private.my_all_ws() RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT coalesce(array_agg(wm.workspace_id),'{}') FROM public.workspace_members wm
  WHERE wm.user_id=auth.uid() AND private.scope_level(wm.workspace_id)='all' $$;
CREATE OR REPLACE FUNCTION private.my_mgr_ws() RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT coalesce(array_agg(wm.workspace_id),'{}') FROM public.workspace_members wm
  WHERE wm.user_id=auth.uid() AND private.scope_level(wm.workspace_id)='dealer' $$;
CREATE OR REPLACE FUNCTION private.my_mgr_dealers() RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT coalesce(array_agg(private.my_dealer(w)),'{}') FROM unnest(private.my_mgr_ws()) w $$;
CREATE OR REPLACE FUNCTION private.my_own_ws() RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT coalesce(array_agg(wm.workspace_id),'{}') FROM public.workspace_members wm
  WHERE wm.user_id=auth.uid() AND private.scope_level(wm.workspace_id)='own' $$;
CREATE OR REPLACE FUNCTION private.my_emp_ids() RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT coalesce(array_agg(e.id),'{}') FROM public.employees e JOIN auth.users u ON lower(u.email)=lower(e.email)
  WHERE u.id=auth.uid() AND e.workspace_id = ANY(private.my_own_ws()) $$;
CREATE OR REPLACE FUNCTION private.my_booking_ids() RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT coalesce(array_agg(b.id),'{}') FROM public.sales_bookings b
  WHERE b.workspace_id = ANY(private.my_own_ws()) AND (
    b.booked_by_employee_id = ANY(private.my_emp_ids())
    OR (b.booked_by_employee_id IS NULL AND private.dealer_ok(b.workspace_id, b.dealer_id))) $$;
CREATE OR REPLACE FUNCTION private.my_allocation_ids() RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  WITH bk AS (SELECT private.my_booking_ids() ids), em AS (SELECT private.my_emp_ids() ids)
  SELECT coalesce(array_agg(a.id),'{}') FROM public.sales_allocations a, bk, em
  WHERE a.workspace_id = ANY(private.my_own_ws()) AND (
    a.booked_by_employee_id = ANY(em.ids) OR a.booking_id = ANY(bk.ids)
    OR (a.booked_by_employee_id IS NULL AND a.booking_id IS NULL AND a.created_by = auth.uid())) $$;
CREATE OR REPLACE FUNCTION private.my_invoice_ids() RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  WITH bk AS (SELECT private.my_booking_ids() ids), al AS (SELECT private.my_allocation_ids() ids), em AS (SELECT private.my_emp_ids() ids)
  SELECT coalesce(array_agg(i.id),'{}') FROM public.sales_invoices i, bk, al, em
  WHERE i.workspace_id = ANY(private.my_own_ws()) AND (
    i.booked_by_employee_id = ANY(em.ids) OR i.booking_id = ANY(bk.ids) OR i.allocation_id = ANY(al.ids)) $$;
CREATE OR REPLACE FUNCTION private.base_ok(_ws uuid, _dealer uuid, _all uuid[], _mws uuid[], _md uuid[], _plat boolean) RETURNS boolean
LANGUAGE sql IMMUTABLE AS $$
  SELECT _plat OR _ws = ANY(_all) OR (_ws = ANY(_mws) AND (_dealer IS NULL OR _dealer = ANY(_md))) $$;
CREATE OR REPLACE FUNCTION private.in_arr(_v uuid, _arr uuid[]) RETURNS boolean
LANGUAGE sql IMMUTABLE AS $$ SELECT _v IS NOT NULL AND _v = ANY(_arr) $$;

DROP POLICY "scoped select bookings" ON public.sales_bookings;
DROP POLICY "scoped update bookings" ON public.sales_bookings;
CREATE POLICY "scoped select bookings" ON public.sales_bookings FOR SELECT TO authenticated USING (
  private.base_ok(workspace_id, dealer_id, (select private.my_all_ws()), (select private.my_mgr_ws()), (select private.my_mgr_dealers()), (select private.my_platform()))
  OR private.in_arr(id, (select private.my_booking_ids())));
CREATE POLICY "scoped update bookings" ON public.sales_bookings FOR UPDATE TO authenticated USING (
  private.base_ok(workspace_id, dealer_id, (select private.my_all_ws()), (select private.my_mgr_ws()), (select private.my_mgr_dealers()), (select private.my_platform()))
  OR private.in_arr(id, (select private.my_booking_ids())))
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));

DROP POLICY "scoped select allocations" ON public.sales_allocations;
DROP POLICY "scoped update allocations" ON public.sales_allocations;
CREATE POLICY "scoped select allocations" ON public.sales_allocations FOR SELECT TO authenticated USING (
  private.base_ok(workspace_id, dealer_id, (select private.my_all_ws()), (select private.my_mgr_ws()), (select private.my_mgr_dealers()), (select private.my_platform()))
  OR private.in_arr(id, (select private.my_allocation_ids())));
CREATE POLICY "scoped update allocations" ON public.sales_allocations FOR UPDATE TO authenticated USING (
  private.base_ok(workspace_id, dealer_id, (select private.my_all_ws()), (select private.my_mgr_ws()), (select private.my_mgr_dealers()), (select private.my_platform()))
  OR private.in_arr(id, (select private.my_allocation_ids())))
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));

DROP POLICY "scoped select invoices" ON public.sales_invoices;
DROP POLICY "scoped update invoices" ON public.sales_invoices;
CREATE POLICY "scoped select invoices" ON public.sales_invoices FOR SELECT TO authenticated USING (
  private.base_ok(workspace_id, dealer_id, (select private.my_all_ws()), (select private.my_mgr_ws()), (select private.my_mgr_dealers()), (select private.my_platform()))
  OR private.in_arr(id, (select private.my_invoice_ids())));
CREATE POLICY "scoped update invoices" ON public.sales_invoices FOR UPDATE TO authenticated USING (
  private.base_ok(workspace_id, dealer_id, (select private.my_all_ws()), (select private.my_mgr_ws()), (select private.my_mgr_dealers()), (select private.my_platform()))
  OR private.in_arr(id, (select private.my_invoice_ids())))
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));

DROP POLICY "scoped select insurances" ON public.sales_insurances;
DROP POLICY "scoped update insurances" ON public.sales_insurances;
CREATE POLICY "scoped select insurances" ON public.sales_insurances FOR SELECT TO authenticated USING (
  private.base_ok(workspace_id, dealer_id, (select private.my_all_ws()), (select private.my_mgr_ws()), (select private.my_mgr_dealers()), (select private.my_platform()))
  OR private.in_arr(booked_by_employee_id, (select private.my_emp_ids())) OR private.in_arr(invoice_id, (select private.my_invoice_ids())));
CREATE POLICY "scoped update insurances" ON public.sales_insurances FOR UPDATE TO authenticated USING (
  private.base_ok(workspace_id, dealer_id, (select private.my_all_ws()), (select private.my_mgr_ws()), (select private.my_mgr_dealers()), (select private.my_platform()))
  OR private.in_arr(booked_by_employee_id, (select private.my_emp_ids())) OR private.in_arr(invoice_id, (select private.my_invoice_ids())))
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));

DROP POLICY "scoped select regs" ON public.sales_registrations;
DROP POLICY "scoped update regs" ON public.sales_registrations;
CREATE POLICY "scoped select regs" ON public.sales_registrations FOR SELECT TO authenticated USING (
  private.base_ok(workspace_id, dealer_id, (select private.my_all_ws()), (select private.my_mgr_ws()), (select private.my_mgr_dealers()), (select private.my_platform()))
  OR private.in_arr(booked_by_employee_id, (select private.my_emp_ids())) OR private.in_arr(invoice_id, (select private.my_invoice_ids())));
CREATE POLICY "scoped update regs" ON public.sales_registrations FOR UPDATE TO authenticated USING (
  private.base_ok(workspace_id, dealer_id, (select private.my_all_ws()), (select private.my_mgr_ws()), (select private.my_mgr_dealers()), (select private.my_platform()))
  OR private.in_arr(booked_by_employee_id, (select private.my_emp_ids())) OR private.in_arr(invoice_id, (select private.my_invoice_ids())))
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));

DROP POLICY lead_enquiries_select ON public.lead_enquiries;
CREATE POLICY lead_enquiries_select ON public.lead_enquiries FOR SELECT TO authenticated USING (
  private.base_ok(workspace_id, dealer_id, (select private.my_all_ws()), (select private.my_mgr_ws()), (select private.my_mgr_dealers()), (select private.my_platform()))
  OR private.in_arr(dse_employee_id, (select private.my_emp_ids())));

-- >>> MIGRATION: 20260924044541_4df4c500-6291-4313-8409-ebdf67a6a76a.sql
ALTER FUNCTION private.base_ok(uuid, uuid, uuid[], uuid[], uuid[], boolean) SET search_path = public;
ALTER FUNCTION private.in_arr(uuid, uuid[]) SET search_path = public;

-- >>> MIGRATION: 20260924044709_3c78fb69-2bba-4575-b417-4c3f8ec6bbe2.sql
CREATE OR REPLACE FUNCTION private.my_emp_ids() RETURNS uuid[]
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE ws uuid[] := private.my_own_ws(); r uuid[];
BEGIN
  SELECT coalesce(array_agg(e.id),'{}') INTO r FROM public.employees e JOIN auth.users u ON lower(u.email)=lower(e.email)
  WHERE u.id=auth.uid() AND e.workspace_id = ANY(ws);
  RETURN r;
END $$;

CREATE OR REPLACE FUNCTION private.my_booking_ids() RETURNS uuid[]
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE ws uuid[] := private.my_own_ws(); em uuid[]; dl uuid[]; r uuid[];
BEGIN
  IF cardinality(ws)=0 THEN RETURN '{}'; END IF;
  em := private.my_emp_ids();
  SELECT coalesce(array_agg(e.dealer_id),'{}') INTO dl FROM public.employees e WHERE e.id = ANY(em) AND e.dealer_id IS NOT NULL;
  SELECT coalesce(array_agg(b.id),'{}') INTO r FROM public.sales_bookings b
  WHERE b.workspace_id = ANY(ws) AND (
    b.booked_by_employee_id = ANY(em)
    OR (b.booked_by_employee_id IS NULL AND (b.dealer_id IS NULL OR b.dealer_id = ANY(dl) OR cardinality(dl)=0)));
  RETURN r;
END $$;

CREATE OR REPLACE FUNCTION private.my_allocation_ids() RETURNS uuid[]
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE ws uuid[] := private.my_own_ws(); em uuid[]; bk uuid[]; r uuid[]; me uuid := auth.uid();
BEGIN
  IF cardinality(ws)=0 THEN RETURN '{}'; END IF;
  em := private.my_emp_ids(); bk := private.my_booking_ids();
  SELECT coalesce(array_agg(a.id),'{}') INTO r FROM public.sales_allocations a
  WHERE a.workspace_id = ANY(ws) AND (
    a.booked_by_employee_id = ANY(em) OR a.booking_id = ANY(bk)
    OR (a.booked_by_employee_id IS NULL AND a.booking_id IS NULL AND a.created_by = me));
  RETURN r;
END $$;

CREATE OR REPLACE FUNCTION private.my_invoice_ids() RETURNS uuid[]
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE ws uuid[] := private.my_own_ws(); em uuid[]; bk uuid[]; al uuid[]; r uuid[];
BEGIN
  IF cardinality(ws)=0 THEN RETURN '{}'; END IF;
  em := private.my_emp_ids(); bk := private.my_booking_ids(); al := private.my_allocation_ids();
  SELECT coalesce(array_agg(i.id),'{}') INTO r FROM public.sales_invoices i
  WHERE i.workspace_id = ANY(ws) AND (i.booked_by_employee_id = ANY(em) OR i.booking_id = ANY(bk) OR i.allocation_id = ANY(al));
  RETURN r;
END $$;

-- >>> MIGRATION: 20260924073010_6f3505f5-c274-4507-a6c2-0c4e4d690a33.sql
CREATE OR REPLACE FUNCTION public.can_manage_transfer_dealer(_ws uuid, _dealer uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.workspace_members m
    WHERE m.workspace_id = _ws AND m.user_id = auth.uid()
      AND m.role::text IN ('platform_admin','admin','senior_manager')
  ) OR EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = auth.uid() AND r.role::text = 'platform_admin')
  OR (_dealer IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.workspace_members m
    JOIN auth.users u ON u.id = m.user_id
    JOIN public.employees e ON e.workspace_id = _ws AND lower(e.email) = lower(u.email) AND e.active IS NOT FALSE
    WHERE m.workspace_id = _ws AND m.user_id = auth.uid()
      AND m.role::text IN ('general_manager','manager')
      AND e.dealer_id = _dealer
  ));
$$;
GRANT EXECUTE ON FUNCTION public.can_manage_transfer_dealer(uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.transfer_dealer_label(_dealer uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((SELECT code FROM public.locations WHERE id = _dealer), 'the dealer');
$$;

CREATE OR REPLACE FUNCTION public.trg_stock_transfer_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;
  IF NEW.status = 'draft' AND NOT public.can_manage_transfer_dealer(NEW.workspace_id, NEW.from_dealer_id) THEN
    RAISE EXCEPTION 'Only % managers can create or edit this transfer', public.transfer_dealer_label(NEW.from_dealer_id);
  END IF;
  RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS stock_transfer_guard ON public.stock_transfers;
CREATE TRIGGER stock_transfer_guard BEFORE INSERT OR UPDATE OF from_dealer_id, from_location_id, to_dealer_id, to_location_id, transfer_date
ON public.stock_transfers FOR EACH ROW EXECUTE FUNCTION public.trg_stock_transfer_guard();

DROP POLICY IF EXISTS "ws members write transfer items" ON public.stock_transfer_items;
CREATE POLICY "source managers write transfer items" ON public.stock_transfer_items FOR ALL TO authenticated
USING (EXISTS (SELECT 1 FROM public.stock_transfers t WHERE t.id = transfer_id AND t.status = 'draft'
  AND public.can_manage_transfer_dealer(t.workspace_id, t.from_dealer_id)))
WITH CHECK (EXISTS (SELECT 1 FROM public.stock_transfers t WHERE t.id = transfer_id AND t.status = 'draft'
  AND public.can_manage_transfer_dealer(t.workspace_id, t.from_dealer_id)));

DROP POLICY IF EXISTS "ws members delete draft transfers" ON public.stock_transfers;
CREATE POLICY "source managers delete draft transfers" ON public.stock_transfers FOR DELETE TO authenticated
USING (status = 'draft' AND public.can_manage_transfer_dealer(workspace_id, from_dealer_id));

CREATE OR REPLACE FUNCTION public.assert_transfer_side(_id uuid, _side text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t record; d uuid;
BEGIN
  SELECT * INTO t FROM public.stock_transfers WHERE id = _id;
  d := CASE WHEN _side = 'to' THEN t.to_dealer_id ELSE t.from_dealer_id END;
  IF NOT public.can_manage_transfer_dealer(t.workspace_id, d) THEN
    IF _side = 'to' THEN
      RAISE EXCEPTION 'Only % managers can receive this transfer', public.transfer_dealer_label(d);
    ELSE
      RAISE EXCEPTION 'Only % managers can send or cancel this transfer', public.transfer_dealer_label(d);
    END IF;
  END IF;
END; $$;

CREATE OR REPLACE FUNCTION public.dispatch_stock_transfer_guarded(_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN PERFORM public.assert_transfer_side(_id,'from'); END; $$;

DO $$
DECLARE src text;
BEGIN
  src := pg_get_functiondef('public.dispatch_stock_transfer'::regproc);
  src := replace(src, 'PERFORM public.assert_transfer_member(t.workspace_id);', 'PERFORM public.assert_transfer_member(t.workspace_id); PERFORM public.assert_transfer_side(_id, ''from'');');
  EXECUTE src;
  src := pg_get_functiondef('public.cancel_stock_transfer'::regproc);
  src := replace(src, 'PERFORM public.assert_transfer_member(t.workspace_id);', 'PERFORM public.assert_transfer_member(t.workspace_id); PERFORM public.assert_transfer_side(_id, ''from'');');
  EXECUTE src;
  src := pg_get_functiondef('public.post_stock_transfer'::regproc);
  src := replace(src, 'PERFORM public.assert_transfer_member(t.workspace_id);', 'PERFORM public.assert_transfer_member(t.workspace_id); PERFORM public.assert_transfer_side(_id, ''to'');');
  EXECUTE src;
END $$;
DROP FUNCTION public.dispatch_stock_transfer_guarded(uuid);

-- >>> MIGRATION: 20260924073035_1f563acc-4d2c-4af9-8ae0-eb2d6efaf0df.sql
REVOKE EXECUTE ON FUNCTION public.can_manage_transfer_dealer(uuid,uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.transfer_dealer_label(uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.assert_transfer_side(uuid,text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.trg_stock_transfer_guard() FROM PUBLIC, anon, authenticated;

-- >>> MIGRATION: 20260925064019_d86a8b58-f97c-4a3b-aa54-852af34ceeb2.sql
ALTER TABLE public.product_offers
  ADD COLUMN offer_type text NOT NULL DEFAULT 'cash',
  ADD COLUMN benefit_detail text;

ALTER TABLE public.product_offers
  ADD CONSTRAINT product_offers_type_chk
  CHECK (offer_type IN ('cash','gift','fuel','service','exchange','combo','other'));

-- >>> MIGRATION: 20260925070732_8e49a64d-4180-4d0d-a83e-44c314da9bbc.sql
CREATE TABLE public.tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text,
  priority text NOT NULL DEFAULT 'medium' CHECK (priority IN ('high','medium','low')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','in_progress','completed')),
  due_date date,
  due_time time,
  recurrence jsonb,
  department_id uuid REFERENCES public.departments(id) ON DELETE SET NULL,
  assigned_to uuid REFERENCES public.employees(id) ON DELETE SET NULL,
  assigned_by uuid REFERENCES public.employees(id) ON DELETE SET NULL,
  created_by uuid NOT NULL DEFAULT auth.uid(),
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX tasks_ws_due_idx ON public.tasks (workspace_id, due_date);
CREATE INDEX tasks_ws_assigned_idx ON public.tasks (workspace_id, assigned_to);
CREATE INDEX tasks_ws_creator_idx ON public.tasks (workspace_id, created_by);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.tasks TO authenticated;
GRANT ALL ON public.tasks TO service_role;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION private.task_visible(_ws uuid, _assigned uuid, _creator uuid, _dept uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT private.is_workspace_member(auth.uid(), _ws)
     AND (
       private.scope_level(_ws) <> 'own'
       OR _creator = auth.uid()
       OR (_assigned IS NOT NULL AND _assigned = private.my_employee(_ws))
       OR (_dept IS NOT NULL AND _dept = (
             SELECT e.department_id FROM public.employees e
             WHERE e.id = private.my_employee(_ws)))
     )
$$;

CREATE POLICY tasks_select ON public.tasks FOR SELECT TO authenticated
  USING (private.task_visible(workspace_id, assigned_to, created_by, department_id));

CREATE POLICY tasks_insert ON public.tasks FOR INSERT TO authenticated
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id) AND created_by = auth.uid());

CREATE POLICY tasks_update ON public.tasks FOR UPDATE TO authenticated
  USING (
    private.is_workspace_member(auth.uid(), workspace_id)
    AND (
      created_by = auth.uid()
      OR (assigned_to IS NOT NULL AND assigned_to = private.my_employee(workspace_id))
      OR private.scope_level(workspace_id) <> 'own'
    )
  );

CREATE POLICY tasks_delete ON public.tasks FOR DELETE TO authenticated
  USING (
    private.is_workspace_member(auth.uid(), workspace_id)
    AND (created_by = auth.uid() OR private.scope_level(workspace_id) = 'all')
  );

CREATE TRIGGER tasks_set_updated_at BEFORE UPDATE ON public.tasks
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE public.task_subtasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id uuid NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
  title text NOT NULL,
  is_completed boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX task_subtasks_task_idx ON public.task_subtasks (task_id, sort_order);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.task_subtasks TO authenticated;
GRANT ALL ON public.task_subtasks TO service_role;
ALTER TABLE public.task_subtasks ENABLE ROW LEVEL SECURITY;

CREATE POLICY task_subtasks_select ON public.task_subtasks FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.tasks t WHERE t.id = task_id));

CREATE POLICY task_subtasks_insert ON public.task_subtasks FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM public.tasks t WHERE t.id = task_id));

CREATE POLICY task_subtasks_update ON public.task_subtasks FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.tasks t WHERE t.id = task_id));

CREATE POLICY task_subtasks_delete ON public.task_subtasks FOR DELETE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.tasks t WHERE t.id = task_id));

CREATE TRIGGER task_subtasks_set_updated_at BEFORE UPDATE ON public.task_subtasks
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- >>> MIGRATION: 20260925162228_3cb7df38-61c3-4598-aad6-b3a5a96a3dd6.sql
CREATE OR REPLACE FUNCTION public.purge_old_load_plans() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n integer;
BEGIN
  DELETE FROM public.load_plan_items WHERE load_plan_id IN (SELECT id FROM public.load_plans WHERE planned_date < DATE '2026-09-01');
  DELETE FROM public.load_plans WHERE planned_date < DATE '2026-09-01';
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE EXECUTE ON FUNCTION public.purge_old_load_plans() FROM public, anon, authenticated;

-- >>> MIGRATION: 20260926100750_cc516135-1714-46e1-98e6-bd88431b646a.sql
DELETE FROM public.load_plan_items
WHERE load_plan_id IN (SELECT id FROM public.load_plans WHERE planned_date IS NULL OR planned_date < DATE '2026-09-21');

DELETE FROM public.load_plans
WHERE planned_date IS NULL OR planned_date < DATE '2026-09-21';

CREATE OR REPLACE FUNCTION public.purge_old_load_plans()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  removed integer;
BEGIN
  DELETE FROM public.load_plan_items
  WHERE load_plan_id IN (
    SELECT id FROM public.load_plans
    WHERE planned_date IS NULL OR planned_date < DATE '2026-09-21'
  );

  WITH gone AS (
    DELETE FROM public.load_plans
    WHERE planned_date IS NULL OR planned_date < DATE '2026-09-21'
    RETURNING 1
  )
  SELECT count(*) INTO removed FROM gone;

  RETURN removed;
END;
$$;

REVOKE ALL ON FUNCTION public.purge_old_load_plans() FROM public, anon, authenticated;

-- >>> MIGRATION: 20260927000000_external_dealer_transfers.sql
CREATE TABLE public.external_dealers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX external_dealers_ws_name_key ON public.external_dealers (workspace_id, lower(name));
GRANT SELECT, INSERT, UPDATE, DELETE ON public.external_dealers TO authenticated;
GRANT ALL ON public.external_dealers TO service_role;
ALTER TABLE public.external_dealers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "ws members read external dealers" ON public.external_dealers FOR SELECT TO authenticated
  USING (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "ws members add external dealers" ON public.external_dealers FOR INSERT TO authenticated
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "managers edit external dealers" ON public.external_dealers FOR UPDATE TO authenticated
  USING (public.can_manage_transfer_dealer(workspace_id, NULL) OR EXISTS (SELECT 1 FROM public.workspace_members m WHERE m.workspace_id = external_dealers.workspace_id AND m.user_id = auth.uid() AND m.role::text IN ('general_manager','manager')))
  WITH CHECK (private.is_workspace_member(auth.uid(), workspace_id));
CREATE POLICY "admins delete external dealers" ON public.external_dealers FOR DELETE TO authenticated
  USING (public.can_manage_transfer_dealer(workspace_id, NULL));
CREATE TRIGGER external_dealers_updated_at BEFORE UPDATE ON public.external_dealers
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

ALTER TABLE public.stock_transfers ADD COLUMN to_external_dealer_id uuid REFERENCES public.external_dealers(id);
CREATE INDEX stock_transfers_ext_dealer_idx ON public.stock_transfers (to_external_dealer_id) WHERE to_external_dealer_id IS NOT NULL;
ALTER TABLE public.stock_transfers DROP CONSTRAINT stock_transfers_status_chk;
ALTER TABLE public.stock_transfers ADD CONSTRAINT stock_transfers_status_chk CHECK (status = ANY (ARRAY['draft','in_transit','received','sent_out','cancelled']));

CREATE OR REPLACE FUNCTION public.dispatch_stock_transfer(_id uuid)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  t record; it record; committed text; ext boolean;
BEGIN
  SELECT * INTO t FROM public.stock_transfers WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Transfer not found'; END IF;
  PERFORM public.assert_transfer_member(t.workspace_id); PERFORM public.assert_transfer_side(_id, 'from');
  IF t.status <> 'draft' THEN RAISE EXCEPTION 'Only draft transfers can be dispatched'; END IF;
  IF t.from_dealer_id IS NULL AND t.from_location_id IS NULL THEN RAISE EXCEPTION 'Source dealer/branch is required'; END IF;
  ext := t.to_external_dealer_id IS NOT NULL;
  IF NOT ext THEN
    IF t.to_dealer_id IS NULL AND t.to_location_id IS NULL THEN RAISE EXCEPTION 'Destination dealer/branch is required'; END IF;
    IF (t.from_dealer_id, t.from_location_id) IS NOT DISTINCT FROM (t.to_dealer_id, t.to_location_id) THEN
      RAISE EXCEPTION 'Source and destination must differ';
    END IF;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.stock_transfer_items WHERE transfer_id = _id) THEN
    RAISE EXCEPTION 'Add at least one vehicle before dispatching';
  END IF;

  FOR it IN SELECT * FROM public.stock_transfer_items WHERE transfer_id = _id LOOP
    IF it.vehicle_unit_id IS NOT NULL THEN
      committed := public.unit_is_committed(it.vehicle_unit_id);
      IF committed = 'invoiced' THEN RAISE EXCEPTION 'This vehicle is already invoiced and cannot be transferred'; END IF;
      IF ext THEN
        IF committed IS NOT NULL THEN RAISE EXCEPTION 'An allocated vehicle cannot be sent to an outside dealer'; END IF;
        UPDATE public.vehicle_units
          SET vehicle_status = 'Transferred Out', physical_status = 'Transferred Out', updated_at = now()
        WHERE id = it.vehicle_unit_id AND workspace_id = t.workspace_id;
      ELSE
        UPDATE public.vehicle_units
          SET dealer_id = COALESCE(t.to_dealer_id, dealer_id), location_id = NULL, received_date = NULL,
              vehicle_status = CASE WHEN committed IS NULL THEN 'In Transit' ELSE vehicle_status END,
              physical_status = CASE WHEN committed IS NULL THEN 'In Transit' ELSE physical_status END,
              updated_at = now()
        WHERE id = it.vehicle_unit_id AND workspace_id = t.workspace_id;
      END IF;
    END IF;
  END LOOP;

  UPDATE public.stock_transfers
     SET status = CASE WHEN ext THEN 'sent_out' ELSE 'in_transit' END,
         dispatched_at = now(), dispatched_by = auth.uid()
   WHERE id = _id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.cancel_stock_transfer(_id uuid)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE t record; it record; committed text;
BEGIN
  SELECT * INTO t FROM public.stock_transfers WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Transfer not found'; END IF;
  PERFORM public.assert_transfer_member(t.workspace_id); PERFORM public.assert_transfer_side(_id, 'from');
  IF t.status NOT IN ('draft', 'in_transit', 'sent_out') THEN
    RAISE EXCEPTION 'Only draft, in-transit or sent-out transfers can be cancelled';
  END IF;
  IF t.status IN ('in_transit', 'sent_out') THEN
    FOR it IN SELECT * FROM public.stock_transfer_items WHERE transfer_id = _id LOOP
      IF it.vehicle_unit_id IS NOT NULL THEN
        committed := public.unit_is_committed(it.vehicle_unit_id);
        UPDATE public.vehicle_units
          SET dealer_id = COALESCE(t.from_dealer_id, dealer_id), location_id = t.from_location_id,
              vehicle_status = CASE WHEN committed IS NULL THEN 'Available' ELSE vehicle_status END,
              physical_status = CASE WHEN committed IS NULL THEN 'Available' ELSE physical_status END,
              updated_at = now()
        WHERE id = it.vehicle_unit_id AND workspace_id = t.workspace_id;
      END IF;
    END LOOP;
  END IF;
  UPDATE public.stock_transfers SET status = 'cancelled' WHERE id = _id;
END;
$function$;

-- >>> MIGRATION: 20260927000100_storage_buckets.sql
-- =============================================================================
-- Ensure required private storage buckets exist for the Honda App
-- =============================================================================
INSERT INTO storage.buckets (id, name, public)
VALUES
  ('workspace-logos', 'workspace-logos', false),
  ('product-photos', 'product-photos', false)
ON CONFLICT (id) DO NOTHING;

-- >>> MIGRATION: 20260927000200_cleanup_removed_modules.sql
-- =============================================================================
-- Clean up removed Assistant, Service, and Marketing modules (idempotent)
-- =============================================================================

-- 1. Drop dedicated Service tables (FK-safe order)
DROP TABLE IF EXISTS public.service_calls CASCADE;
DROP TABLE IF EXISTS public.service_feedback CASCADE;
DROP TABLE IF EXISTS public.service_complaints CASCADE;
DROP TABLE IF EXISTS public.service_followups CASCADE;
DROP TABLE IF EXISTS public.service_appointments CASCADE;
DROP TABLE IF EXISTS public.service_vehicles CASCADE;
DROP TABLE IF EXISTS public.service_capacity CASCADE;
DROP TABLE IF EXISTS public.service_types CASCADE;

-- 2. Drop dedicated Assistant tables (FK-safe order)
DROP TABLE IF EXISTS public.assistant_messages CASCADE;
DROP TABLE IF EXISTS public.assistant_plans CASCADE;
DROP TABLE IF EXISTS public.assistant_conversations CASCADE;

-- 3. Remove assistant-uploads storage policies (if previously created)
DROP POLICY IF EXISTS "assistant uploads read own" ON storage.objects;
DROP POLICY IF EXISTS "assistant uploads insert own" ON storage.objects;
DROP POLICY IF EXISTS "assistant uploads delete own" ON storage.objects;

-- 4. Remove retired permission grants for Assistant, Service, and Marketing
DELETE FROM public.role_permissions
WHERE permission_key IN (
  'assistant.use',
  'service.view',
  'service.manage',
  'service.appointments.manage',
  'service.followups.manage',
  'service.complaints.manage',
  'service.feedback.manage',
  'settings.service',
  'marketing.view',
  'marketing.manage'
);

