-- ============================================================================
-- KitePOS — Neon PostgreSQL Complete Schema, Auth Tables & Atomic Functions
-- ============================================================================
-- Run in Neon Console → SQL Editor OR via `node neon/setup.mjs`.
-- Completely standalone for Neon / Vercel Postgres (no Supabase dependencies).
-- Multi-shop-ready via `shop_id` on every domain table.
-- Never store image binaries or Base64 data URIs in PostgreSQL.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. Core Tables
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.shops (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE
    CHECK (slug ~ '^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$' OR slug ~ '^[a-z0-9]{2,64}$'),
  name TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 100),
  is_active BOOLEAN NOT NULL DEFAULT true,
  license_key TEXT UNIQUE,
  license_plan TEXT NOT NULL DEFAULT 'PRO'
    CHECK (license_plan IN ('FREE', 'PRO', 'ENTERPRISE')),
  license_status TEXT NOT NULL DEFAULT 'ACTIVE'
    CHECK (license_status IN ('ACTIVE', 'TRIAL', 'SUSPENDED', 'EXPIRED')),
  license_expires_at TIMESTAMPTZ,
  max_products INTEGER NOT NULL DEFAULT 100
    CHECK (max_products >= 1 AND max_products <= 10000),
  theme_preset TEXT NOT NULL DEFAULT 'teal'
    CHECK (theme_preset IN ('teal', 'indigo', 'slate', 'amber', 'emerald')),
  feature_flags JSONB NOT NULL DEFAULT '{"analytics":true,"billing":true,"csv_export":true,"qr_payment":true}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Standalone users table (passwords hashed server-side via Node scrypt)
CREATE TABLE IF NOT EXISTS public.users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE
    CHECK (char_length(btrim(email)) BETWEEN 3 AND 254),
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_lower_email
  ON public.users (lower(btrim(email)));

-- Server-side HttpOnly session store (stores SHA-256 hash of random cookie token)
CREATE TABLE IF NOT EXISTS public.sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash TEXT NOT NULL UNIQUE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON public.sessions (user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON public.sessions (expires_at);

-- Role-based shop membership
CREATE TABLE IF NOT EXISTS public.shop_members (
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('super_admin', 'owner', 'admin', 'staff')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (shop_id, user_id)
);

-- Upgrade existing installations cleanly to allow `super_admin`
ALTER TABLE public.shop_members DROP CONSTRAINT IF EXISTS shop_members_role_check;
ALTER TABLE public.shop_members ADD CONSTRAINT shop_members_role_check
  CHECK (role IN ('super_admin', 'owner', 'admin', 'staff'));

CREATE INDEX IF NOT EXISTS idx_shop_members_user_id
  ON public.shop_members (user_id);

-- Categories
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

-- Items (Products / Inventory)
CREATE TABLE IF NOT EXISTS public.items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  category_id UUID NOT NULL,
  name TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 120),
  cost_price NUMERIC(10, 2) NOT NULL CHECK (cost_price >= 0),
  selling_price NUMERIC(10, 2) NOT NULL CHECK (selling_price >= 0),
  in_stock BOOLEAN NOT NULL DEFAULT true,
  icon TEXT NOT NULL DEFAULT '🍽️' CHECK (char_length(icon) BETWEEN 1 AND 16),
  image_url TEXT CHECK (image_url IS NULL OR image_url ~* '^https?://'),
  is_demo BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (shop_id, category_id)
    REFERENCES public.categories (shop_id, id)
    ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_items_category_id ON public.items (category_id);

-- Orders
CREATE TABLE IF NOT EXISTS public.orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  token_number INTEGER NOT NULL CHECK (token_number >= 101),
  token_date DATE NOT NULL,
  customer_name TEXT CHECK (customer_name IS NULL OR char_length(customer_name) <= 100),
  customer_phone TEXT CHECK (customer_phone IS NULL OR char_length(customer_phone) <= 20),
  source TEXT NOT NULL CHECK (source IN ('QR', 'COUNTER')),
  subtotal NUMERIC(12, 2) NOT NULL CHECK (subtotal >= 0),
  discount NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (discount >= 0 AND discount <= subtotal),
  total_amount NUMERIC(12, 2) NOT NULL CHECK (total_amount >= 0),
  total_cost NUMERIC(12, 2) NOT NULL CHECK (total_cost >= 0),
  total_profit NUMERIC(12, 2) NOT NULL,
  payment_method TEXT CHECK (payment_method IS NULL OR payment_method IN ('CASH', 'UPI', 'OTHER')),
  payment_status TEXT NOT NULL DEFAULT 'UNPAID' CHECK (payment_status IN ('UNPAID', 'PAID')),
  order_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (order_status IN ('PENDING', 'PREPARING', 'READY', 'COMPLETED', 'CANCELLED')),
  idempotency_key TEXT CHECK (idempotency_key IS NULL OR char_length(idempotency_key) BETWEEN 8 AND 128),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ,
  archived_at TIMESTAMPTZ,
  UNIQUE (shop_id, token_date, token_number),
  CHECK (total_amount = round(subtotal - discount, 2)),
  CHECK (total_profit = round(total_amount - total_cost, 2))
);

CREATE INDEX IF NOT EXISTS idx_orders_created_at ON public.orders (shop_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_order_status ON public.orders (shop_id, order_status);
CREATE INDEX IF NOT EXISTS idx_orders_payment_status ON public.orders (shop_id, payment_status);
CREATE INDEX IF NOT EXISTS idx_orders_token_date ON public.orders (shop_id, token_date);
CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_shop_idempotency
  ON public.orders (shop_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_orders_archived_at
  ON public.orders (shop_id, archived_at)
  WHERE archived_at IS NOT NULL;

-- Immutable order line-item snapshots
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

CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON public.order_items (order_id);

-- Settings (counter PIN stored as scrypt hash via Node server)
CREATE TABLE IF NOT EXISTS public.settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL UNIQUE REFERENCES public.shops(id) ON DELETE CASCADE,
  shop_name TEXT NOT NULL CHECK (char_length(btrim(shop_name)) BETWEEN 1 AND 100),
  shop_logo_url TEXT CHECK (shop_logo_url IS NULL OR shop_logo_url ~* '^https?://'),
  payment_qr_url TEXT CHECK (payment_qr_url IS NULL OR payment_qr_url ~* '^https?://'),
  upi_id TEXT CHECK (upi_id IS NULL OR char_length(btrim(upi_id)) BETWEEN 3 AND 100),
  currency TEXT NOT NULL DEFAULT 'INR' CHECK (currency ~ '^[A-Z]{3}$'),
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata' CHECK (char_length(btrim(timezone)) BETWEEN 1 AND 64),
  opening_status BOOLEAN NOT NULL DEFAULT true,
  counter_pin_hash TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Atomic daily token counter (#101+)
CREATE TABLE IF NOT EXISTS public.daily_tokens (
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  token_date DATE NOT NULL,
  last_token_number INTEGER NOT NULL CHECK (last_token_number >= 100),
  PRIMARY KEY (shop_id, token_date)
);

-- Public order rate limiting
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

-- ----------------------------------------------------------------------------
-- 2. Atomic Order Creation Engine (executes inside ONE Neon HTTP transaction)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_order_atomic(
  p_shop_id UUID,
  p_source TEXT,
  p_items JSONB,
  p_idempotency_key TEXT,
  p_customer_name TEXT DEFAULT NULL,
  p_customer_phone TEXT DEFAULT NULL,
  p_discount NUMERIC DEFAULT 0,
  p_payment_status TEXT DEFAULT 'UNPAID',
  p_payment_method TEXT DEFAULT NULL,
  p_mark_completed BOOLEAN DEFAULT false,
  p_client_hash TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
AS $$
DECLARE
  v_timezone TEXT;
  v_currency TEXT;
  v_shop_name TEXT;
  v_opening_status BOOLEAN;
  v_token_date DATE;
  v_token_number INTEGER;
  v_idem TEXT := NULLIF(btrim(COALESCE(p_idempotency_key, '')), '');
  v_cust_name TEXT := NULLIF(btrim(COALESCE(p_customer_name, '')), '');
  v_cust_phone TEXT := NULLIF(btrim(COALESCE(p_customer_phone, '')), '');
  v_existing RECORD;
  v_elem JSONB;
  v_item_id UUID;
  v_qty_text TEXT;
  v_qty INTEGER;
  v_item_ids UUID[] := ARRAY[]::UUID[];
  v_merged_qty JSONB := '{}'::jsonb;
  v_item_row RECORD;
  v_subtotal NUMERIC(12, 2) := 0;
  v_total_cost NUMERIC(12, 2) := 0;
  v_discount NUMERIC(12, 2) := round(COALESCE(p_discount, 0), 2);
  v_total_amount NUMERIC(12, 2);
  v_total_profit NUMERIC(12, 2);
  v_order_id UUID;
  v_created_at TIMESTAMPTZ;
  v_order_status TEXT := 'PENDING';
  v_completed_at TIMESTAMPTZ := NULL;
  v_line_total NUMERIC(12, 2);
  v_line_profit NUMERIC(12, 2);
  v_recent_client INTEGER;
  v_recent_shop INTEGER;
BEGIN
  IF p_source NOT IN ('QR', 'COUNTER') THEN
    RAISE EXCEPTION 'Invalid order source.' USING ERRCODE = '22023';
  END IF;

  IF v_idem IS NOT NULL AND (char_length(v_idem) < 8 OR char_length(v_idem) > 128) THEN
    RAISE EXCEPTION 'Invalid idempotency key.' USING ERRCODE = '22023';
  END IF;

  IF v_cust_name IS NOT NULL AND char_length(v_cust_name) > 100 THEN
    RAISE EXCEPTION 'Customer name must be 100 characters or fewer.' USING ERRCODE = '22023';
  END IF;

  IF v_cust_phone IS NOT NULL THEN
    IF char_length(v_cust_phone) > 20 OR v_cust_phone !~ '^[+]?[0-9 ()-]{7,20}$' THEN
      RAISE EXCEPTION 'Invalid mobile number format.' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF v_idem IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(
      hashtextextended(p_shop_id::text || ':' || v_idem, 0)
    );

    SELECT id, source, token_number, token_date, subtotal, discount,
           total_amount, order_status, payment_status, payment_method, created_at
    INTO v_existing
    FROM public.orders
    WHERE shop_id = p_shop_id AND idempotency_key = v_idem;

    IF FOUND THEN
      IF v_existing.source <> p_source THEN
        RAISE EXCEPTION 'Idempotency key conflict.' USING ERRCODE = '22023';
      END IF;
      SELECT COALESCE(st.shop_name, s.name), COALESCE(st.currency, 'INR')
      INTO v_shop_name, v_currency
      FROM public.shops s
      LEFT JOIN public.settings st ON st.shop_id = s.id
      WHERE s.id = p_shop_id;

      RETURN jsonb_build_object(
        'order_id', v_existing.id,
        'token_number', v_existing.token_number,
        'token_date', v_existing.token_date,
        'shop_name', v_shop_name,
        'currency', v_currency,
        'subtotal', v_existing.subtotal,
        'discount', v_existing.discount,
        'total_amount', v_existing.total_amount,
        'order_status', v_existing.order_status,
        'payment_status', v_existing.payment_status,
        'payment_method', v_existing.payment_method,
        'created_at', v_existing.created_at,
        'duplicate', true
      );
    END IF;
  END IF;

  SELECT COALESCE(st.shop_name, s.name),
         COALESCE(st.currency, 'INR'),
         COALESCE(st.timezone, 'Asia/Kolkata'),
         COALESCE(st.opening_status, true)
  INTO v_shop_name, v_currency, v_timezone, v_opening_status
  FROM public.shops s
  LEFT JOIN public.settings st ON st.shop_id = s.id
  WHERE s.id = p_shop_id AND s.is_active = true;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Shop is unavailable.' USING ERRCODE = 'P0002';
  END IF;

  IF p_source = 'QR' AND NOT v_opening_status THEN
    RAISE EXCEPTION 'SHOP_CLOSED: Currently closed.' USING ERRCODE = 'P0001';
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' THEN
    RAISE EXCEPTION 'Order items must be a non-empty list.' USING ERRCODE = '22023';
  END IF;

  IF jsonb_array_length(p_items) < 1 OR jsonb_array_length(p_items) > 50 THEN
    RAISE EXCEPTION 'Order must contain between 1 and 50 items.' USING ERRCODE = '22023';
  END IF;

  FOR v_elem IN SELECT value FROM jsonb_array_elements(p_items)
  LOOP
    IF jsonb_typeof(v_elem) <> 'object' THEN
      RAISE EXCEPTION 'Invalid cart item payload.' USING ERRCODE = '22023';
    END IF;

    BEGIN
      v_item_id := (v_elem->>'item_id')::UUID;
    EXCEPTION WHEN others THEN
      RAISE EXCEPTION 'Invalid product identifier.' USING ERRCODE = '22023';
    END;

    IF v_item_id IS NULL OR jsonb_typeof(v_elem->'quantity') <> 'number' THEN
      RAISE EXCEPTION 'Invalid item or quantity.' USING ERRCODE = '22023';
    END IF;

    v_qty_text := v_elem->>'quantity';
    IF v_qty_text !~ '^[0-9]{1,2}$' THEN
      RAISE EXCEPTION 'Item quantity must be between 1 and 99.' USING ERRCODE = '22023';
    END IF;

    v_qty := v_qty_text::INTEGER;
    IF v_qty < 1 OR v_qty > 99 THEN
      RAISE EXCEPTION 'Item quantity must be between 1 and 99.' USING ERRCODE = '22023';
    END IF;

    IF v_merged_qty ? v_item_id::text THEN
      v_qty := (v_merged_qty->>v_item_id::text)::INTEGER + v_qty;
      IF v_qty > 99 THEN
        RAISE EXCEPTION 'Combined quantity per item cannot exceed 99.' USING ERRCODE = '22023';
      END IF;
    ELSE
      v_item_ids := array_append(v_item_ids, v_item_id);
    END IF;

    v_merged_qty := jsonb_set(v_merged_qty, ARRAY[v_item_id::text], to_jsonb(v_qty), true);
  END LOOP;

  IF p_source = 'QR' AND p_client_hash IS NOT NULL THEN
    DELETE FROM public.order_rate_limits
    WHERE shop_id = p_shop_id AND created_at < now() - interval '1 hour';

    SELECT count(*) INTO v_recent_client
    FROM public.order_rate_limits
    WHERE shop_id = p_shop_id
      AND client_hash = p_client_hash
      AND created_at >= now() - interval '5 minutes';

    IF v_recent_client >= 10 THEN
      RAISE EXCEPTION 'Too many orders placed recently. Please wait a moment.'
        USING ERRCODE = 'P0429';
    END IF;

    SELECT count(*) INTO v_recent_shop
    FROM public.order_rate_limits
    WHERE shop_id = p_shop_id
      AND created_at >= now() - interval '1 minute';

    IF v_recent_shop >= 60 THEN
      RAISE EXCEPTION 'High order volume right now. Please try again in a moment.'
        USING ERRCODE = 'P0429';
    END IF;

    INSERT INTO public.order_rate_limits (shop_id, client_hash)
    VALUES (p_shop_id, p_client_hash);
  END IF;

  FOR v_item_row IN
    SELECT i.id, i.name, i.cost_price, i.selling_price, i.in_stock
    FROM public.items i
    WHERE i.shop_id = p_shop_id AND i.id = ANY(v_item_ids)
    ORDER BY i.id ASC
    FOR SHARE
  LOOP
    IF NOT v_item_row.in_stock THEN
      RAISE EXCEPTION 'ITEM_UNAVAILABLE: "%" is sold out.', v_item_row.name
        USING ERRCODE = 'P0001';
    END IF;

    v_qty := (v_merged_qty->>v_item_row.id::text)::INTEGER;
    v_subtotal := v_subtotal + round(v_item_row.selling_price * v_qty, 2);
    v_total_cost := v_total_cost + round(v_item_row.cost_price * v_qty, 2);
    v_merged_qty := jsonb_set(
      v_merged_qty,
      ARRAY[v_item_row.id::text],
      jsonb_build_object(
        'qty', v_qty,
        'name', v_item_row.name,
        'unit_price', v_item_row.selling_price,
        'unit_cost', v_item_row.cost_price
      ),
      true
    );
  END LOOP;

  FOREACH v_item_id IN ARRAY v_item_ids
  LOOP
    IF jsonb_typeof(v_merged_qty->v_item_id::text) <> 'object' THEN
      RAISE EXCEPTION 'ITEM_MISSING: One or more items are no longer available.'
        USING ERRCODE = 'P0001';
    END IF;
  END LOOP;

  IF p_source = 'QR' THEN
    v_discount := 0;
  END IF;

  IF v_discount < 0 OR v_discount > v_subtotal THEN
    RAISE EXCEPTION 'Invalid discount amount.' USING ERRCODE = '22023';
  END IF;

  v_total_amount := round(v_subtotal - v_discount, 2);
  v_total_profit := round(v_total_amount - v_total_cost, 2);

  IF p_source = 'COUNTER' AND COALESCE(p_mark_completed, false) THEN
    v_order_status := 'COMPLETED';
    v_completed_at := now();
  END IF;

  v_token_date := (now() AT TIME ZONE v_timezone)::date;

  INSERT INTO public.daily_tokens (shop_id, token_date, last_token_number)
  VALUES (p_shop_id, v_token_date, 101)
  ON CONFLICT (shop_id, token_date)
  DO UPDATE SET last_token_number = public.daily_tokens.last_token_number + 1
  RETURNING last_token_number INTO v_token_number;

  INSERT INTO public.orders (
    shop_id, token_number, token_date, customer_name, customer_phone,
    source, subtotal, discount, total_amount, total_cost, total_profit,
    payment_method, payment_status, order_status, idempotency_key, completed_at
  )
  VALUES (
    p_shop_id, v_token_number, v_token_date, v_cust_name, v_cust_phone,
    p_source, v_subtotal, v_discount, v_total_amount, v_total_cost, v_total_profit,
    p_payment_method, p_payment_status, v_order_status, v_idem, v_completed_at
  )
  RETURNING id, created_at INTO v_order_id, v_created_at;

  FOREACH v_item_id IN ARRAY v_item_ids
  LOOP
    v_elem := v_merged_qty->v_item_id::text;
    v_qty := (v_elem->>'qty')::INTEGER;
    v_line_total := round((v_elem->>'unit_price')::NUMERIC * v_qty, 2);
    v_line_profit := round(
      ((v_elem->>'unit_price')::NUMERIC - (v_elem->>'unit_cost')::NUMERIC) * v_qty,
      2
    );

    INSERT INTO public.order_items (
      order_id, item_id, item_name, quantity, unit_price, unit_cost, line_total, line_profit
    )
    VALUES (
      v_order_id, v_item_id, v_elem->>'name', v_qty,
      (v_elem->>'unit_price')::NUMERIC, (v_elem->>'unit_cost')::NUMERIC,
      v_line_total, v_line_profit
    );
  END LOOP;

  RETURN jsonb_build_object(
    'order_id', v_order_id,
    'token_number', v_token_number,
    'token_date', v_token_date,
    'shop_name', v_shop_name,
    'currency', v_currency,
    'subtotal', v_subtotal,
    'discount', v_discount,
    'total_amount', v_total_amount,
    'order_status', v_order_status,
    'payment_status', p_payment_status,
    'payment_method', p_payment_method,
    'created_at', v_created_at,
    'duplicate', false
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 3. Order Status Transition & Payment Functions (row-locked, atomic)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.update_order_status_atomic(
  p_shop_id UUID,
  p_order_id UUID,
  p_expected_status TEXT,
  p_new_status TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
AS $$
DECLARE
  v_expected TEXT := upper(btrim(COALESCE(p_expected_status, '')));
  v_next TEXT := upper(btrim(COALESCE(p_new_status, '')));
  v_current RECORD;
  v_updated RECORD;
  v_allowed BOOLEAN;
BEGIN
  IF v_next NOT IN ('PENDING', 'PREPARING', 'READY', 'COMPLETED', 'CANCELLED') THEN
    RAISE EXCEPTION 'Invalid target order status.' USING ERRCODE = '22023';
  END IF;

  SELECT id, order_status
  INTO v_current
  FROM public.orders
  WHERE id = p_order_id AND shop_id = p_shop_id AND archived_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found.' USING ERRCODE = 'P0002';
  END IF;

  IF v_current.order_status <> v_expected THEN
    RAISE EXCEPTION 'ORDER_CONFLICT: Already updated to %.', v_current.order_status
      USING ERRCODE = '40001';
  END IF;

  v_allowed := (
    (v_current.order_status = 'PENDING'   AND v_next IN ('PREPARING', 'CANCELLED')) OR
    (v_current.order_status = 'PREPARING' AND v_next IN ('READY', 'CANCELLED')) OR
    (v_current.order_status = 'READY'     AND v_next IN ('COMPLETED', 'CANCELLED'))
  );

  IF NOT v_allowed THEN
    RAISE EXCEPTION 'Cannot change order from % to %.', v_current.order_status, v_next
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.orders
  SET order_status = v_next,
      completed_at = CASE WHEN v_next = 'COMPLETED' THEN now() ELSE completed_at END
  WHERE id = p_order_id AND shop_id = p_shop_id
  RETURNING id, order_status, payment_status, payment_method, completed_at, updated_at
  INTO v_updated;

  RETURN jsonb_build_object(
    'id', v_updated.id,
    'order_status', v_updated.order_status,
    'payment_status', v_updated.payment_status,
    'payment_method', v_updated.payment_method,
    'completed_at', v_updated.completed_at,
    'updated_at', v_updated.updated_at
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 4. Analytics Aggregation Function (server-side PostgreSQL aggregation)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_shop_analytics_data(
  p_shop_id UUID,
  p_is_admin BOOLEAN,
  p_start_date DATE DEFAULT NULL,
  p_end_date DATE DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  v_summary JSONB;
  v_top_products JSONB;
  v_category_sales JSONB;
  v_daily_series JSONB;
BEGIN
  IF p_start_date IS NOT NULL AND p_end_date IS NOT NULL AND p_start_date > p_end_date THEN
    RAISE EXCEPTION 'Start date cannot be after end date.' USING ERRCODE = '22023';
  END IF;

  WITH scoped_orders AS (
    SELECT *
    FROM public.orders o
    WHERE o.shop_id = p_shop_id
      AND o.archived_at IS NULL
      AND (p_start_date IS NULL OR o.token_date >= p_start_date)
      AND (p_end_date IS NULL OR o.token_date <= p_end_date)
  )
  SELECT jsonb_build_object(
    'gross_revenue', COALESCE(round(sum(total_amount) FILTER (WHERE order_status <> 'CANCELLED'), 2), 0),
    'total_cost', CASE WHEN p_is_admin THEN COALESCE(round(sum(total_cost) FILTER (WHERE order_status <> 'CANCELLED'), 2), 0) ELSE 0 END,
    'net_profit', CASE WHEN p_is_admin THEN COALESCE(round(sum(total_profit) FILTER (WHERE order_status <> 'CANCELLED'), 2), 0) ELSE 0 END,
    'total_discount', COALESCE(round(sum(discount) FILTER (WHERE order_status <> 'CANCELLED'), 2), 0),
    'total_orders', count(*) FILTER (WHERE order_status <> 'CANCELLED'),
    'all_orders_count', count(*),
    'cancelled_orders', count(*) FILTER (WHERE order_status = 'CANCELLED'),
    'pending_orders', count(*) FILTER (WHERE order_status = 'PENDING'),
    'preparing_orders', count(*) FILTER (WHERE order_status = 'PREPARING'),
    'ready_orders', count(*) FILTER (WHERE order_status = 'READY'),
    'completed_orders', count(*) FILTER (WHERE order_status = 'COMPLETED'),
    'cash_sales', COALESCE(round(sum(total_amount) FILTER (WHERE order_status <> 'CANCELLED' AND payment_status = 'PAID' AND payment_method = 'CASH'), 2), 0),
    'upi_sales', COALESCE(round(sum(total_amount) FILTER (WHERE order_status <> 'CANCELLED' AND payment_status = 'PAID' AND payment_method = 'UPI'), 2), 0),
    'other_sales', COALESCE(round(sum(total_amount) FILTER (WHERE order_status <> 'CANCELLED' AND payment_status = 'PAID' AND payment_method = 'OTHER'), 2), 0),
    'unpaid_amount', COALESCE(round(sum(total_amount) FILTER (WHERE order_status <> 'CANCELLED' AND payment_status = 'UNPAID'), 2), 0),
    'average_order_value', CASE
      WHEN count(*) FILTER (WHERE order_status <> 'CANCELLED') > 0 THEN
        round(sum(total_amount) FILTER (WHERE order_status <> 'CANCELLED') / count(*) FILTER (WHERE order_status <> 'CANCELLED'), 2)
      ELSE 0
    END
  )
  INTO v_summary
  FROM scoped_orders;

  WITH line_agg AS (
    SELECT oi.item_name,
           sum(oi.quantity)::INTEGER AS quantity_sold,
           round(sum(oi.line_total), 2) AS revenue,
           round(sum(oi.unit_cost * oi.quantity), 2) AS cost,
           round(sum(oi.line_profit), 2) AS profit
    FROM public.order_items oi
    INNER JOIN public.orders o ON o.id = oi.order_id
    WHERE o.shop_id = p_shop_id
      AND o.archived_at IS NULL
      AND o.order_status <> 'CANCELLED'
      AND (p_start_date IS NULL OR o.token_date >= p_start_date)
      AND (p_end_date IS NULL OR o.token_date <= p_end_date)
    GROUP BY oi.item_name
    ORDER BY sum(oi.quantity) DESC, sum(oi.line_total) DESC
    LIMIT 10
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'item_name', item_name,
    'quantity_sold', quantity_sold,
    'revenue', revenue,
    'cost', CASE WHEN p_is_admin THEN cost ELSE 0 END,
    'profit', CASE WHEN p_is_admin THEN profit ELSE 0 END
  )), '[]'::jsonb)
  INTO v_top_products
  FROM line_agg;

  WITH cat_agg AS (
    SELECT COALESCE(c.name, 'Deleted / Other') AS category_name,
           sum(oi.quantity)::INTEGER AS quantity_sold,
           round(sum(oi.line_total), 2) AS revenue,
           round(sum(oi.line_profit), 2) AS profit
    FROM public.order_items oi
    INNER JOIN public.orders o ON o.id = oi.order_id
    LEFT JOIN public.items i ON i.id = oi.item_id
    LEFT JOIN public.categories c ON c.id = i.category_id
    WHERE o.shop_id = p_shop_id
      AND o.archived_at IS NULL
      AND o.order_status <> 'CANCELLED'
      AND (p_start_date IS NULL OR o.token_date >= p_start_date)
      AND (p_end_date IS NULL OR o.token_date <= p_end_date)
    GROUP BY COALESCE(c.name, 'Deleted / Other')
    ORDER BY sum(oi.line_total) DESC
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'category_name', category_name,
    'quantity_sold', quantity_sold,
    'revenue', revenue,
    'profit', CASE WHEN p_is_admin THEN profit ELSE 0 END
  )), '[]'::jsonb)
  INTO v_category_sales
  FROM cat_agg;

  WITH daily_agg AS (
    SELECT o.token_date,
           count(*) FILTER (WHERE o.order_status <> 'CANCELLED')::INTEGER AS orders,
           COALESCE(round(sum(o.total_amount) FILTER (WHERE o.order_status <> 'CANCELLED'), 2), 0) AS revenue,
           COALESCE(round(sum(o.total_cost) FILTER (WHERE o.order_status <> 'CANCELLED'), 2), 0) AS cost,
           COALESCE(round(sum(o.total_profit) FILTER (WHERE o.order_status <> 'CANCELLED'), 2), 0) AS profit
    FROM public.orders o
    WHERE o.shop_id = p_shop_id
      AND o.archived_at IS NULL
      AND (p_start_date IS NULL OR o.token_date >= p_start_date)
      AND (p_end_date IS NULL OR o.token_date <= p_end_date)
    GROUP BY o.token_date
    ORDER BY o.token_date DESC
    LIMIT 90
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'date', token_date,
    'orders', orders,
    'revenue', revenue,
    'cost', CASE WHEN p_is_admin THEN cost ELSE 0 END,
    'profit', CASE WHEN p_is_admin THEN profit ELSE 0 END
  ) ORDER BY token_date ASC), '[]'::jsonb)
  INTO v_daily_series
  FROM daily_agg;

  RETURN jsonb_build_object(
    'summary', v_summary,
    'top_products', v_top_products,
    'category_sales', v_category_sales,
    'daily_series', v_daily_series,
    'includes_cost_profit', p_is_admin
  );
END;
$$;
