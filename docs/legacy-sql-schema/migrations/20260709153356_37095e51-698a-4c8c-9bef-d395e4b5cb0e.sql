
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
