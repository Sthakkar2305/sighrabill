-- ============================================================================
-- KitePOS Migration 003: Atomic Order Creation, Idempotency, Rate Limiting
--                        & Transactional Daily Token Generation (#101+)
-- ============================================================================

-- Internal helper: privacy-preserving client fingerprint for rate limiting
CREATE OR REPLACE FUNCTION public.extract_client_hash(p_shop_id UUID)
RETURNS TEXT
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_headers JSONB := '{}'::jsonb;
  v_ip TEXT;
BEGIN
  BEGIN
    v_headers := COALESCE(
      NULLIF(current_setting('request.headers', true), ''),
      '{}'
    )::jsonb;
  EXCEPTION WHEN others THEN
    v_headers := '{}'::jsonb;
  END;

  v_ip := COALESCE(
    NULLIF(btrim(v_headers->>'cf-connecting-ip'), ''),
    NULLIF(btrim(split_part(COALESCE(v_headers->>'x-forwarded-for', ''), ',', 1)), ''),
    NULLIF(btrim(v_headers->>'x-real-ip'), ''),
    'unknown'
  );

  RETURN encode(digest(p_shop_id::text || ':' || v_ip, 'sha256'), 'hex');
END;
$$;

REVOKE ALL ON FUNCTION public.extract_client_hash(UUID) FROM PUBLIC;

-- Internal shared engine: validates items, fetches authoritative DB prices &
-- costs, enforces idempotency + daily atomic token generation, and writes
-- immutable order_items snapshots. NEVER granted to anon/authenticated.
CREATE OR REPLACE FUNCTION public._create_order_internal(
  p_shop_id UUID,
  p_source TEXT,
  p_items JSONB,
  p_idempotency_key TEXT,
  p_customer_name TEXT,
  p_customer_phone TEXT,
  p_discount NUMERIC,
  p_payment_status TEXT,
  p_payment_method TEXT,
  p_mark_completed BOOLEAN
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_timezone TEXT;
  v_currency TEXT;
  v_shop_name TEXT;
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
  v_client_hash TEXT;
  v_recent_client INTEGER;
  v_recent_shop INTEGER;
BEGIN
  IF p_source NOT IN ('QR', 'COUNTER') THEN
    RAISE EXCEPTION 'Invalid order source.' USING ERRCODE = '22023';
  END IF;

  IF v_idem IS NOT NULL AND (char_length(v_idem) < 8 OR char_length(v_idem) > 128) THEN
    RAISE EXCEPTION 'Invalid idempotency key.' USING ERRCODE = '22023';
  END IF;

  -- Clean customer detail validation
  IF v_cust_name IS NOT NULL AND char_length(v_cust_name) > 100 THEN
    RAISE EXCEPTION 'Customer name must be 100 characters or fewer.' USING ERRCODE = '22023';
  END IF;

  IF v_cust_phone IS NOT NULL THEN
    IF char_length(v_cust_phone) > 20 OR v_cust_phone !~ '^[+]?[0-9 ()-]{7,20}$' THEN
      RAISE EXCEPTION 'Invalid mobile number format.' USING ERRCODE = '22023';
    END IF;
  END IF;

  -- Serialize concurrent identical idempotency keys per shop to prevent
  -- duplicate orders and avoid wasting a daily token number on retries.
  IF v_idem IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(
      hashtextextended(p_shop_id::text || ':' || v_idem, 0)
    );

    SELECT
      o.id,
      o.source,
      o.token_number,
      o.token_date,
      o.subtotal,
      o.discount,
      o.total_amount,
      o.order_status,
      o.payment_status,
      o.payment_method,
      o.created_at
    INTO v_existing
    FROM public.orders o
    WHERE o.shop_id = p_shop_id
      AND o.idempotency_key = v_idem;

    IF FOUND THEN
      IF v_existing.source <> p_source THEN
        RAISE EXCEPTION 'Idempotency key conflict. Please retry checkout.'
          USING ERRCODE = '22023';
      END IF;

      SELECT
        COALESCE(st.shop_name, s.name),
        COALESCE(st.currency, 'INR')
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

  -- Fetch authoritative shop settings
  SELECT
    COALESCE(st.shop_name, s.name),
    COALESCE(st.currency, 'INR'),
    COALESCE(st.timezone, 'Asia/Kolkata')
  INTO v_shop_name, v_currency, v_timezone
  FROM public.shops s
  LEFT JOIN public.settings st ON st.shop_id = s.id
  WHERE s.id = p_shop_id
    AND s.is_active = true;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Shop is unavailable.' USING ERRCODE = 'P0002';
  END IF;

  -- Validate cart payload
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' THEN
    RAISE EXCEPTION 'Order items must be a non-empty list.' USING ERRCODE = '22023';
  END IF;

  IF jsonb_array_length(p_items) < 1 OR jsonb_array_length(p_items) > 50 THEN
    RAISE EXCEPTION 'Order must contain between 1 and 50 items.' USING ERRCODE = '22023';
  END IF;

  -- Merge & strictly validate integer quantities (1..99 per item)
  FOR v_elem IN SELECT value FROM jsonb_array_elements(p_items)
  LOOP
    IF jsonb_typeof(v_elem) <> 'object' THEN
      RAISE EXCEPTION 'Invalid cart item payload.' USING ERRCODE = '22023';
    END IF;

    BEGIN
      v_item_id := (v_elem->>'item_id')::UUID;
    EXCEPTION WHEN others THEN
      RAISE EXCEPTION 'Invalid product identifier in cart.' USING ERRCODE = '22023';
    END;

    IF v_item_id IS NULL THEN
      RAISE EXCEPTION 'Missing product identifier in cart.' USING ERRCODE = '22023';
    END IF;

    IF jsonb_typeof(v_elem->'quantity') <> 'number' THEN
      RAISE EXCEPTION 'Item quantity must be a whole number.' USING ERRCODE = '22023';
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

    v_merged_qty := jsonb_set(
      v_merged_qty,
      ARRAY[v_item_id::text],
      to_jsonb(v_qty),
      true
    );
  END LOOP;

  -- Basic public order rate limiting (skipped for idempotent retries above)
  IF p_source = 'QR' THEN
    v_client_hash := public.extract_client_hash(p_shop_id);

    -- Opportunistic pruning keeps table storage near zero
    DELETE FROM public.order_rate_limits
    WHERE shop_id = p_shop_id
      AND created_at < now() - interval '1 hour';

    SELECT count(*) INTO v_recent_client
    FROM public.order_rate_limits
    WHERE shop_id = p_shop_id
      AND client_hash = v_client_hash
      AND created_at >= now() - interval '5 minutes';

    IF v_recent_client >= 10 THEN
      RAISE EXCEPTION 'Too many orders placed recently. Please wait a few minutes and try again.'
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
    VALUES (p_shop_id, v_client_hash);
  END IF;

  -- Lock referenced product rows in deterministic order to avoid deadlocks
  -- and read authoritative prices, costs, names, and stock availability.
  FOR v_item_row IN
    SELECT i.id, i.name, i.cost_price, i.selling_price, i.in_stock
    FROM public.items i
    WHERE i.shop_id = p_shop_id
      AND i.id = ANY(v_item_ids)
    ORDER BY i.id ASC
    FOR SHARE
  LOOP
    IF NOT v_item_row.in_stock THEN
      RAISE EXCEPTION 'ITEM_UNAVAILABLE: "%" is currently out of stock.', v_item_row.name
        USING ERRCODE = 'P0001';
    END IF;

    v_qty := (v_merged_qty->>v_item_row.id::text)::INTEGER;
    v_subtotal := v_subtotal + round(v_item_row.selling_price * v_qty, 2);
    v_total_cost := v_total_cost + round(v_item_row.cost_price * v_qty, 2);
    -- Remove validated item id from remaining check map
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

  -- Ensure every requested item actually existed in this shop
  FOREACH v_item_id IN ARRAY v_item_ids
  LOOP
    IF jsonb_typeof(v_merged_qty->v_item_id::text) <> 'object' THEN
      RAISE EXCEPTION 'ITEM_MISSING: One or more items are no longer available on the menu.'
        USING ERRCODE = 'P0001';
    END IF;
  END LOOP;

  -- Validate discount strictly server-side
  IF v_discount < 0 OR v_discount > v_subtotal THEN
    RAISE EXCEPTION 'Discount must be between 0 and the order subtotal.' USING ERRCODE = '22023';
  END IF;

  v_total_amount := round(v_subtotal - v_discount, 2);
  v_total_profit := round(v_total_amount - v_total_cost, 2);

  -- Optional immediate completion for paid counter bills
  IF p_source = 'COUNTER' AND COALESCE(p_mark_completed, false) THEN
    v_order_status := 'COMPLETED';
    v_completed_at := now();
  END IF;

  -- Compute business date in shop timezone (default Asia/Kolkata)
  v_token_date := (now() AT TIME ZONE v_timezone)::date;

  -- Atomic daily token increment (first order of business day = #101)
  INSERT INTO public.daily_tokens (shop_id, token_date, last_token_number)
  VALUES (p_shop_id, v_token_date, 101)
  ON CONFLICT (shop_id, token_date)
  DO UPDATE SET last_token_number = public.daily_tokens.last_token_number + 1
  RETURNING last_token_number INTO v_token_number;

  -- Insert order header
  INSERT INTO public.orders (
    shop_id,
    token_number,
    token_date,
    customer_name,
    customer_phone,
    source,
    subtotal,
    discount,
    total_amount,
    total_cost,
    total_profit,
    payment_method,
    payment_status,
    order_status,
    idempotency_key,
    completed_at
  )
  VALUES (
    p_shop_id,
    v_token_number,
    v_token_date,
    v_cust_name,
    v_cust_phone,
    p_source,
    v_subtotal,
    v_discount,
    v_total_amount,
    v_total_cost,
    v_total_profit,
    p_payment_method,
    p_payment_status,
    v_order_status,
    v_idem,
    v_completed_at
  )
  RETURNING id, created_at INTO v_order_id, v_created_at;

  -- Insert immutable line-item snapshots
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
      order_id,
      item_id,
      item_name,
      quantity,
      unit_price,
      unit_cost,
      line_total,
      line_profit
    )
    VALUES (
      v_order_id,
      v_item_id,
      v_elem->>'name',
      v_qty,
      (v_elem->>'unit_price')::NUMERIC,
      (v_elem->>'unit_cost')::NUMERIC,
      v_line_total,
      v_line_profit
    );
  END LOOP;

  -- Return safe order receipt (NEVER exposes cost, profit, or customer phone)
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

REVOKE ALL ON FUNCTION public._create_order_internal(
  UUID, TEXT, JSONB, TEXT, TEXT, TEXT, NUMERIC, TEXT, TEXT, BOOLEAN
) FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- Public QR Order RPC (no login required, strictly UNPAID, zero discount)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_public_order(
  p_shop_slug TEXT,
  p_items JSONB,
  p_idempotency_key TEXT,
  p_customer_name TEXT DEFAULT NULL,
  p_customer_phone TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_shop_id UUID;
  v_opening_status BOOLEAN;
BEGIN
  IF NULLIF(btrim(COALESCE(p_idempotency_key, '')), '') IS NULL THEN
    RAISE EXCEPTION 'An idempotency key is required.' USING ERRCODE = '22023';
  END IF;

  SELECT s.id, COALESCE(st.opening_status, true)
  INTO v_shop_id, v_opening_status
  FROM public.shops s
  LEFT JOIN public.settings st ON st.shop_id = s.id
  WHERE s.slug = btrim(COALESCE(p_shop_slug, 'default'))
    AND s.is_active = true;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'This shop is not available.' USING ERRCODE = 'P0002';
  END IF;

  IF NOT v_opening_status THEN
    RAISE EXCEPTION 'SHOP_CLOSED: This shop is currently closed and not accepting QR orders.'
      USING ERRCODE = 'P0001';
  END IF;

  RETURN public._create_order_internal(
    p_shop_id        => v_shop_id,
    p_source         => 'QR',
    p_items          => p_items,
    p_idempotency_key => p_idempotency_key,
    p_customer_name  => p_customer_name,
    p_customer_phone => p_customer_phone,
    p_discount       => 0,
    p_payment_status => 'UNPAID',
    p_payment_method => NULL,
    p_mark_completed => false
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- Counter POS Order RPC (authenticated shop members; discount requires admin)
-- Used by Quick Counter Billing in Phase 7 (same orders & daily_tokens queue)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_counter_order(
  p_shop_id UUID,
  p_items JSONB,
  p_idempotency_key TEXT,
  p_customer_name TEXT DEFAULT NULL,
  p_customer_phone TEXT DEFAULT NULL,
  p_discount NUMERIC DEFAULT 0,
  p_payment_method TEXT DEFAULT NULL,
  p_payment_status TEXT DEFAULT 'UNPAID',
  p_mark_completed BOOLEAN DEFAULT false
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_discount NUMERIC(12, 2) := round(COALESCE(p_discount, 0), 2);
  v_pay_status TEXT := upper(btrim(COALESCE(p_payment_status, 'UNPAID')));
  v_pay_method TEXT := NULLIF(upper(btrim(COALESCE(p_payment_method, ''))), '');
BEGIN
  IF NOT public.is_shop_member(p_shop_id) THEN
    RAISE EXCEPTION 'Shop staff authentication required.' USING ERRCODE = '42501';
  END IF;

  IF v_discount > 0 AND NOT public.is_shop_admin(p_shop_id) THEN
    RAISE EXCEPTION 'Only owner or admin accounts can apply discounts.'
      USING ERRCODE = '42501';
  END IF;

  IF v_pay_status NOT IN ('UNPAID', 'PAID') THEN
    RAISE EXCEPTION 'Invalid payment status.' USING ERRCODE = '22023';
  END IF;

  IF v_pay_method IS NOT NULL AND v_pay_method NOT IN ('CASH', 'UPI', 'OTHER') THEN
    RAISE EXCEPTION 'Invalid payment method.' USING ERRCODE = '22023';
  END IF;

  IF v_pay_status = 'PAID' AND v_pay_method IS NULL THEN
    RAISE EXCEPTION 'Select a payment method before marking an order as paid.'
      USING ERRCODE = '22023';
  END IF;

  RETURN public._create_order_internal(
    p_shop_id         => p_shop_id,
    p_source          => 'COUNTER',
    p_items           => p_items,
    p_idempotency_key => p_idempotency_key,
    p_customer_name   => p_customer_name,
    p_customer_phone  => p_customer_phone,
    p_discount        => v_discount,
    p_payment_status  => v_pay_status,
    p_payment_method  => v_pay_method,
    p_mark_completed  => COALESCE(p_mark_completed, false)
  );
END;
$$;

-- Explicit grants
REVOKE ALL ON FUNCTION public.create_public_order(TEXT, JSONB, TEXT, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.create_counter_order(UUID, JSONB, TEXT, TEXT, TEXT, NUMERIC, TEXT, TEXT, BOOLEAN) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.create_public_order(TEXT, JSONB, TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_counter_order(UUID, JSONB, TEXT, TEXT, TEXT, NUMERIC, TEXT, TEXT, BOOLEAN) TO authenticated;
