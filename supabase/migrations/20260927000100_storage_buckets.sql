-- =============================================================================
-- Ensure required private storage buckets exist for the Honda App
-- =============================================================================
INSERT INTO storage.buckets (id, name, public)
VALUES
  ('workspace-logos', 'workspace-logos', false),
  ('product-photos', 'product-photos', false)
ON CONFLICT (id) DO NOTHING;
