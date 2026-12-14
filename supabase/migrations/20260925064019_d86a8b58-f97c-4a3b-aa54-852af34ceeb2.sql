ALTER TABLE public.product_offers
  ADD COLUMN offer_type text NOT NULL DEFAULT 'cash',
  ADD COLUMN benefit_detail text;

ALTER TABLE public.product_offers
  ADD CONSTRAINT product_offers_type_chk
  CHECK (offer_type IN ('cash','gift','fuel','service','exchange','combo','other'));