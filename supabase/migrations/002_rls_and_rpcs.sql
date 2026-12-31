-- ============================================================================
-- KitePOS Migration 002: Row Level Security (RLS) & Core Auth/Config RPCs
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Authorization helper functions (SECURITY DEFINER to avoid recursive RLS)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_shop_member(p_shop_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.shop_members sm
    WHERE sm.shop_id = p_shop_id
      AND sm.user_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.is_shop_admin(p_shop_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.shop_members sm
    WHERE sm.shop_id = p_shop_id
      AND sm.user_id = auth.uid()
      AND sm.role IN ('owner', 'admin')
  );
$$;

REVOKE ALL ON FUNCTION public.is_shop_member(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_shop_admin(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_shop_member(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_shop_admin(UUID) TO authenticated;

-- ----------------------------------------------------------------------------
-- Enable RLS on ALL tables
-- ----------------------------------------------------------------------------
ALTER TABLE public.shops ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shop_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_rate_limits ENABLE ROW LEVEL SECURITY;

-- Protect sensitive columns from direct client access even for admins
REVOKE SELECT (counter_pin_hash), INSERT (counter_pin_hash), UPDATE (counter_pin_hash)
  ON public.settings FROM anon, authenticated;
REVOKE ALL ON public.daily_tokens FROM anon, authenticated;
REVOKE ALL ON public.order_rate_limits FROM anon, authenticated;

-- ----------------------------------------------------------------------------
-- shops policies
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS shops_member_select ON public.shops;
CREATE POLICY shops_member_select
  ON public.shops FOR SELECT
  TO authenticated
  USING (public.is_shop_member(id));

-- ----------------------------------------------------------------------------
-- shop_members policies
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS shop_members_self_or_admin_select ON public.shop_members;
CREATE POLICY shop_members_self_or_admin_select
  ON public.shop_members FOR SELECT
  TO authenticated
  USING (user_id = auth.uid() OR public.is_shop_admin(shop_id));

DROP POLICY IF EXISTS shop_members_admin_insert ON public.shop_members;
CREATE POLICY shop_members_admin_insert
  ON public.shop_members FOR INSERT
  TO authenticated
  WITH CHECK (public.is_shop_admin(shop_id));

DROP POLICY IF EXISTS shop_members_admin_update ON public.shop_members;
CREATE POLICY shop_members_admin_update
  ON public.shop_members FOR UPDATE
  TO authenticated
  USING (public.is_shop_admin(shop_id))
  WITH CHECK (public.is_shop_admin(shop_id));

DROP POLICY IF EXISTS shop_members_admin_delete ON public.shop_members;
CREATE POLICY shop_members_admin_delete
  ON public.shop_members FOR DELETE
  TO authenticated
  USING (public.is_shop_admin(shop_id));

-- ----------------------------------------------------------------------------
-- categories policies (public menu reads via get_public_menu RPC)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS categories_member_select ON public.categories;
CREATE POLICY categories_member_select
  ON public.categories FOR SELECT
  TO authenticated
  USING (public.is_shop_member(shop_id));

DROP POLICY IF EXISTS categories_admin_insert ON public.categories;
CREATE POLICY categories_admin_insert
  ON public.categories FOR INSERT
  TO authenticated
  WITH CHECK (public.is_shop_admin(shop_id));

DROP POLICY IF EXISTS categories_admin_update ON public.categories;
CREATE POLICY categories_admin_update
  ON public.categories FOR UPDATE
  TO authenticated
  USING (public.is_shop_admin(shop_id))
  WITH CHECK (public.is_shop_admin(shop_id));

DROP POLICY IF EXISTS categories_admin_delete ON public.categories;
CREATE POLICY categories_admin_delete
  ON public.categories FOR DELETE
  TO authenticated
  USING (public.is_shop_admin(shop_id));

-- ----------------------------------------------------------------------------
-- items policies (cost_price protected: public menu uses get_public_menu RPC)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS items_member_select ON public.items;
CREATE POLICY items_member_select
  ON public.items FOR SELECT
  TO authenticated
  USING (public.is_shop_member(shop_id));

DROP POLICY IF EXISTS items_admin_insert ON public.items;
CREATE POLICY items_admin_insert
  ON public.items FOR INSERT
  TO authenticated
  WITH CHECK (public.is_shop_admin(shop_id));

DROP POLICY IF EXISTS items_admin_update ON public.items;
CREATE POLICY items_admin_update
  ON public.items FOR UPDATE
  TO authenticated
  USING (public.is_shop_admin(shop_id))
  WITH CHECK (public.is_shop_admin(shop_id));

DROP POLICY IF EXISTS items_admin_delete ON public.items;
CREATE POLICY items_admin_delete
  ON public.items FOR DELETE
  TO authenticated
  USING (public.is_shop_admin(shop_id));

-- ----------------------------------------------------------------------------
-- settings policies (PIN hash inaccessible; updated via RPC)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS settings_member_select ON public.settings;
CREATE POLICY settings_member_select
  ON public.settings FOR SELECT
  TO authenticated
  USING (public.is_shop_member(shop_id));

DROP POLICY IF EXISTS settings_admin_update ON public.settings;
CREATE POLICY settings_admin_update
  ON public.settings FOR UPDATE
  TO authenticated
  USING (public.is_shop_admin(shop_id))
  WITH CHECK (public.is_shop_admin(shop_id));

-- ----------------------------------------------------------------------------
-- orders & order_items policies (inserts/deletes happen strictly via RPCs)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS orders_member_select ON public.orders;
CREATE POLICY orders_member_select
  ON public.orders FOR SELECT
  TO authenticated
  USING (public.is_shop_member(shop_id));

DROP POLICY IF EXISTS orders_member_update ON public.orders;
CREATE POLICY orders_member_update
  ON public.orders FOR UPDATE
  TO authenticated
  USING (public.is_shop_member(shop_id))
  WITH CHECK (public.is_shop_member(shop_id));

DROP POLICY IF EXISTS order_items_member_select ON public.order_items;
CREATE POLICY order_items_member_select
  ON public.order_items FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.orders o
      WHERE o.id = order_items.order_id
        AND public.is_shop_member(o.shop_id)
    )
  );

-- ----------------------------------------------------------------------------
-- RPC 1: Public shop configuration (no secrets, no PIN hash)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_public_shop_config(
  p_shop_slug TEXT DEFAULT 'default'
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_result JSONB;
BEGIN
  SELECT jsonb_build_object(
    'shop_id', s.id,
    'shop_slug', s.slug,
    'shop_name', COALESCE(st.shop_name, s.name),
    'shop_logo_url', st.shop_logo_url,
    'payment_qr_url', st.payment_qr_url,
    'currency', COALESCE(st.currency, 'INR'),
    'timezone', COALESCE(st.timezone, 'Asia/Kolkata'),
    'opening_status', COALESCE(st.opening_status, true)
  )
  INTO v_result
  FROM public.shops s
  LEFT JOIN public.settings st ON st.shop_id = s.id
  WHERE s.slug = btrim(COALESCE(p_shop_slug, 'default'))
    AND s.is_active = true;

  RETURN v_result;
END;
$$;

-- ----------------------------------------------------------------------------
-- RPC 2: Public menu (explicitly omits cost_price & internal fields)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_public_menu(
  p_shop_slug TEXT DEFAULT 'default'
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_shop JSONB;
  v_shop_id UUID;
  v_categories JSONB;
  v_items JSONB;
BEGIN
  v_shop := public.get_public_shop_config(p_shop_slug);
  IF v_shop IS NULL THEN
    RETURN NULL;
  END IF;

  v_shop_id := (v_shop->>'shop_id')::UUID;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', c.id,
        'name', c.name,
        'sort_order', c.sort_order
      )
      ORDER BY c.sort_order ASC, c.name ASC
    ),
    '[]'::jsonb
  )
  INTO v_categories
  FROM public.categories c
  WHERE c.shop_id = v_shop_id;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', i.id,
        'category_id', i.category_id,
        'name', i.name,
        'selling_price', i.selling_price,
        'in_stock', i.in_stock,
        'icon', i.icon,
        'image_url', i.image_url
      )
      ORDER BY i.name ASC
    ),
    '[]'::jsonb
  )
  INTO v_items
  FROM public.items i
  WHERE i.shop_id = v_shop_id;

  RETURN jsonb_build_object(
    'shop', v_shop,
    'categories', v_categories,
    'items', v_items
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- RPC 3: Authenticated shop context & role for admin shell
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_my_shop_context(
  p_shop_slug TEXT DEFAULT 'default'
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_result JSONB;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '28000';
  END IF;

  SELECT jsonb_build_object(
    'shop_id', s.id,
    'shop_slug', s.slug,
    'role', sm.role,
    'shop_name', COALESCE(st.shop_name, s.name),
    'shop_logo_url', st.shop_logo_url,
    'payment_qr_url', st.payment_qr_url,
    'currency', COALESCE(st.currency, 'INR'),
    'timezone', COALESCE(st.timezone, 'Asia/Kolkata'),
    'opening_status', COALESCE(st.opening_status, true),
    'has_counter_pin', (st.counter_pin_hash IS NOT NULL),
    'updated_at', st.updated_at
  )
  INTO v_result
  FROM public.shops s
  INNER JOIN public.shop_members sm
    ON sm.shop_id = s.id AND sm.user_id = v_uid
  LEFT JOIN public.settings st ON st.shop_id = s.id
  WHERE s.slug = btrim(COALESCE(p_shop_slug, 'default'))
    AND s.is_active = true;

  RETURN v_result;
END;
$$;

-- ----------------------------------------------------------------------------
-- RPC 4: Update shop settings (admin/owner only)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.update_shop_settings(
  p_shop_id UUID,
  p_shop_name TEXT,
  p_shop_logo_url TEXT DEFAULT NULL,
  p_currency TEXT DEFAULT 'INR',
  p_timezone TEXT DEFAULT 'Asia/Kolkata',
  p_opening_status BOOLEAN DEFAULT true
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_name TEXT := btrim(COALESCE(p_shop_name, ''));
  v_logo TEXT := NULLIF(btrim(COALESCE(p_shop_logo_url, '')), '');
  v_currency TEXT := upper(btrim(COALESCE(p_currency, 'INR')));
  v_timezone TEXT := btrim(COALESCE(p_timezone, 'Asia/Kolkata'));
BEGIN
  IF NOT public.is_shop_admin(p_shop_id) THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501';
  END IF;

  IF char_length(v_name) < 1 OR char_length(v_name) > 100 THEN
    RAISE EXCEPTION 'Shop name must be between 1 and 100 characters' USING ERRCODE = '22023';
  END IF;

  IF v_logo IS NOT NULL AND v_logo !~* '^https?://' THEN
    RAISE EXCEPTION 'Shop logo URL must start with http:// or https://' USING ERRCODE = '22023';
  END IF;

  IF v_currency !~ '^[A-Z]{3}$' THEN
    RAISE EXCEPTION 'Currency must be a 3-letter ISO code (e.g. INR)' USING ERRCODE = '22023';
  END IF;

  -- Validate timezone against pg_timezone_names
  IF NOT EXISTS (SELECT 1 FROM pg_timezone_names WHERE name = v_timezone) THEN
    RAISE EXCEPTION 'Invalid timezone: %', v_timezone USING ERRCODE = '22023';
  END IF;

  UPDATE public.shops
  SET name = v_name
  WHERE id = p_shop_id;

  INSERT INTO public.settings (
    shop_id, shop_name, shop_logo_url, currency, timezone, opening_status
  )
  VALUES (
    p_shop_id, v_name, v_logo, v_currency, v_timezone, COALESCE(p_opening_status, true)
  )
  ON CONFLICT (shop_id) DO UPDATE SET
    shop_name = EXCLUDED.shop_name,
    shop_logo_url = EXCLUDED.shop_logo_url,
    currency = EXCLUDED.currency,
    timezone = EXCLUDED.timezone,
    opening_status = EXCLUDED.opening_status;

  RETURN (
    SELECT jsonb_build_object(
      'shop_id', st.shop_id,
      'shop_name', st.shop_name,
      'shop_logo_url', st.shop_logo_url,
      'payment_qr_url', st.payment_qr_url,
      'currency', st.currency,
      'timezone', st.timezone,
      'opening_status', st.opening_status,
      'has_counter_pin', (st.counter_pin_hash IS NOT NULL),
      'updated_at', st.updated_at
    )
    FROM public.settings st
    WHERE st.shop_id = p_shop_id
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- RPC 5: Optional counter screen-lock PIN (bcrypt-hashed, NOT auth replacement)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_counter_pin(
  p_shop_id UUID,
  p_pin TEXT DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_pin TEXT := NULLIF(btrim(COALESCE(p_pin, '')), '');
BEGIN
  IF NOT public.is_shop_admin(p_shop_id) THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501';
  END IF;

  IF v_pin IS NULL THEN
    UPDATE public.settings
    SET counter_pin_hash = NULL
    WHERE shop_id = p_shop_id;
    RETURN false;
  END IF;

  IF v_pin !~ '^[0-9]{4,6}$' THEN
    RAISE EXCEPTION 'Counter PIN must be 4 to 6 digits' USING ERRCODE = '22023';
  END IF;

  UPDATE public.settings
  SET counter_pin_hash = crypt(v_pin, gen_salt('bf', 10))
  WHERE shop_id = p_shop_id;

  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.verify_counter_pin(
  p_shop_id UUID,
  p_pin TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_hash TEXT;
BEGIN
  IF NOT public.is_shop_member(p_shop_id) THEN
    RAISE EXCEPTION 'Shop access required' USING ERRCODE = '42501';
  END IF;

  SELECT counter_pin_hash INTO v_hash
  FROM public.settings
  WHERE shop_id = p_shop_id;

  IF v_hash IS NULL THEN
    RETURN true;
  END IF;

  RETURN (crypt(btrim(COALESCE(p_pin, '')), v_hash) = v_hash);
END;
$$;

-- ----------------------------------------------------------------------------
-- RPC 6: Remove demo sample records safely before production (admin/owner only)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.remove_demo_data(p_shop_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deleted_items INTEGER := 0;
  v_deleted_categories INTEGER := 0;
BEGIN
  IF NOT public.is_shop_admin(p_shop_id) THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501';
  END IF;

  -- Historical order_items snapshots remain intact (item_id becomes NULL via FK)
  DELETE FROM public.items
  WHERE shop_id = p_shop_id
    AND is_demo = true;
  GET DIAGNOSTICS v_deleted_items = ROW_COUNT;

  -- Delete only demo categories that have no remaining items
  DELETE FROM public.categories c
  WHERE c.shop_id = p_shop_id
    AND c.is_demo = true
    AND NOT EXISTS (
      SELECT 1 FROM public.items i WHERE i.category_id = c.id
    );
  GET DIAGNOSTICS v_deleted_categories = ROW_COUNT;

  RETURN jsonb_build_object(
    'deleted_items', v_deleted_items,
    'deleted_categories', v_deleted_categories
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- Explicit RPC execute grants
-- ----------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.get_public_shop_config(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_public_menu(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_my_shop_context(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.update_shop_settings(UUID, TEXT, TEXT, TEXT, TEXT, BOOLEAN) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.set_counter_pin(UUID, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.verify_counter_pin(UUID, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.remove_demo_data(UUID) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.get_public_shop_config(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_menu(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_shop_context(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_shop_settings(UUID, TEXT, TEXT, TEXT, TEXT, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_counter_pin(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.verify_counter_pin(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.remove_demo_data(UUID) TO authenticated;
