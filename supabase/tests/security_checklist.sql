-- ============================================================================
-- KitePOS Post-Migration Verification Script
-- Run in Supabase Dashboard → SQL Editor after migrations 001–006 & seed.sql.
-- Raises an exception if any security invariant is violated.
-- ============================================================================

DO $$
DECLARE
  v_missing_rls TEXT;
  v_bad_grants TEXT;
  v_public_menu JSONB;
  v_first_item JSONB;
  v_tables_count INTEGER;
BEGIN
  -- 1. Confirm RLS is enabled on EVERY public application table
  SELECT string_agg(tablename, ', ')
  INTO v_missing_rls
  FROM pg_tables
  WHERE schemaname = 'public'
    AND tablename IN (
      'shops', 'shop_members', 'categories', 'items',
      'orders', 'order_items', 'settings', 'daily_tokens', 'order_rate_limits'
    )
    AND rowsecurity = false;

  IF v_missing_rls IS NOT NULL THEN
    RAISE EXCEPTION 'RLS NOT ENABLED ON: %', v_missing_rls;
  END IF;

  SELECT count(*) INTO v_tables_count
  FROM pg_tables
  WHERE schemaname = 'public'
    AND tablename IN (
      'shops', 'shop_members', 'categories', 'items',
      'orders', 'order_items', 'settings', 'daily_tokens', 'order_rate_limits'
    );

  IF v_tables_count <> 9 THEN
    RAISE EXCEPTION 'Expected 9 core tables, found %', v_tables_count;
  END IF;

  -- 2. Confirm direct client UPDATE policy on orders was dropped (migration 004)
  IF EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'orders'
      AND policyname = 'orders_member_update'
  ) THEN
    RAISE EXCEPTION 'Insecure policy orders_member_update still exists!';
  END IF;

  -- 3. Confirm admin RPCs are NOT executable by anon
  SELECT string_agg(p.proname, ', ')
  INTO v_bad_grants
  FROM pg_proc p
  INNER JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.proname IN (
      '_create_order_internal',
      'create_counter_order',
      'update_order_status',
      'record_order_payment',
      'update_shop_settings',
      'update_payment_qr_url',
      'set_counter_pin',
      'verify_counter_pin',
      'remove_demo_data',
      'get_shop_analytics',
      'get_archive_summary',
      'archive_old_orders',
      'purge_archived_orders',
      'get_my_shop_context'
    )
    AND has_function_privilege('anon', p.oid, 'EXECUTE');

  IF v_bad_grants IS NOT NULL THEN
    RAISE EXCEPTION 'anon unexpectedly has EXECUTE on: %', v_bad_grants;
  END IF;

  -- 4. Confirm get_public_menu omits cost_price
  v_public_menu := public.get_public_menu('default');
  IF v_public_menu IS NOT NULL AND jsonb_array_length(v_public_menu->'items') > 0 THEN
    v_first_item := (v_public_menu->'items')->0;
    IF v_first_item ? 'cost_price' THEN
      RAISE EXCEPTION 'get_public_menu leaked cost_price!';
    END IF;
  END IF;

  -- 5. Confirm get_public_shop_config omits counter_pin_hash
  IF (public.get_public_shop_config('default')) ? 'counter_pin_hash' THEN
    RAISE EXCEPTION 'get_public_shop_config leaked counter_pin_hash!';
  END IF;

  RAISE NOTICE 'ALL KITEPOS SECURITY INVARIANTS PASSED (9/9 RLS tables, 0 bad anon grants).';
END $$;
