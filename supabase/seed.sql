-- ============================================================================
-- KitePOS Seed SQL (idempotent initial testing data)
-- ============================================================================
-- Run AFTER 001_initial_schema.sql and 002_rls_and_rpcs.sql.
-- Sample categories & items are tagged `is_demo = true` so admins can remove
-- them cleanly from Settings before going live.
-- ============================================================================

DO $$
DECLARE
  v_shop_id UUID;
  v_bev_id UUID;
  v_snk_id UUID;
BEGIN
  -- 1. Default shop
  INSERT INTO public.shops (slug, name, is_active)
  VALUES ('default', 'KitePOS Café', true)
  ON CONFLICT (slug) DO UPDATE SET slug = EXCLUDED.slug
  RETURNING id INTO v_shop_id;

  -- 2. Default shop settings
  INSERT INTO public.settings (shop_id, shop_name, currency, timezone, opening_status)
  VALUES (v_shop_id, 'KitePOS Café', 'INR', 'Asia/Kolkata', true)
  ON CONFLICT (shop_id) DO NOTHING;

  -- 3. Sample categories
  INSERT INTO public.categories (shop_id, name, sort_order, is_demo)
  VALUES (v_shop_id, 'Beverages', 1, true)
  ON CONFLICT (shop_id, lower(btrim(name))) DO UPDATE SET is_demo = public.categories.is_demo
  RETURNING id INTO v_bev_id;

  INSERT INTO public.categories (shop_id, name, sort_order, is_demo)
  VALUES (v_shop_id, 'Snacks', 2, true)
  ON CONFLICT (shop_id, lower(btrim(name))) DO UPDATE SET is_demo = public.categories.is_demo
  RETURNING id INTO v_snk_id;

  -- 4. Five sample products (insert only if name does not already exist in shop)
  INSERT INTO public.items (shop_id, category_id, name, cost_price, selling_price, in_stock, icon, is_demo)
  SELECT v_shop_id, v.category_id, v.name, v.cost_price, v.selling_price, true, v.icon, true
  FROM (
    VALUES
      (v_bev_id, 'Masala Tea',   5.00, 15.00, '🍵'),
      (v_bev_id, 'Coffee',      10.00, 25.00, '☕'),
      (v_snk_id, 'Veg Sandwich',25.00, 50.00, '🥪'),
      (v_snk_id, 'Samosa',       8.00, 15.00, '🥟'),
      (v_bev_id, 'Cold Coffee', 20.00, 45.00, '🥤')
  ) AS v(category_id, name, cost_price, selling_price, icon)
  WHERE NOT EXISTS (
    SELECT 1
    FROM public.items i
    WHERE i.shop_id = v_shop_id
      AND lower(btrim(i.name)) = lower(btrim(v.name))
  );
END $$;
