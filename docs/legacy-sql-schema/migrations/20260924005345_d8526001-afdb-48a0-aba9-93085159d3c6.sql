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