-- ============================================================================
-- KitePOS Migration 004: Order Admin State Machine RPCs, Payment Confirmation,
--                        & Authenticated Realtime Publication
-- ============================================================================

-- Close direct client UPDATE on orders: all status & payment changes must pass
-- through validated RPCs below so totals, profits, tokens, and transitions
-- cannot be tampered with via direct REST PATCH calls.
DROP POLICY IF EXISTS orders_member_update ON public.orders;

-- ----------------------------------------------------------------------------
-- RPC: update_order_status (strict state machine + optimistic concurrency)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.update_order_status(
  p_shop_id UUID,
  p_order_id UUID,
  p_expected_status TEXT,
  p_new_status TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_expected TEXT := upper(btrim(COALESCE(p_expected_status, '')));
  v_next TEXT := upper(btrim(COALESCE(p_new_status, '')));
  v_current RECORD;
  v_allowed BOOLEAN := false;
  v_updated RECORD;
BEGIN
  IF NOT public.is_shop_member(p_shop_id) THEN
    RAISE EXCEPTION 'Shop staff authentication required.' USING ERRCODE = '42501';
  END IF;

  IF v_next NOT IN ('PENDING', 'PREPARING', 'READY', 'COMPLETED', 'CANCELLED') THEN
    RAISE EXCEPTION 'Invalid target order status.' USING ERRCODE = '22023';
  END IF;

  -- Lock the order row so concurrent staff updates serialize safely
  SELECT id, order_status, payment_status, updated_at
  INTO v_current
  FROM public.orders
  WHERE id = p_order_id
    AND shop_id = p_shop_id
    AND archived_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found.' USING ERRCODE = 'P0002';
  END IF;

  IF v_current.order_status <> v_expected THEN
    RAISE EXCEPTION 'ORDER_CONFLICT: This order was already updated to %. Please refresh.',
      v_current.order_status
      USING ERRCODE = '40001';
  END IF;

  -- Strict allowed transitions
  v_allowed := (
    (v_current.order_status = 'PENDING'   AND v_next IN ('PREPARING', 'CANCELLED')) OR
    (v_current.order_status = 'PREPARING' AND v_next IN ('READY', 'CANCELLED')) OR
    (v_current.order_status = 'READY'     AND v_next IN ('COMPLETED', 'CANCELLED'))
  );

  IF NOT v_allowed THEN
    RAISE EXCEPTION 'Cannot change order status from % to %.',
      v_current.order_status, v_next
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.orders
  SET
    order_status = v_next,
    completed_at = CASE
      WHEN v_next = 'COMPLETED' THEN now()
      ELSE completed_at
    END
  WHERE id = p_order_id
    AND shop_id = p_shop_id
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
-- RPC: record_order_payment (explicit admin/staff payment confirmation)
-- Note: Displaying a UPI QR never marks payment successful automatically.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.record_order_payment(
  p_shop_id UUID,
  p_order_id UUID,
  p_payment_status TEXT,
  p_payment_method TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_status TEXT := upper(btrim(COALESCE(p_payment_status, '')));
  v_method TEXT := NULLIF(upper(btrim(COALESCE(p_payment_method, ''))), '');
  v_current RECORD;
  v_updated RECORD;
BEGIN
  IF NOT public.is_shop_member(p_shop_id) THEN
    RAISE EXCEPTION 'Shop staff authentication required.' USING ERRCODE = '42501';
  END IF;

  IF v_status NOT IN ('UNPAID', 'PAID') THEN
    RAISE EXCEPTION 'Invalid payment status.' USING ERRCODE = '22023';
  END IF;

  IF v_method IS NOT NULL AND v_method NOT IN ('CASH', 'UPI', 'OTHER') THEN
    RAISE EXCEPTION 'Invalid payment method.' USING ERRCODE = '22023';
  END IF;

  IF v_status = 'PAID' AND v_method IS NULL THEN
    RAISE EXCEPTION 'Select a payment method before marking this order as paid.'
      USING ERRCODE = '22023';
  END IF;

  SELECT id, order_status, payment_status
  INTO v_current
  FROM public.orders
  WHERE id = p_order_id
    AND shop_id = p_shop_id
    AND archived_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found.' USING ERRCODE = 'P0002';
  END IF;

  IF v_current.order_status = 'CANCELLED' AND v_status = 'PAID' THEN
    RAISE EXCEPTION 'Cancelled orders cannot be marked as paid.'
      USING ERRCODE = '22023';
  END IF;

  -- Reverting PAID -> UNPAID requires owner/admin permission
  IF v_current.payment_status = 'PAID' AND v_status = 'UNPAID'
     AND NOT public.is_shop_admin(p_shop_id) THEN
    RAISE EXCEPTION 'Only owner or admin accounts can revert a paid order to unpaid.'
      USING ERRCODE = '42501';
  END IF;

  UPDATE public.orders
  SET
    payment_status = v_status,
    payment_method = CASE WHEN v_status = 'PAID' THEN v_method ELSE NULL END
  WHERE id = p_order_id
    AND shop_id = p_shop_id
  RETURNING id, order_status, payment_status, payment_method, updated_at
  INTO v_updated;

  RETURN jsonb_build_object(
    'id', v_updated.id,
    'order_status', v_updated.order_status,
    'payment_status', v_updated.payment_status,
    'payment_method', v_updated.payment_method,
    'updated_at', v_updated.updated_at
  );
END;
$$;

-- Explicit RPC grants
REVOKE ALL ON FUNCTION public.update_order_status(UUID, UUID, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.record_order_payment(UUID, UUID, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_order_status(UUID, UUID, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_order_payment(UUID, UUID, TEXT, TEXT) TO authenticated;

-- ----------------------------------------------------------------------------
-- Enable Supabase Realtime on public.orders (RLS still filters strictly to
-- authenticated shop members — anonymous users CANNOT subscribe or sniff phones)
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime'
  ) THEN
    IF NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'orders'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.orders;
    END IF;
  END IF;
END $$;
