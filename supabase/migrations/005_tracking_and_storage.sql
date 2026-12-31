-- ============================================================================
-- KitePOS Migration 005: Privacy-Safe Customer Order Tracking RPC,
--                        Payment QR RPC & Supabase Storage Policies
-- ============================================================================

-- ----------------------------------------------------------------------------
-- RPC 1: Public order tracking by unguessable order UUID
-- Strictly omits customer_phone, total_cost, total_profit, unit_cost,
-- line_profit, and idempotency_key.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_public_order_tracking(p_order_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_result JSONB;
  v_items JSONB;
BEGIN
  IF p_order_id IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'item_name', oi.item_name,
        'quantity', oi.quantity,
        'unit_price', oi.unit_price,
        'line_total', oi.line_total
      )
      ORDER BY oi.id ASC
    ),
    '[]'::jsonb
  )
  INTO v_items
  FROM public.order_items oi
  WHERE oi.order_id = p_order_id;

  SELECT jsonb_build_object(
    'order_id', o.id,
    'token_number', o.token_number,
    'token_date', o.token_date,
    'shop_name', COALESCE(st.shop_name, s.name),
    'shop_logo_url', st.shop_logo_url,
    'payment_qr_url', st.payment_qr_url,
    'currency', COALESCE(st.currency, 'INR'),
    'timezone', COALESCE(st.timezone, 'Asia/Kolkata'),
    'subtotal', o.subtotal,
    'discount', o.discount,
    'total_amount', o.total_amount,
    'order_status', o.order_status,
    'payment_status', o.payment_status,
    'created_at', o.created_at,
    'completed_at', o.completed_at,
    'items', v_items
  )
  INTO v_result
  FROM public.orders o
  INNER JOIN public.shops s ON s.id = o.shop_id AND s.is_active = true
  LEFT JOIN public.settings st ON st.shop_id = o.shop_id
  WHERE o.id = p_order_id
    AND o.archived_at IS NULL;

  RETURN v_result;
END;
$$;

-- ----------------------------------------------------------------------------
-- RPC 2: Update shop payment QR URL independently (owner/admin only)
-- Never accepts Base64 data URIs — HTTPS/HTTP URLs or NULL only.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.update_payment_qr_url(
  p_shop_id UUID,
  p_payment_qr_url TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_url TEXT := NULLIF(btrim(COALESCE(p_payment_qr_url, '')), '');
BEGIN
  IF NOT public.is_shop_admin(p_shop_id) THEN
    RAISE EXCEPTION 'Admin access required.' USING ERRCODE = '42501';
  END IF;

  IF v_url IS NOT NULL AND v_url !~* '^https?://' THEN
    RAISE EXCEPTION 'Payment QR URL must start with http:// or https://.'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.settings
  SET payment_qr_url = v_url
  WHERE shop_id = p_shop_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Shop settings not found.' USING ERRCODE = 'P0002';
  END IF;

  RETURN jsonb_build_object(
    'shop_id', p_shop_id,
    'payment_qr_url', v_url
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_public_order_tracking(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.update_payment_qr_url(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_order_tracking(UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_payment_qr_url(UUID, TEXT) TO authenticated;

-- ----------------------------------------------------------------------------
-- Storage bucket `shop-assets` for compressed Shop Payment QR images
-- Public read; upload/update/delete restricted strictly to shop admins
-- scoped to `<shop_id>/...` path prefix.
-- ----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'shop-assets',
  'shop-assets',
  true,
  1048576, -- 1 MB max after client-side compression
  ARRAY['image/png', 'image/jpeg', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  public = true,
  file_size_limit = 1048576,
  allowed_mime_types = ARRAY['image/png', 'image/jpeg', 'image/webp'];

DROP POLICY IF EXISTS shop_assets_public_read ON storage.objects;
CREATE POLICY shop_assets_public_read
  ON storage.objects FOR SELECT
  TO anon, authenticated
  USING (bucket_id = 'shop-assets');

DROP POLICY IF EXISTS shop_assets_admin_insert ON storage.objects;
CREATE POLICY shop_assets_admin_insert
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'shop-assets'
    AND (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND public.is_shop_admin(((storage.foldername(name))[1])::UUID)
  );

DROP POLICY IF EXISTS shop_assets_admin_update ON storage.objects;
CREATE POLICY shop_assets_admin_update
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'shop-assets'
    AND (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND public.is_shop_admin(((storage.foldername(name))[1])::UUID)
  );

DROP POLICY IF EXISTS shop_assets_admin_delete ON storage.objects;
CREATE POLICY shop_assets_admin_delete
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'shop-assets'
    AND (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND public.is_shop_admin(((storage.foldername(name))[1])::UUID)
  );
