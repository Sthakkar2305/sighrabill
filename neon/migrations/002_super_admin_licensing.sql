-- ============================================================================
-- KitePOS Migration 002: Multi-Shop SaaS Licensing, Themes & Feature Access
-- Idempotent — safe to re-run on existing Neon databases.
-- ============================================================================

ALTER TABLE public.shops
  ADD COLUMN IF NOT EXISTS license_key TEXT,
  ADD COLUMN IF NOT EXISTS license_plan TEXT NOT NULL DEFAULT 'PRO',
  ADD COLUMN IF NOT EXISTS license_status TEXT NOT NULL DEFAULT 'ACTIVE',
  ADD COLUMN IF NOT EXISTS license_expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS max_products INTEGER NOT NULL DEFAULT 100,
  ADD COLUMN IF NOT EXISTS theme_preset TEXT NOT NULL DEFAULT 'teal',
  ADD COLUMN IF NOT EXISTS feature_flags JSONB NOT NULL DEFAULT '{"analytics":true,"billing":true,"csv_export":true,"qr_payment":true}'::jsonb;

-- Ensure constraints exist cleanly
ALTER TABLE public.shops DROP CONSTRAINT IF EXISTS shops_license_plan_check;
ALTER TABLE public.shops ADD CONSTRAINT shops_license_plan_check
  CHECK (license_plan IN ('FREE', 'PRO', 'ENTERPRISE'));

ALTER TABLE public.shops DROP CONSTRAINT IF EXISTS shops_license_status_check;
ALTER TABLE public.shops ADD CONSTRAINT shops_license_status_check
  CHECK (license_status IN ('ACTIVE', 'TRIAL', 'SUSPENDED', 'EXPIRED'));

ALTER TABLE public.shops DROP CONSTRAINT IF EXISTS shops_max_products_check;
ALTER TABLE public.shops ADD CONSTRAINT shops_max_products_check
  CHECK (max_products >= 1 AND max_products <= 10000);

ALTER TABLE public.shops DROP CONSTRAINT IF EXISTS shops_theme_preset_check;
ALTER TABLE public.shops ADD CONSTRAINT shops_theme_preset_check
  CHECK (theme_preset IN ('teal', 'indigo', 'slate', 'amber', 'emerald'));

CREATE UNIQUE INDEX IF NOT EXISTS idx_shops_license_key
  ON public.shops (license_key)
  WHERE license_key IS NOT NULL;

-- Backfill unique license keys for any existing shops lacking one
UPDATE public.shops
SET license_key = 'KITE-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 4))
                || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 4))
                || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 4))
WHERE license_key IS NULL;
