-- ============================================================================
-- Migration 003: Professional Bills (Bill No, Shop Header Snapshot)
--                & Atomic Customer Item Returns
-- Idempotent — safe to re-run on existing Neon databases.
-- ============================================================================

-- 1. Per-shop atomic bill sequence counter on `shops`
ALTER TABLE public.shops
  ADD COLUMN IF NOT EXISTS last_bill_seq INTEGER NOT NULL DEFAULT 0;

-- 2. Professional bill header details on `settings`
ALTER TABLE public.settings
  ADD COLUMN IF NOT EXISTS shop_address TEXT,
  ADD COLUMN IF NOT EXISTS shop_phone TEXT,
  ADD COLUMN IF NOT EXISTS gst_number TEXT,
  ADD COLUMN IF NOT EXISTS bill_footer TEXT DEFAULT 'Thank you for shopping with us!';

-- 3. Bill number, shop-name snapshot, and refunded total on `orders`
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS bill_number TEXT,
  ADD COLUMN IF NOT EXISTS bill_shop_name TEXT,
  ADD COLUMN IF NOT EXISTS bill_shop_address TEXT,
  ADD COLUMN IF NOT EXISTS bill_shop_phone TEXT,
  ADD COLUMN IF NOT EXISTS bill_gst_number TEXT,
  ADD COLUMN IF NOT EXISTS refunded_amount NUMERIC(12, 2) NOT NULL DEFAULT 0;

-- Backfill sequential bill numbers for any existing orders lacking one
WITH numbered AS (
  SELECT
    o.id,
    o.shop_id,
    row_number() OVER (PARTITION BY o.shop_id ORDER BY o.created_at ASC, o.id ASC) AS seq
  FROM public.orders o
  WHERE o.bill_number IS NULL
)
UPDATE public.orders o
SET bill_number = 'INV-' || lpad(n.seq::text, 4, '0')
FROM numbered n
WHERE o.id = n.id;

-- Sync shops.last_bill_seq with highest assigned order count
UPDATE public.shops s
SET last_bill_seq = GREATEST(
  s.last_bill_seq,
  COALESCE((
    SELECT count(*)::INTEGER FROM public.orders o WHERE o.shop_id = s.id
  ), 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_shop_bill_number
  ON public.orders (shop_id, bill_number)
  WHERE bill_number IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_orders_customer_phone
  ON public.orders (shop_id, customer_phone)
  WHERE customer_phone IS NOT NULL;

-- 4. Track returned quantity on `order_items` (keeps original snapshot intact!)
ALTER TABLE public.order_items
  ADD COLUMN IF NOT EXISTS returned_qty INTEGER NOT NULL DEFAULT 0;

ALTER TABLE public.order_items DROP CONSTRAINT IF EXISTS order_items_returned_qty_check;
ALTER TABLE public.order_items ADD CONSTRAINT order_items_returned_qty_check
  CHECK (returned_qty >= 0 AND returned_qty <= quantity);

-- 5. Audit table for customer item returns
CREATE TABLE IF NOT EXISTS public.order_returns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  order_item_id UUID NOT NULL REFERENCES public.order_items(id) ON DELETE CASCADE,
  item_name TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity >= 1 AND quantity <= 99),
  unit_price NUMERIC(10, 2) NOT NULL CHECK (unit_price >= 0),
  refund_amount NUMERIC(12, 2) NOT NULL CHECK (refund_amount >= 0),
  cost_reversed NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (cost_reversed >= 0),
  profit_reversed NUMERIC(12, 2) NOT NULL DEFAULT 0,
  reason TEXT CHECK (reason IS NULL OR char_length(reason) <= 200),
  processed_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_order_returns_order_id ON public.order_returns (order_id);
CREATE INDEX IF NOT EXISTS idx_order_returns_shop_id ON public.order_returns (shop_id, created_at DESC);

-- 6. Upgrade create_order_atomic to assign INV-0001+ & snapshot bill header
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
  p_client_hash TEXT DEFAULT NULL,
  p_bill_shop_name TEXT DEFAULT NULL,
  p_bill_shop_address TEXT DEFAULT NULL,
  p_bill_shop_phone TEXT DEFAULT NULL,
  p_bill_gst_number TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
AS $$
DECLARE
  v_timezone TEXT;
  v_currency TEXT;
  v_shop_name TEXT;
  v_shop_address TEXT;
  v_shop_phone TEXT;
  v_gst_number TEXT;
  v_bill_footer TEXT;
  v_opening_status BOOLEAN;
  v_token_date DATE;
  v_token_number INTEGER;
  v_bill_seq INTEGER;
  v_bill_number TEXT;
  v_final_shop_name TEXT;
  v_final_address TEXT;
  v_final_phone TEXT;
  v_final_gst TEXT;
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

    SELECT id, source, token_number, token_date, bill_number, bill_shop_name,
           bill_shop_address, bill_shop_phone, bill_gst_number,
           subtotal, discount, total_amount, refunded_amount,
           order_status, payment_status, payment_method, created_at
    INTO v_existing
    FROM public.orders
    WHERE shop_id = p_shop_id AND idempotency_key = v_idem;

    IF FOUND THEN
      IF v_existing.source <> p_source THEN
        RAISE EXCEPTION 'Idempotency key conflict.' USING ERRCODE = '22023';
      END IF;
      SELECT COALESCE(st.shop_name, s.name), COALESCE(st.currency, 'INR'), st.bill_footer
      INTO v_shop_name, v_currency, v_bill_footer
      FROM public.shops s
      LEFT JOIN public.settings st ON st.shop_id = s.id
      WHERE s.id = p_shop_id;

      RETURN jsonb_build_object(
        'order_id', v_existing.id,
        'token_number', v_existing.token_number,
        'token_date', v_existing.token_date,
        'bill_number', v_existing.bill_number,
        'bill_shop_name', COALESCE(v_existing.bill_shop_name, v_shop_name),
        'bill_shop_address', v_existing.bill_shop_address,
        'bill_shop_phone', v_existing.bill_shop_phone,
        'bill_gst_number', v_existing.bill_gst_number,
        'bill_footer', v_bill_footer,
        'shop_name', COALESCE(v_existing.bill_shop_name, v_shop_name),
        'currency', v_currency,
        'subtotal', v_existing.subtotal,
        'discount', v_existing.discount,
        'total_amount', v_existing.total_amount,
        'refunded_amount', v_existing.refunded_amount,
        'order_status', v_existing.order_status,
        'payment_status', v_existing.payment_status,
        'payment_method', v_existing.payment_method,
        'created_at', v_existing.created_at,
        'duplicate', true
      );
    END IF;
  END IF;

  SELECT COALESCE(st.shop_name, s.name),
         st.shop_address,
         st.shop_phone,
         st.gst_number,
         st.bill_footer,
         COALESCE(st.currency, 'INR'),
         COALESCE(st.timezone, 'Asia/Kolkata'),
         COALESCE(st.opening_status, true)
  INTO v_shop_name, v_shop_address, v_shop_phone, v_gst_number,
       v_bill_footer, v_currency, v_timezone, v_opening_status
  FROM public.shops s
  LEFT JOIN public.settings st ON st.shop_id = s.id
  WHERE s.id = p_shop_id AND s.is_active = true;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Shop is unavailable.' USING ERRCODE = 'P0002';
  END IF;

  IF p_source = 'QR' AND NOT v_opening_status THEN
    RAISE EXCEPTION 'SHOP_CLOSED: Currently closed.' USING ERRCODE = 'P0001';
  END IF;

  -- Snapshot header: use custom bill header only for COUNTER orders
  IF p_source = 'COUNTER' THEN
    v_final_shop_name := COALESCE(NULLIF(btrim(COALESCE(p_bill_shop_name, '')), ''), v_shop_name);
    v_final_address := COALESCE(NULLIF(btrim(COALESCE(p_bill_shop_address, '')), ''), v_shop_address);
    v_final_phone := COALESCE(NULLIF(btrim(COALESCE(p_bill_shop_phone, '')), ''), v_shop_phone);
    v_final_gst := COALESCE(NULLIF(btrim(COALESCE(p_bill_gst_number, '')), ''), v_gst_number);
  ELSE
    v_final_shop_name := v_shop_name;
    v_final_address := v_shop_address;
    v_final_phone := v_shop_phone;
    v_final_gst := v_gst_number;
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

  -- Atomic daily token increment (#101+)
  INSERT INTO public.daily_tokens (shop_id, token_date, last_token_number)
  VALUES (p_shop_id, v_token_date, 101)
  ON CONFLICT (shop_id, token_date)
  DO UPDATE SET last_token_number = public.daily_tokens.last_token_number + 1
  RETURNING last_token_number INTO v_token_number;

  -- Atomic permanent bill number increment (INV-0001+)
  UPDATE public.shops
  SET last_bill_seq = last_bill_seq + 1
  WHERE id = p_shop_id
  RETURNING last_bill_seq INTO v_bill_seq;

  v_bill_number := 'INV-' || lpad(v_bill_seq::text, 4, '0');

  INSERT INTO public.orders (
    shop_id, token_number, token_date, bill_number,
    bill_shop_name, bill_shop_address, bill_shop_phone, bill_gst_number,
    customer_name, customer_phone, source,
    subtotal, discount, total_amount, total_cost, total_profit, refunded_amount,
    payment_method, payment_status, order_status, idempotency_key, completed_at
  )
  VALUES (
    p_shop_id, v_token_number, v_token_date, v_bill_number,
    v_final_shop_name, v_final_address, v_final_phone, v_final_gst,
    v_cust_name, v_cust_phone, p_source,
    v_subtotal, v_discount, v_total_amount, v_total_cost, v_total_profit, 0,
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
      order_id, item_id, item_name, quantity, returned_qty,
      unit_price, unit_cost, line_total, line_profit
    )
    VALUES (
      v_order_id, v_item_id, v_elem->>'name', v_qty, 0,
      (v_elem->>'unit_price')::NUMERIC, (v_elem->>'unit_cost')::NUMERIC,
      v_line_total, v_line_profit
    );
  END LOOP;

  RETURN jsonb_build_object(
    'order_id', v_order_id,
    'token_number', v_token_number,
    'token_date', v_token_date,
    'bill_number', v_bill_number,
    'bill_shop_name', v_final_shop_name,
    'bill_shop_address', v_final_address,
    'bill_shop_phone', v_final_phone,
    'bill_gst_number', v_final_gst,
    'bill_footer', v_bill_footer,
    'shop_name', v_final_shop_name,
    'currency', v_currency,
    'subtotal', v_subtotal,
    'discount', v_discount,
    'total_amount', v_total_amount,
    'refunded_amount', 0,
    'order_status', v_order_status,
    'payment_status', p_payment_status,
    'payment_method', p_payment_method,
    'created_at', v_created_at,
    'duplicate', false
  );
END;
$$;

-- 7. Atomic item return function (prevents over-returns & adjusts refunds accurately)
CREATE OR REPLACE FUNCTION public.process_item_return_atomic(
  p_shop_id UUID,
  p_order_id UUID,
  p_order_item_id UUID,
  p_return_qty INTEGER,
  p_reason TEXT,
  p_processed_by UUID
)
RETURNS JSONB
LANGUAGE plpgsql
AS $$
DECLARE
  v_order RECORD;
  v_item RECORD;
  v_clean_reason TEXT := NULLIF(btrim(COALESCE(p_reason, '')), '');
  v_remaining_qty INTEGER;
  v_remaining_refundable NUMERIC(12, 2);
  v_ratio NUMERIC := 1;
  v_refund NUMERIC(12, 2);
  v_cost_rev NUMERIC(12, 2);
  v_profit_rev NUMERIC(12, 2);
  v_ret_row RECORD;
BEGIN
  IF p_return_qty IS NULL OR p_return_qty < 1 OR p_return_qty > 99 THEN
    RAISE EXCEPTION 'Return quantity must be between 1 and 99.' USING ERRCODE = '22023';
  END IF;

  IF v_clean_reason IS NOT NULL AND char_length(v_clean_reason) > 200 THEN
    RAISE EXCEPTION 'Return reason must be 200 characters or fewer.' USING ERRCODE = '22023';
  END IF;

  SELECT id, order_status, subtotal, discount, total_amount, refunded_amount
  INTO v_order
  FROM public.orders
  WHERE id = p_order_id AND shop_id = p_shop_id AND archived_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Bill/order not found.' USING ERRCODE = 'P0002';
  END IF;

  IF v_order.order_status = 'CANCELLED' THEN
    RAISE EXCEPTION 'Cannot process returns on a cancelled bill.' USING ERRCODE = '22023';
  END IF;

  SELECT id, item_name, quantity, returned_qty, unit_price, unit_cost
  INTO v_item
  FROM public.order_items
  WHERE id = p_order_item_id AND order_id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Item not found on this bill.' USING ERRCODE = 'P0002';
  END IF;

  v_remaining_qty := v_item.quantity - v_item.returned_qty;
  IF p_return_qty > v_remaining_qty THEN
    RAISE EXCEPTION 'Only % unit(s) of "%" can still be returned.', v_remaining_qty, v_item.item_name
      USING ERRCODE = '22023';
  END IF;

  -- Pro-rata discount ratio ensures partial returns never over-refund a discounted bill
  IF v_order.subtotal > 0 AND v_order.discount > 0 THEN
    v_ratio := v_order.total_amount / v_order.subtotal;
  END IF;

  v_refund := round(v_item.unit_price * p_return_qty * v_ratio, 2);
  v_remaining_refundable := GREATEST(0, round(v_order.total_amount - v_order.refunded_amount, 2));
  IF v_refund > v_remaining_refundable THEN
    v_refund := v_remaining_refundable;
  END IF;

  v_cost_rev := round(v_item.unit_cost * p_return_qty, 2);
  v_profit_rev := round(v_refund - v_cost_rev, 2);

  INSERT INTO public.order_returns (
    shop_id, order_id, order_item_id, item_name, quantity,
    unit_price, refund_amount, cost_reversed, profit_reversed,
    reason, processed_by
  )
  VALUES (
    p_shop_id, p_order_id, p_order_item_id, v_item.item_name, p_return_qty,
    v_item.unit_price, v_refund, v_cost_rev, v_profit_rev,
    v_clean_reason, p_processed_by
  )
  RETURNING id, item_name, quantity, unit_price, refund_amount, reason, created_at
  INTO v_ret_row;

  UPDATE public.order_items
  SET returned_qty = returned_qty + p_return_qty
  WHERE id = p_order_item_id;

  UPDATE public.orders
  SET refunded_amount = round(refunded_amount + v_refund, 2)
  WHERE id = p_order_id;

  RETURN jsonb_build_object(
    'return_record', jsonb_build_object(
      'id', v_ret_row.id,
      'item_name', v_ret_row.item_name,
      'quantity', v_ret_row.quantity,
      'unit_price', v_ret_row.unit_price,
      'refund_amount', v_ret_row.refund_amount,
      'reason', v_ret_row.reason,
      'created_at', v_ret_row.created_at
    ),
    'new_returned_qty', v_item.returned_qty + p_return_qty,
    'new_refunded_amount', round(v_order.refunded_amount + v_refund, 2)
  );
END;
$$;

-- 8. Drop old 11-arg create_order_atomic overload if present so calls never collide
DROP FUNCTION IF EXISTS public.create_order_atomic(
  UUID, TEXT, JSONB, TEXT, TEXT, TEXT, NUMERIC, TEXT, TEXT, BOOLEAN, TEXT
);

-- 9. Update analytics RPC to account for refunded returns accurately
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
  ),
  ret_totals AS (
    SELECT
      COALESCE(round(sum(r.refund_amount), 2), 0) AS total_refunds,
      COALESCE(round(sum(r.cost_reversed), 2), 0) AS cost_reversed,
      COALESCE(round(sum(r.profit_reversed), 2), 0) AS profit_reversed
    FROM public.order_returns r
    INNER JOIN scoped_orders o ON o.id = r.order_id
    WHERE o.order_status <> 'CANCELLED'
  )
  SELECT jsonb_build_object(
    'gross_revenue', COALESCE(round(sum(o.total_amount - o.refunded_amount) FILTER (WHERE o.order_status <> 'CANCELLED'), 2), 0),
    'total_refunds', (SELECT total_refunds FROM ret_totals),
    'total_cost', CASE WHEN p_is_admin THEN
      GREATEST(0, COALESCE(round(sum(o.total_cost) FILTER (WHERE o.order_status <> 'CANCELLED'), 2), 0) - (SELECT cost_reversed FROM ret_totals))
      ELSE 0 END,
    'net_profit', CASE WHEN p_is_admin THEN
      COALESCE(round(sum(o.total_profit) FILTER (WHERE o.order_status <> 'CANCELLED'), 2), 0) - (SELECT profit_reversed FROM ret_totals)
      ELSE 0 END,
    'total_discount', COALESCE(round(sum(o.discount) FILTER (WHERE o.order_status <> 'CANCELLED'), 2), 0),
    'total_orders', count(*) FILTER (WHERE o.order_status <> 'CANCELLED'),
    'all_orders_count', count(*),
    'cancelled_orders', count(*) FILTER (WHERE o.order_status = 'CANCELLED'),
    'pending_orders', count(*) FILTER (WHERE o.order_status = 'PENDING'),
    'preparing_orders', count(*) FILTER (WHERE o.order_status = 'PREPARING'),
    'ready_orders', count(*) FILTER (WHERE o.order_status = 'READY'),
    'completed_orders', count(*) FILTER (WHERE o.order_status = 'COMPLETED'),
    'cash_sales', COALESCE(round(sum(o.total_amount - o.refunded_amount) FILTER (WHERE o.order_status <> 'CANCELLED' AND o.payment_status = 'PAID' AND o.payment_method = 'CASH'), 2), 0),
    'upi_sales', COALESCE(round(sum(o.total_amount - o.refunded_amount) FILTER (WHERE o.order_status <> 'CANCELLED' AND o.payment_status = 'PAID' AND o.payment_method = 'UPI'), 2), 0),
    'other_sales', COALESCE(round(sum(o.total_amount - o.refunded_amount) FILTER (WHERE o.order_status <> 'CANCELLED' AND o.payment_status = 'PAID' AND o.payment_method = 'OTHER'), 2), 0),
    'unpaid_amount', COALESCE(round(sum(o.total_amount - o.refunded_amount) FILTER (WHERE o.order_status <> 'CANCELLED' AND o.payment_status = 'UNPAID'), 2), 0),
    'average_order_value', CASE
      WHEN count(*) FILTER (WHERE o.order_status <> 'CANCELLED') > 0 THEN
        round(sum(o.total_amount - o.refunded_amount) FILTER (WHERE o.order_status <> 'CANCELLED') / count(*) FILTER (WHERE o.order_status <> 'CANCELLED'), 2)
      ELSE 0
    END
  )
  INTO v_summary
  FROM scoped_orders o;

  WITH line_agg AS (
    SELECT oi.item_name,
           sum(oi.quantity - oi.returned_qty)::INTEGER AS quantity_sold,
           round(sum(oi.unit_price * (oi.quantity - oi.returned_qty)), 2) AS revenue,
           round(sum(oi.unit_cost * (oi.quantity - oi.returned_qty)), 2) AS cost,
           round(sum((oi.unit_price - oi.unit_cost) * (oi.quantity - oi.returned_qty)), 2) AS profit
    FROM public.order_items oi
    INNER JOIN public.orders o ON o.id = oi.order_id
    WHERE o.shop_id = p_shop_id
      AND o.archived_at IS NULL
      AND o.order_status <> 'CANCELLED'
      AND (p_start_date IS NULL OR o.token_date >= p_start_date)
      AND (p_end_date IS NULL OR o.token_date <= p_end_date)
    GROUP BY oi.item_name
    HAVING sum(oi.quantity - oi.returned_qty) > 0
    ORDER BY sum(oi.quantity - oi.returned_qty) DESC, sum(oi.unit_price * (oi.quantity - oi.returned_qty)) DESC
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
           sum(oi.quantity - oi.returned_qty)::INTEGER AS quantity_sold,
           round(sum(oi.unit_price * (oi.quantity - oi.returned_qty)), 2) AS revenue,
           round(sum((oi.unit_price - oi.unit_cost) * (oi.quantity - oi.returned_qty)), 2) AS profit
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
    HAVING sum(oi.quantity - oi.returned_qty) > 0
    ORDER BY sum(oi.unit_price * (oi.quantity - oi.returned_qty)) DESC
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
           COALESCE(round(sum(o.total_amount - o.refunded_amount) FILTER (WHERE o.order_status <> 'CANCELLED'), 2), 0) AS revenue,
           GREATEST(0, COALESCE(round(sum(o.total_cost - COALESCE((
             SELECT sum(r.cost_reversed) FROM public.order_returns r WHERE r.order_id = o.id
           ), 0)) FILTER (WHERE o.order_status <> 'CANCELLED'), 2), 0)) AS cost,
           COALESCE(round(sum(o.total_profit - COALESCE((
             SELECT sum(r.profit_reversed) FROM public.order_returns r WHERE r.order_id = o.id
           ), 0)) FILTER (WHERE o.order_status <> 'CANCELLED'), 2), 0) AS profit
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
