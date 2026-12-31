-- ============================================================================
-- KitePOS Migration 001: Multi-Shop-Ready Core Schema & Indexes
-- ============================================================================
-- Notes:
--   * Single-shop deployments use one row in `shops` (slug = 'default').
--   * Every domain table includes `shop_id` so multi-shop SaaS can be enabled
--     without redesigning tables or migrating historical data.
--   * Never store image binaries or Base64 strings in PostgreSQL (URLs only).
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Shops (tenant root)
CREATE TABLE IF NOT EXISTS public.shops (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE
    CHECK (slug ~ '^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$' OR slug ~ '^[a-z0-9]{2,64}$'),
  name TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 100),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Shop Members (role-based authorization linked to Supabase Auth users)
CREATE TABLE IF NOT EXISTS public.shop_members (
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'staff')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (shop_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_shop_members_user_id
  ON public.shop_members (user_id);

-- 3. Categories
CREATE TABLE IF NOT EXISTS public.categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 80),
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_demo BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (shop_id, id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_categories_shop_lower_name
  ON public.categories (shop_id, lower(btrim(name)));

-- 4. Items (Products / Inventory)
CREATE TABLE IF NOT EXISTS public.items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  category_id UUID NOT NULL,
  name TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 120),
  cost_price NUMERIC(10, 2) NOT NULL CHECK (cost_price >= 0),
  selling_price NUMERIC(10, 2) NOT NULL CHECK (selling_price >= 0),
  in_stock BOOLEAN NOT NULL DEFAULT true,
  icon TEXT NOT NULL DEFAULT '🍽️' CHECK (char_length(icon) BETWEEN 1 AND 16),
  image_url TEXT
    CHECK (image_url IS NULL OR image_url ~* '^https?://'),
  is_demo BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (shop_id, category_id)
    REFERENCES public.categories (shop_id, id)
    ON DELETE RESTRICT
);

-- Required index: items.category_id
CREATE INDEX IF NOT EXISTS idx_items_category_id
  ON public.items (category_id);

-- 5. Orders
CREATE TABLE IF NOT EXISTS public.orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  token_number INTEGER NOT NULL CHECK (token_number >= 101),
  token_date DATE NOT NULL,
  customer_name TEXT
    CHECK (customer_name IS NULL OR char_length(customer_name) <= 100),
  customer_phone TEXT
    CHECK (customer_phone IS NULL OR char_length(customer_phone) <= 20),
  source TEXT NOT NULL CHECK (source IN ('QR', 'COUNTER')),
  subtotal NUMERIC(12, 2) NOT NULL CHECK (subtotal >= 0),
  discount NUMERIC(12, 2) NOT NULL DEFAULT 0
    CHECK (discount >= 0 AND discount <= subtotal),
  total_amount NUMERIC(12, 2) NOT NULL CHECK (total_amount >= 0),
  total_cost NUMERIC(12, 2) NOT NULL CHECK (total_cost >= 0),
  total_profit NUMERIC(12, 2) NOT NULL,
  payment_method TEXT
    CHECK (payment_method IS NULL OR payment_method IN ('CASH', 'UPI', 'OTHER')),
  payment_status TEXT NOT NULL DEFAULT 'UNPAID'
    CHECK (payment_status IN ('UNPAID', 'PAID')),
  order_status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (order_status IN ('PENDING', 'PREPARING', 'READY', 'COMPLETED', 'CANCELLED')),
  idempotency_key TEXT
    CHECK (idempotency_key IS NULL OR char_length(idempotency_key) BETWEEN 8 AND 128),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ,
  archived_at TIMESTAMPTZ,
  UNIQUE (shop_id, token_date, token_number),
  CHECK (total_amount = round(subtotal - discount, 2)),
  CHECK (total_profit = round(total_amount - total_cost, 2))
);

-- Required indexes on orders (minimal, query-driven)
CREATE INDEX IF NOT EXISTS idx_orders_created_at
  ON public.orders (shop_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_orders_order_status
  ON public.orders (shop_id, order_status);

CREATE INDEX IF NOT EXISTS idx_orders_payment_status
  ON public.orders (shop_id, payment_status);

CREATE INDEX IF NOT EXISTS idx_orders_token_date
  ON public.orders (shop_id, token_date);

CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_shop_idempotency
  ON public.orders (shop_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_orders_archived_at
  ON public.orders (shop_id, archived_at)
  WHERE archived_at IS NOT NULL;

-- 6. Order Items (immutable historical product snapshots)
CREATE TABLE IF NOT EXISTS public.order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  item_id UUID REFERENCES public.items(id) ON DELETE SET NULL,
  item_name TEXT NOT NULL CHECK (char_length(btrim(item_name)) BETWEEN 1 AND 120),
  quantity INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 99),
  unit_price NUMERIC(10, 2) NOT NULL CHECK (unit_price >= 0),
  unit_cost NUMERIC(10, 2) NOT NULL CHECK (unit_cost >= 0),
  line_total NUMERIC(12, 2) NOT NULL CHECK (line_total >= 0),
  line_profit NUMERIC(12, 2) NOT NULL,
  CHECK (line_total = round(unit_price * quantity, 2)),
  CHECK (line_profit = round((unit_price - unit_cost) * quantity, 2))
);

-- Required index: order_items.order_id
CREATE INDEX IF NOT EXISTS idx_order_items_order_id
  ON public.order_items (order_id);

-- 7. Shop Settings
CREATE TABLE IF NOT EXISTS public.settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL UNIQUE REFERENCES public.shops(id) ON DELETE CASCADE,
  shop_name TEXT NOT NULL CHECK (char_length(btrim(shop_name)) BETWEEN 1 AND 100),
  shop_logo_url TEXT
    CHECK (shop_logo_url IS NULL OR shop_logo_url ~* '^https?://'),
  payment_qr_url TEXT
    CHECK (payment_qr_url IS NULL OR payment_qr_url ~* '^https?://'),
  currency TEXT NOT NULL DEFAULT 'INR'
    CHECK (currency ~ '^[A-Z]{3}$'),
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata'
    CHECK (char_length(btrim(timezone)) BETWEEN 1 AND 64),
  opening_status BOOLEAN NOT NULL DEFAULT true,
  counter_pin_hash TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 8. Daily Token Counter (atomic per-shop, per-business-date sequence)
CREATE TABLE IF NOT EXISTS public.daily_tokens (
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  token_date DATE NOT NULL,
  last_token_number INTEGER NOT NULL CHECK (last_token_number >= 100),
  PRIMARY KEY (shop_id, token_date)
);

-- 9. Public Order Rate Limit Log (internal, RPC-only; pruned in Phase 5)
CREATE TABLE IF NOT EXISTS public.order_rate_limits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  client_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_order_rate_limits_lookup
  ON public.order_rate_limits (shop_id, client_hash, created_at DESC);

-- Shared updated_at trigger
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_items_updated_at ON public.items;
CREATE TRIGGER trg_items_updated_at
  BEFORE UPDATE ON public.items
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_orders_updated_at ON public.orders;
CREATE TRIGGER trg_orders_updated_at
  BEFORE UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_settings_updated_at ON public.settings;
CREATE TRIGGER trg_settings_updated_at
  BEFORE UPDATE ON public.settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
