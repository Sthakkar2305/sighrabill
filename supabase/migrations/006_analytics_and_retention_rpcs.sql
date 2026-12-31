-- ============================================================================
-- KitePOS Migration 006: Database-Side Analytics, CSV Export Queries,
--                        & 30-Day Historical Order Archive / Purge RPCs
-- ============================================================================

-- ----------------------------------------------------------------------------
-- RPC 1: get_shop_analytics (strictly non-archived orders in date range)
-- Note: `p_start_date` and `p_end_date` match `orders.token_date` (shop TZ).
-- Pass NULL for both to query All Time.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_shop_analytics(
  p_shop_id UUID,
  p_start_date DATE DEFAULT NULL,
  p_end_date DATE DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_summary JSONB;
  v_top_products JSONB;
  v_category_sales JSONB;
  v_daily_series JSONB;
  v_is_admin BOOLEAN;
BEGIN
  IF NOT public.is_shop_member(p_shop_id) THEN
    RAISE EXCEPTION 'Shop access required.' USING ERRCODE = '42501';
  END IF;

  IF p_start_date IS NOT NULL AND p_end_date IS NOT NULL AND p_start_date > p_end_date THEN
    RAISE EXCEPTION 'Start date cannot be after end date.' USING ERRCODE = '22023';
  END IF;

  v_is_admin := public.is_shop_admin(p_shop_id);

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
    'total_cost', CASE
      WHEN v_is_admin THEN COALESCE(round(sum(total_cost) FILTER (WHERE order_status <> 'CANCELLED'), 2), 0)
      ELSE 0
    END,
    'net_profit', CASE
      WHEN v_is_admin THEN COALESCE(round(sum(total_profit) FILTER (WHERE order_status <> 'CANCELLED'), 2), 0)
      ELSE 0
    END,
    'total_discount', COALESCE(round(sum(discount) FILTER (WHERE order_status <> 'CANCELLED'), 2), 0),
    'total_orders', count(*) FILTER (WHERE order_status <> 'CANCELLED'),
    'all_orders_count', count(*),
    'cancelled_orders', count(*) FILTER (WHERE order_status = 'CANCELLED'),
    'pending_orders', count(*) FILTER (WHERE order_status = 'PENDING'),
    'preparing_orders', count(*) FILTER (WHERE order_status = 'PREPARING'),
    'ready_orders', count(*) FILTER (WHERE order_status = 'READY'),
    'completed_orders', count(*) FILTER (WHERE order_status = 'COMPLETED'),
    'cash_sales', COALESCE(round(sum(total_amount) FILTER (
      WHERE order_status <> 'CANCELLED' AND payment_status = 'PAID' AND payment_method = 'CASH'
    ), 2), 0),
    'upi_sales', COALESCE(round(sum(total_amount) FILTER (
      WHERE order_status <> 'CANCELLED' AND payment_status = 'PAID' AND payment_method = 'UPI'
    ), 2), 0),
    'other_sales', COALESCE(round(sum(total_amount) FILTER (
      WHERE order_status <> 'CANCELLED' AND payment_status = 'PAID' AND payment_method = 'OTHER'
    ), 2), 0),
    'unpaid_amount', COALESCE(round(sum(total_amount) FILTER (
      WHERE order_status <> 'CANCELLED' AND payment_status = 'UNPAID'
    ), 2), 0),
    'average_order_value', CASE
      WHEN count(*) FILTER (WHERE order_status <> 'CANCELLED') > 0 THEN
        round(
          sum(total_amount) FILTER (WHERE order_status <> 'CANCELLED')
          / count(*) FILTER (WHERE order_status <> 'CANCELLED'),
          2
        )
      ELSE 0
    END
  )
  INTO v_summary
  FROM scoped_orders;

  -- Top-selling products from immutable order_items snapshots
  WITH line_agg AS (
    SELECT
      oi.item_name,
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
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'item_name', item_name,
        'quantity_sold', quantity_sold,
        'revenue', revenue,
        'cost', CASE WHEN v_is_admin THEN cost ELSE 0 END,
        'profit', CASE WHEN v_is_admin THEN profit ELSE 0 END
      )
    ),
    '[]'::jsonb
  )
  INTO v_top_products
  FROM line_agg;

  -- Category-wise sales (falls back cleanly for deleted items)
  WITH cat_agg AS (
    SELECT
      COALESCE(c.name, 'Deleted / Other') AS category_name,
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
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'category_name', category_name,
        'quantity_sold', quantity_sold,
        'revenue', revenue,
        'profit', CASE WHEN v_is_admin THEN profit ELSE 0 END
      )
    ),
    '[]'::jsonb
  )
  INTO v_category_sales
  FROM cat_agg;

  -- Daily series (capped at latest 90 business days for lightweight chart payload)
  WITH daily_agg AS (
    SELECT
      o.token_date,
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
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'date', token_date,
        'orders', orders,
        'revenue', revenue,
        'cost', CASE WHEN v_is_admin THEN cost ELSE 0 END,
        'profit', CASE WHEN v_is_admin THEN profit ELSE 0 END
      )
      ORDER BY token_date ASC
    ),
    '[]'::jsonb
  )
  INTO v_daily_series
  FROM daily_agg;

  RETURN jsonb_build_object(
    'summary', v_summary,
    'top_products', v_top_products,
    'category_sales', v_category_sales,
    'daily_series', v_daily_series,
    'includes_cost_profit', v_is_admin
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- RPC 2: Historical retention summary (owner/admin only)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_archive_summary(
  p_shop_id UUID,
  p_older_than_days INTEGER DEFAULT 30
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_days INTEGER := GREATEST(30, COALESCE(p_older_than_days, 30));
  v_cutoff TIMESTAMPTZ := now() - make_interval(days => v_days);
  v_eligible_count INTEGER;
  v_eligible_oldest DATE;
  v_archived_count INTEGER;
  v_archived_oldest DATE;
BEGIN
  IF NOT public.is_shop_admin(p_shop_id) THEN
    RAISE EXCEPTION 'Admin access required.' USING ERRCODE = '42501';
  END IF;

  SELECT count(*)::INTEGER, min(token_date)
  INTO v_eligible_count, v_eligible_oldest
  FROM public.orders
  WHERE shop_id = p_shop_id
    AND archived_at IS NULL
    AND order_status IN ('COMPLETED', 'CANCELLED')
    AND created_at < v_cutoff;

  SELECT count(*)::INTEGER, min(token_date)
  INTO v_archived_count, v_archived_oldest
  FROM public.orders
  WHERE shop_id = p_shop_id
    AND archived_at IS NOT NULL;

  RETURN jsonb_build_object(
    'retention_days', v_days,
    'cutoff_at', v_cutoff,
    'eligible_count', v_eligible_count,
    'eligible_oldest_date', v_eligible_oldest,
    'archived_count', v_archived_count,
    'archived_oldest_date', v_archived_oldest
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- RPC 3: Archive completed/cancelled orders older than >= 30 days (admin only)
-- Inventory and settings remain completely untouched.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.archive_old_orders(
  p_shop_id UUID,
  p_older_than_days INTEGER DEFAULT 30
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_days INTEGER := GREATEST(30, COALESCE(p_older_than_days, 30));
  v_cutoff TIMESTAMPTZ := now() - make_interval(days => v_days);
  v_archived INTEGER := 0;
BEGIN
  IF NOT public.is_shop_admin(p_shop_id) THEN
    RAISE EXCEPTION 'Admin access required.' USING ERRCODE = '42501';
  END IF;

  UPDATE public.orders
  SET archived_at = now()
  WHERE shop_id = p_shop_id
    AND archived_at IS NULL
    AND order_status IN ('COMPLETED', 'CANCELLED')
    AND created_at < v_cutoff;

  GET DIAGNOSTICS v_archived = ROW_COUNT;

  RETURN jsonb_build_object(
    'archived_count', v_archived,
    'retention_days', v_days
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- RPC 4: Permanently purge ONLY archived orders (explicit phrase confirmation)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.purge_archived_orders(
  p_shop_id UUID,
  p_confirmation TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_purged INTEGER := 0;
BEGIN
  IF NOT public.is_shop_admin(p_shop_id) THEN
    RAISE EXCEPTION 'Admin access required.' USING ERRCODE = '42501';
  END IF;

  IF btrim(COALESCE(p_confirmation, '')) <> 'DELETE ARCHIVED' THEN
    RAISE EXCEPTION 'Type DELETE ARCHIVED to confirm permanent deletion.'
      USING ERRCODE = '22023';
  END IF;

  -- order_items cascade via FK on order_id; items/categories/settings untouched
  DELETE FROM public.orders
  WHERE shop_id = p_shop_id
    AND archived_at IS NOT NULL;

  GET DIAGNOSTICS v_purged = ROW_COUNT;

  RETURN jsonb_build_object(
    'purged_count', v_purged
  );
END;
$$;

-- Explicit RPC grants
REVOKE ALL ON FUNCTION public.get_shop_analytics(UUID, DATE, DATE) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_archive_summary(UUID, INTEGER) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.archive_old_orders(UUID, INTEGER) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.purge_archived_orders(UUID, TEXT) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.get_shop_analytics(UUID, DATE, DATE) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_archive_summary(UUID, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.archive_old_orders(UUID, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.purge_archived_orders(UUID, TEXT) TO authenticated;
