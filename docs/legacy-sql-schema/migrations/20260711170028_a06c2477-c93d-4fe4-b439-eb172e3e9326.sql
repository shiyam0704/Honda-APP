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