import { getDatabaseUrl, getSql, mapPgError } from './_lib/db.js';
import {
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE_SEC,
  buildClearSessionCookie,
  buildSessionCookie,
  extractClientHash,
  generateSessionToken,
  hashSecret,
  hashSessionToken,
  isSameOrigin,
  isValidHttpUrl,
  isValidUuid,
  parseCookies,
  verifySecret,
} from './_lib/security.js';

function sendJson(res, status, data, headers = {}) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  for (const [k, v] of Object.entries(headers)) {
    res.setHeader(k, v);
  }
  res.end(JSON.stringify(data));
}

async function readJsonBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') {
    return req.body ? JSON.parse(req.body) : {};
  }
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > 1024 * 256) {
      const err = new Error('Request payload too large.');
      err.statusCode = 413;
      throw err;
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  return raw ? JSON.parse(raw) : {};
}

function getShopSlug(url) {
  return (
    url.searchParams.get('slug') ||
    process.env.VITE_SHOP_SLUG ||
    process.env.SHOP_SLUG ||
    'default'
  ).trim();
}

function isLicenseActive(shop) {
  if (!shop || !shop.is_active) return false;
  if (shop.license_status === 'SUSPENDED' || shop.license_status === 'EXPIRED') {
    return false;
  }
  if (shop.license_expires_at) {
    const expMs = new Date(shop.license_expires_at).getTime();
    if (Number.isFinite(expMs) && expMs < Date.now()) return false;
  }
  return true;
}

function generateLicenseKey() {
  const seg = () => Math.random().toString(36).slice(2, 6).toUpperCase().padEnd(4, 'X');
  return `KITE-${seg()}-${seg()}-${seg()}`;
}

const STARTER_TEMPLATES = {
  kite: {
    categories: ['Kites', 'Manjha & Spools', 'Accessories'],
    items: [
      { cat: 'Kites', name: 'Paper Kite (Small)', cost: 5, sell: 10, icon: '🪁' },
      { cat: 'Kites', name: 'Fighter Kite (Big)', cost: 12, sell: 25, icon: '🪁' },
      { cat: 'Manjha & Spools', name: 'Cotton Thread Roll', cost: 40, sell: 70, icon: '🧵' },
      { cat: 'Manjha & Spools', name: 'Wooden Firki (Spool)', cost: 60, sell: 110, icon: '🪵' },
      { cat: 'Accessories', name: 'Kite Repair Tape', cost: 8, sell: 20, icon: '🩹' },
    ],
  },
  kirana: {
    categories: ['Staples', 'Daily Needs', 'Household'],
    items: [
      { cat: 'Staples', name: 'Sugar (1 kg)', cost: 40, sell: 46, icon: '🛍️' },
      { cat: 'Staples', name: 'Wheat Flour (5 kg)', cost: 185, sell: 220, icon: '🌾' },
      { cat: 'Daily Needs', name: 'Cooking Oil (1 L)', cost: 115, sell: 135, icon: '🛢️' },
      { cat: 'Daily Needs', name: 'Salt Pack (1 kg)', cost: 20, sell: 26, icon: '🧂' },
      { cat: 'Household', name: 'Bath Soap Bar', cost: 25, sell: 35, icon: '🧼' },
    ],
  },
  crackers: {
    categories: ['Sparklers', 'Sound Crackers', 'Sky & Fancy'],
    items: [
      { cat: 'Sparklers', name: 'Electric Sparklers (Box)', cost: 35, sell: 60, icon: '✨' },
      { cat: 'Sparklers', name: 'Flower Pots (Big)', cost: 70, sell: 120, icon: '🎆' },
      { cat: 'Sound Crackers', name: 'Ground Chakkar (Box)', cost: 55, sell: 95, icon: '🌀' },
      { cat: 'Sound Crackers', name: 'Laxmi Crackers (Pack)', cost: 40, sell: 75, icon: '🧨' },
      { cat: 'Sky & Fancy', name: 'Sky Rockets (Pack)', cost: 90, sell: 160, icon: '🚀' },
    ],
  },
  cafe: {
    categories: ['Beverages', 'Snacks'],
    items: [
      { cat: 'Beverages', name: 'Masala Tea', cost: 5, sell: 15, icon: '🍵' },
      { cat: 'Beverages', name: 'Coffee', cost: 10, sell: 25, icon: '☕' },
      { cat: 'Beverages', name: 'Cold Coffee', cost: 20, sell: 45, icon: '🥤' },
      { cat: 'Snacks', name: 'Veg Sandwich', cost: 25, sell: 50, icon: '🥪' },
      { cat: 'Snacks', name: 'Samosa', cost: 8, sell: 15, icon: '🥟' },
    ],
  },
};

function normalizeFeatureFlags(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    analytics: src.analytics !== false,
    billing: src.billing !== false,
    csv_export: src.csv_export !== false,
    qr_payment: src.qr_payment !== false,
  };
}

async function ensureDefaultCategoryId(sql, shopId) {
  const existing = await sql`
    SELECT id FROM public.categories
    WHERE shop_id = ${shopId}::UUID
    ORDER BY sort_order ASC, created_at ASC
    LIMIT 1
  `;
  if (existing[0]?.id) return existing[0].id;

  await sql`
    INSERT INTO public.categories (shop_id, name, sort_order, is_demo)
    VALUES (${shopId}::UUID, 'General', 0, false)
    ON CONFLICT (shop_id, lower(btrim(name))) DO NOTHING
  `;
  const created = await sql`
    SELECT id FROM public.categories
    WHERE shop_id = ${shopId}::UUID
    ORDER BY sort_order ASC, created_at ASC
    LIMIT 1
  `;
  return created[0]?.id || null;
}

async function getActiveShop(sql, slug) {
  const rows = await sql`
    SELECT
      s.id AS shop_id,
      s.slug AS shop_slug,
      s.is_active,
      s.license_key,
      s.license_plan,
      s.license_status,
      s.license_expires_at,
      s.max_products,
      s.theme_preset,
      s.feature_flags,
      COALESCE(st.shop_name, s.name) AS shop_name,
      st.shop_address,
      st.shop_phone,
      st.gst_number,
      st.bill_footer,
      st.shop_logo_url,
      st.payment_qr_url,
      (to_jsonb(st)->>'upi_id') AS upi_id,
      COALESCE(st.currency, 'INR') AS currency,
      COALESCE(st.timezone, 'Asia/Kolkata') AS timezone,
      COALESCE(st.opening_status, true) AS opening_status,
      (st.counter_pin_hash IS NOT NULL) AS has_counter_pin,
      st.updated_at
    FROM public.shops s
    LEFT JOIN public.settings st ON st.shop_id = s.id
    WHERE s.slug = ${slug}
    LIMIT 1
  `;
  return rows[0] || null;
}

async function getAuthenticatedSession(sql, req, slug) {
  const cookies = parseCookies(req.headers?.cookie);
  const rawToken = cookies[SESSION_COOKIE_NAME];
  if (!rawToken) return null;

  const tokenHash = hashSessionToken(rawToken);
  const rows = await sql`
    SELECT
      se.id AS session_id,
      u.id AS user_id,
      u.email,
      s.id AS shop_id,
      s.slug AS shop_slug,
      s.is_active,
      s.license_plan,
      s.license_status,
      s.license_expires_at,
      s.max_products,
      s.theme_preset,
      s.feature_flags,
      sm.role,
      COALESCE(st.shop_name, s.name) AS shop_name,
      st.shop_address,
      st.shop_phone,
      st.gst_number,
      st.bill_footer,
      st.shop_logo_url,
      st.payment_qr_url,
      (to_jsonb(st)->>'upi_id') AS upi_id,
      COALESCE(st.currency, 'INR') AS currency,
      COALESCE(st.timezone, 'Asia/Kolkata') AS timezone,
      COALESCE(st.opening_status, true) AS opening_status,
      (st.counter_pin_hash IS NOT NULL) AS has_counter_pin,
      st.updated_at
    FROM public.sessions se
    INNER JOIN public.users u ON u.id = se.user_id
    INNER JOIN public.shop_members sm ON sm.user_id = u.id
    INNER JOIN public.shops s ON s.id = sm.shop_id
    LEFT JOIN public.settings st ON st.shop_id = s.id
    WHERE se.token_hash = ${tokenHash}
      AND se.expires_at > now()
    ORDER BY (s.slug = ${slug}) DESC, sm.created_at ASC
    LIMIT 1
  `;
  if (!rows[0]) return null;
  const r = rows[0];
  const flags = normalizeFeatureFlags(r.feature_flags);
  return {
    sessionId: r.session_id,
    user: { id: r.user_id, email: r.email },
    shopContext: {
      shop_id: r.shop_id,
      shop_slug: r.shop_slug,
      role: r.role,
      shop_name: r.shop_name,
      shop_address: r.shop_address || '',
      shop_phone: r.shop_phone || '',
      gst_number: r.gst_number || '',
      bill_footer: r.bill_footer || 'Thank you for shopping with us!',
      shop_logo_url: r.shop_logo_url,
      payment_qr_url: r.payment_qr_url,
      upi_id: r.upi_id || '',
      currency: r.currency,
      timezone: r.timezone,
      opening_status: r.opening_status,
      has_counter_pin: r.has_counter_pin,
      theme_preset: r.theme_preset || 'teal',
      license_plan: r.license_plan,
      license_status: r.license_status,
      license_expires_at: r.license_expires_at,
      license_active: isLicenseActive(r),
      max_products: r.max_products,
      feature_flags: flags,
      updated_at: r.updated_at,
    },
    isAdmin: ['super_admin', 'owner', 'admin'].includes(r.role),
    isSuperAdmin: r.role === 'super_admin',
  };
}

function requireLicenseAndFeature(auth, featureKey = null) {
  if (auth.isSuperAdmin) return;
  if (!auth.shopContext.license_active) {
    const err = new Error('Shop license is suspended or expired. Contact your administrator.');
    err.statusCode = 403;
    throw err;
  }
  if (featureKey && auth.shopContext.feature_flags?.[featureKey] === false) {
    const err = new Error(`Module "${featureKey}" is disabled for your shop plan.`);
    err.statusCode = 403;
    throw err;
  }
}

function requireAdmin(auth) {
  if (!auth.isAdmin) {
    const err = new Error('Admin access required.');
    err.statusCode = 403;
    throw err;
  }
}

function requireSuperAdmin(auth) {
  if (!auth.isSuperAdmin) {
    const err = new Error('Super admin access required.');
    err.statusCode = 403;
    throw err;
  }
}

export default async function handler(req, res) {
  const url = new URL(req.url || '/', `http://${req.headers?.host || 'localhost'}`);
  const pathname = url.pathname.replace(/\/+$/, '') || '/';
  const method = (req.method || 'GET').toUpperCase();

  try {
    if (pathname === '/api/health' && method === 'GET') {
      return sendJson(res, 200, { ok: true, dbConfigured: Boolean(getDatabaseUrl()) });
    }

    // Same-origin CSRF guard on state-changing requests
    if (['POST', 'PATCH', 'PUT', 'DELETE'].includes(method) && !isSameOrigin(req)) {
      return sendJson(res, 403, { error: 'Cross-origin request blocked.' });
    }

    const sql = getSql();
    const slug = getShopSlug(url);

    // ------------------------------------------------------------------
    // PUBLIC ROUTES (zero login required; never expose cost/profit/phone)
    // ------------------------------------------------------------------
    if (pathname === '/api/public/menu' && method === 'GET') {
      const requestedSlug = (url.searchParams.get('slug') || '').trim().toLowerCase();
      if (!requestedSlug) {
        return sendJson(res, 400, { error: 'Store QR link is required.' });
      }
      const shop = await getActiveShop(sql, requestedSlug);
      if (!shop || !isLicenseActive(shop)) {
        return sendJson(res, 404, { error: 'Menu unavailable.' });
      }

      const [categories, items] = await Promise.all([
        sql`
          SELECT id, name, sort_order
          FROM public.categories
          WHERE shop_id = ${shop.shop_id}
          ORDER BY sort_order ASC, name ASC
        `,
        sql`
          SELECT id, category_id, name, selling_price, in_stock, icon, image_url
          FROM public.items
          WHERE shop_id = ${shop.shop_id}
          ORDER BY name ASC
        `,
      ]);

      return sendJson(res, 200, {
        shop: {
          shop_id: shop.shop_id,
          shop_slug: shop.shop_slug,
          shop_name: shop.shop_name,
          shop_logo_url: shop.shop_logo_url,
          payment_qr_url: shop.payment_qr_url,
          currency: shop.currency,
          timezone: shop.timezone,
          opening_status: shop.opening_status,
          theme_preset: shop.theme_preset || 'teal',
        },
        categories,
        items,
      });
    }

    if (pathname === '/api/public/orders' && method === 'POST') {
      const body = await readJsonBody(req);
      const targetSlug = String(body.shopSlug || url.searchParams.get('slug') || '')
        .trim()
        .toLowerCase();
      if (!targetSlug) {
        return sendJson(res, 400, { error: 'Store QR link is required.' });
      }
      const shop = await getActiveShop(sql, targetSlug);
      if (!shop || !isLicenseActive(shop)) {
        return sendJson(res, 403, { error: 'Menu unavailable.' });
      }

      if (!body.idempotencyKey || String(body.idempotencyKey).trim().length < 8) {
        return sendJson(res, 400, { error: 'Invalid idempotency key.' });
      }

      const clientHash = extractClientHash(req, shop.shop_id);
      const rows = await sql`
        SELECT public.create_order_atomic(
          ${shop.shop_id}::UUID,
          'QR',
          ${JSON.stringify(body.items || [])}::JSONB,
          ${String(body.idempotencyKey).trim()},
          ${body.customerName || null},
          ${body.customerPhone || null},
          0,
          'UNPAID',
          NULL,
          false,
          ${clientHash},
          NULL,
          NULL,
          NULL,
          NULL
        ) AS receipt
      `;
      return sendJson(res, 201, rows[0].receipt);
    }

    if (pathname === '/api/public/track' && method === 'GET') {
      const orderId = url.searchParams.get('orderId') || '';
      if (!isValidUuid(orderId)) return sendJson(res, 404, { error: 'Order not found.' });

      const [orderRows, itemRows] = await Promise.all([
        sql`
          SELECT
            o.id AS order_id,
            s.slug AS shop_slug,
            o.token_number,
            o.token_date,
            o.bill_number,
            COALESCE(o.bill_shop_name, st.shop_name, s.name) AS shop_name,
            st.shop_logo_url,
            st.payment_qr_url,
            (to_jsonb(st)->>'upi_id') AS upi_id,
            COALESCE(st.currency, 'INR') AS currency,
            COALESCE(st.timezone, 'Asia/Kolkata') AS timezone,
            o.subtotal,
            o.discount,
            o.total_amount,
            o.refunded_amount,
            o.order_status,
            o.payment_status,
            o.created_at,
            o.completed_at
          FROM public.orders o
          INNER JOIN public.shops s ON s.id = o.shop_id AND s.is_active = true
          LEFT JOIN public.settings st ON st.shop_id = o.shop_id
          WHERE o.id = ${orderId}::UUID
            AND o.archived_at IS NULL
          LIMIT 1
        `,
        sql`
          SELECT item_name, quantity, unit_price, line_total
          FROM public.order_items
          WHERE order_id = ${orderId}::UUID
          ORDER BY id ASC
        `,
      ]);

      if (!orderRows[0]) return sendJson(res, 404, { error: 'Order not found.' });
      return sendJson(res, 200, { ...orderRows[0], items: itemRows });
    }

    // ------------------------------------------------------------------
    // AUTH ROUTES
    // ------------------------------------------------------------------
    if (pathname === '/api/auth/login' && method === 'POST') {
      const body = await readJsonBody(req);
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');
      if (!email || !password) {
        return sendJson(res, 400, { error: 'Email and password are required.' });
      }

      const userRows = await sql`
        SELECT u.id, u.email, u.password_hash
        FROM public.users u
        WHERE lower(btrim(u.email)) = ${email}
        LIMIT 1
      `;
      const user = userRows[0];
      if (!user || !verifySecret(password, user.password_hash)) {
        return sendJson(res, 401, { error: 'Invalid email or password.' });
      }

      const targetSlug = (body.shopSlug || slug).trim();
      const memberRows = await sql`
        SELECT
          s.id AS shop_id,
          s.slug AS shop_slug,
          s.is_active,
          s.license_plan,
          s.license_status,
          s.license_expires_at,
          s.max_products,
          s.theme_preset,
          s.feature_flags,
          sm.role,
          COALESCE(st.shop_name, s.name) AS shop_name,
          st.shop_address,
          st.shop_phone,
          st.gst_number,
          st.bill_footer,
          st.shop_logo_url,
          st.payment_qr_url,
          (to_jsonb(st)->>'upi_id') AS upi_id,
          COALESCE(st.currency, 'INR') AS currency,
          COALESCE(st.timezone, 'Asia/Kolkata') AS timezone,
          COALESCE(st.opening_status, true) AS opening_status,
          (st.counter_pin_hash IS NOT NULL) AS has_counter_pin,
          st.updated_at
        FROM public.shops s
        INNER JOIN public.shop_members sm ON sm.shop_id = s.id AND sm.user_id = ${user.id}::UUID
        LEFT JOIN public.settings st ON st.shop_id = s.id
        ORDER BY (s.slug = ${targetSlug}) DESC, sm.created_at ASC
        LIMIT 1
      `;
      if (!memberRows[0]) {
        return sendJson(res, 403, { error: 'This account is not assigned to any shop.' });
      }
      const m = memberRows[0];
      const shopContext = {
        shop_id: m.shop_id,
        shop_slug: m.shop_slug,
        role: m.role,
        shop_name: m.shop_name,
        shop_address: m.shop_address || '',
        shop_phone: m.shop_phone || '',
        gst_number: m.gst_number || '',
        bill_footer: m.bill_footer || 'Thank you for shopping with us!',
        shop_logo_url: m.shop_logo_url,
        payment_qr_url: m.payment_qr_url,
        upi_id: m.upi_id || '',
        currency: m.currency,
        timezone: m.timezone,
        opening_status: m.opening_status,
        has_counter_pin: m.has_counter_pin,
        theme_preset: m.theme_preset || 'teal',
        license_plan: m.license_plan,
        license_status: m.license_status,
        license_expires_at: m.license_expires_at,
        license_active: isLicenseActive(m),
        max_products: m.max_products,
        feature_flags: normalizeFeatureFlags(m.feature_flags),
        updated_at: m.updated_at,
      };

      // Prune expired sessions opportunistically
      await sql`DELETE FROM public.sessions WHERE expires_at <= now()`;

      const rawToken = generateSessionToken();
      const tokenHash = hashSessionToken(rawToken);
      const expiresAt = new Date(Date.now() + SESSION_MAX_AGE_SEC * 1000).toISOString();

      await sql`
        INSERT INTO public.sessions (token_hash, user_id, expires_at)
        VALUES (${tokenHash}, ${user.id}::UUID, ${expiresAt}::TIMESTAMPTZ)
      `;

      return sendJson(
        res,
        200,
        {
          user: { id: user.id, email: user.email },
          shopContext,
        },
        { 'Set-Cookie': buildSessionCookie(rawToken, req) }
      );
    }

    if (pathname === '/api/auth/logout' && method === 'POST') {
      const cookies = parseCookies(req.headers?.cookie);
      const rawToken = cookies[SESSION_COOKIE_NAME];
      if (rawToken) {
        await sql`DELETE FROM public.sessions WHERE token_hash = ${hashSessionToken(rawToken)}`;
      }
      return sendJson(
        res,
        200,
        { ok: true },
        { 'Set-Cookie': buildClearSessionCookie(req) }
      );
    }

    if (pathname === '/api/auth/me' && method === 'GET') {
      const auth = await getAuthenticatedSession(sql, req, slug);
      if (!auth) return sendJson(res, 401, { error: 'Authentication required.' });
      return sendJson(res, 200, {
        user: auth.user,
        shopContext: auth.shopContext,
      });
    }

    // ------------------------------------------------------------------
    // PROTECTED ADMIN ROUTES
    // ------------------------------------------------------------------
    if (pathname.startsWith('/api/admin/')) {
      const auth = await getAuthenticatedSession(sql, req, slug);
      if (!auth) return sendJson(res, 401, { error: 'Authentication required.' });
      const shopId = auth.shopContext.shop_id;

      // Settings
      if (pathname === '/api/admin/settings' && method === 'POST') {
        requireAdmin(auth);
        const body = await readJsonBody(req);
        const name = String(body.shop_name || '').trim();
        const logoUrl = String(body.shop_logo_url || '').trim() || null;
        const shopAddress = String(body.shop_address || '').trim().slice(0, 240) || null;
        const shopPhone = String(body.shop_phone || '').trim().slice(0, 30) || null;
        const gstNumber = String(body.gst_number || '').trim().toUpperCase().slice(0, 30) || null;
        const billFooter = String(body.bill_footer || '').trim().slice(0, 160) || 'Thank you for shopping with us!';
        const currency = String(body.currency || 'INR').trim().toUpperCase();
        const timezone = String(body.timezone || 'Asia/Kolkata').trim();
        const openingStatus = Boolean(body.opening_status);

        if (!name || name.length > 100) {
          return sendJson(res, 400, { error: 'Shop name must be 1 to 100 characters.' });
        }
        if (!isValidHttpUrl(logoUrl)) {
          return sendJson(res, 400, { error: 'Logo URL must start with http:// or https://' });
        }
        if (!/^[A-Z]{3}$/.test(currency)) {
          return sendJson(res, 400, { error: 'Currency must be a 3-letter ISO code.' });
        }
        const tzCheck = await sql`SELECT 1 FROM pg_timezone_names WHERE name = ${timezone} LIMIT 1`;
        if (!tzCheck[0]) {
          return sendJson(res, 400, { error: `Invalid timezone: ${timezone}` });
        }

        await sql`UPDATE public.shops SET name = ${name} WHERE id = ${shopId}::UUID`;
        await sql`
          INSERT INTO public.settings (
            shop_id, shop_name, shop_logo_url, shop_address, shop_phone,
            gst_number, bill_footer, currency, timezone, opening_status
          )
          VALUES (
            ${shopId}::UUID, ${name}, ${logoUrl}, ${shopAddress}, ${shopPhone},
            ${gstNumber}, ${billFooter}, ${currency}, ${timezone}, ${openingStatus}
          )
          ON CONFLICT (shop_id) DO UPDATE SET
            shop_name = EXCLUDED.shop_name,
            shop_logo_url = EXCLUDED.shop_logo_url,
            shop_address = EXCLUDED.shop_address,
            shop_phone = EXCLUDED.shop_phone,
            gst_number = EXCLUDED.gst_number,
            bill_footer = EXCLUDED.bill_footer,
            currency = EXCLUDED.currency,
            timezone = EXCLUDED.timezone,
            opening_status = EXCLUDED.opening_status
        `;
        return sendJson(res, 200, { ok: true });
      }

      // Counter PIN
      if (pathname === '/api/admin/pin' && method === 'POST') {
        requireAdmin(auth);
        const body = await readJsonBody(req);
        const pin = String(body.pin || '').trim();
        if (!pin) {
          await sql`UPDATE public.settings SET counter_pin_hash = NULL WHERE shop_id = ${shopId}::UUID`;
          return sendJson(res, 200, { has_counter_pin: false });
        }
        if (!/^\d{4,6}$/.test(pin)) {
          return sendJson(res, 400, { error: 'Counter PIN must be 4 to 6 digits.' });
        }
        const pinHash = hashSecret(pin);
        await sql`UPDATE public.settings SET counter_pin_hash = ${pinHash} WHERE shop_id = ${shopId}::UUID`;
        return sendJson(res, 200, { has_counter_pin: true });
      }

      if (pathname === '/api/admin/pin/verify' && method === 'POST') {
        const body = await readJsonBody(req);
        const rows = await sql`
          SELECT counter_pin_hash FROM public.settings WHERE shop_id = ${shopId}::UUID LIMIT 1
        `;
        const hash = rows[0]?.counter_pin_hash;
        if (!hash) return sendJson(res, 200, { valid: true });
        return sendJson(res, 200, { valid: verifySecret(String(body.pin || '').trim(), hash) });
      }

      // Payment QR URL & optional UPI ID for direct tap-to-pay
      if (pathname === '/api/admin/payment-qr' && method === 'POST') {
        requireAdmin(auth);
        requireLicenseAndFeature(auth, 'qr_payment');
        const body = await readJsonBody(req);
        const qrUrl = body.payment_qr_url !== undefined
          ? (String(body.payment_qr_url || '').trim() || null)
          : undefined;
        const upiId = body.upi_id !== undefined
          ? (String(body.upi_id || '').trim() || null)
          : undefined;

        if (qrUrl !== undefined && !isValidHttpUrl(qrUrl)) {
          return sendJson(res, 400, { error: 'Payment QR URL must start with http:// or https://' });
        }
        if (upiId !== undefined && upiId !== null && !/^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9.-]{2,32}$/.test(upiId)) {
          return sendJson(res, 400, { error: 'Enter a valid UPI ID (e.g. shopname@okicici).' });
        }

        const curRows = await sql`
          SELECT payment_qr_url, (to_jsonb(settings)->>'upi_id') AS upi_id
          FROM public.settings
          WHERE shop_id = ${shopId}::UUID
          LIMIT 1
        `;
        const nextQrUrl = qrUrl !== undefined ? qrUrl : (curRows[0]?.payment_qr_url || null);
        const nextUpiId = upiId !== undefined ? upiId : (curRows[0]?.upi_id || null);

        if (upiId === undefined || upiId === curRows[0]?.upi_id) {
          await sql`
            UPDATE public.settings
            SET payment_qr_url = ${nextQrUrl}
            WHERE shop_id = ${shopId}::UUID
          `;
        } else {
          try {
            await sql`
              UPDATE public.settings
              SET payment_qr_url = ${nextQrUrl},
                  upi_id = ${nextUpiId}
              WHERE shop_id = ${shopId}::UUID
            `;
          } catch (pgErr) {
            if (pgErr?.code === '42703') {
              await sql`
                UPDATE public.settings
                SET payment_qr_url = ${nextQrUrl}
                WHERE shop_id = ${shopId}::UUID
              `;
              return sendJson(res, 400, {
                error: 'QR URL saved, but run neon/migrations/004_upi_id.sql in Neon SQL Editor to enable UPI ID tap-to-pay.',
              });
            }
            throw pgErr;
          }
        }
        return sendJson(res, 200, { payment_qr_url: nextQrUrl, upi_id: nextUpiId });
      }

      // Demo cleanup
      if (pathname === '/api/admin/demo-cleanup' && method === 'POST') {
        requireAdmin(auth);
        const deletedItems = await sql`
          DELETE FROM public.items WHERE shop_id = ${shopId}::UUID AND is_demo = true RETURNING id
        `;
        const deletedCats = await sql`
          DELETE FROM public.categories c
          WHERE c.shop_id = ${shopId}::UUID
            AND c.is_demo = true
            AND NOT EXISTS (SELECT 1 FROM public.items i WHERE i.category_id = c.id)
          RETURNING id
        `;
        return sendJson(res, 200, {
          deleted_items: deletedItems.length,
          deleted_categories: deletedCats.length,
        });
      }

      // Categories
      if (pathname === '/api/admin/categories' && method === 'GET') {
        const rows = await sql`
          SELECT id, shop_id, name, sort_order, is_demo, created_at
          FROM public.categories
          WHERE shop_id = ${shopId}::UUID
          ORDER BY sort_order ASC, name ASC
        `;
        return sendJson(res, 200, rows);
      }

      if (pathname === '/api/admin/categories' && method === 'POST') {
        requireAdmin(auth);
        const body = await readJsonBody(req);
        const name = String(body.name || '').trim();
        const sortOrder = Number.isFinite(Number(body.sortOrder)) ? Math.trunc(Number(body.sortOrder)) : 0;
        const rows = await sql`
          INSERT INTO public.categories (shop_id, name, sort_order, is_demo)
          VALUES (${shopId}::UUID, ${name}, ${sortOrder}, false)
          RETURNING id, shop_id, name, sort_order, is_demo, created_at
        `;
        return sendJson(res, 201, rows[0]);
      }

      const catMatch = pathname.match(/^\/api\/admin\/categories\/([^/]+)$/);
      if (catMatch) {
        requireAdmin(auth);
        const id = catMatch[1];
        if (!isValidUuid(id)) return sendJson(res, 400, { error: 'Invalid category ID.' });

        if (method === 'PATCH') {
          const body = await readJsonBody(req);
          const name = String(body.name || '').trim();
          const sortOrder =
            body.sortOrder !== undefined && Number.isFinite(Number(body.sortOrder))
              ? Math.trunc(Number(body.sortOrder))
              : 0;
          const rows = await sql`
            UPDATE public.categories
            SET name = ${name}, sort_order = ${sortOrder}
            WHERE shop_id = ${shopId}::UUID AND id = ${id}::UUID
            RETURNING id, shop_id, name, sort_order, is_demo, created_at
          `;
          if (!rows[0]) return sendJson(res, 404, { error: 'Category not found.' });
          return sendJson(res, 200, rows[0]);
        }

        if (method === 'DELETE') {
          await sql`DELETE FROM public.categories WHERE shop_id = ${shopId}::UUID AND id = ${id}::UUID`;
          return sendJson(res, 200, { ok: true });
        }
      }

      // Items
      if (pathname === '/api/admin/items' && method === 'GET') {
        const onlyRefs = url.searchParams.get('refsOnly') === '1';
        const rows = onlyRefs
          ? await sql`SELECT category_id FROM public.items WHERE shop_id = ${shopId}::UUID`
          : await sql`
              SELECT id, shop_id, category_id, name, cost_price, selling_price,
                     in_stock, icon, image_url, is_demo, created_at, updated_at
              FROM public.items
              WHERE shop_id = ${shopId}::UUID
              ORDER BY name ASC
            `;
        return sendJson(res, 200, rows);
      }

      if (pathname === '/api/admin/items' && method === 'POST') {
        requireAdmin(auth);
        requireLicenseAndFeature(auth);
        if (!auth.isSuperAdmin) {
          const countRow = await sql`
            SELECT count(*)::INTEGER AS total FROM public.items WHERE shop_id = ${shopId}::UUID
          `;
          if ((countRow[0]?.total || 0) >= (auth.shopContext.max_products || 100)) {
            return sendJson(res, 403, {
              error: `Product limit reached (${auth.shopContext.max_products}). Ask Super Admin to upgrade your license.`,
            });
          }
        }
        const body = await readJsonBody(req);
        const itemName = String(body.name || '').trim();
        const costRaw = body.costPrice === '' || body.costPrice === null || body.costPrice === undefined ? 0 : Number(body.costPrice);
        const sellRaw = Number(body.sellingPrice);
        if (!itemName || itemName.length > 120) {
          return sendJson(res, 400, { error: 'Product name is required (max 120 characters).' });
        }
        if (!Number.isFinite(costRaw) || costRaw < 0 || !Number.isFinite(sellRaw) || sellRaw < 0) {
          return sendJson(res, 400, { error: 'Prices must be 0 or higher.' });
        }
        const cleanUrl = String(body.imageUrl || '').trim() || null;
        if (!isValidHttpUrl(cleanUrl)) {
          return sendJson(res, 400, { error: 'Image URL must start with http:// or https://' });
        }
        let categoryId = isValidUuid(body.categoryId) ? body.categoryId : null;
        if (categoryId) {
          const checkCat = await sql`
            SELECT id FROM public.categories WHERE shop_id = ${shopId}::UUID AND id = ${categoryId}::UUID LIMIT 1
          `;
          if (!checkCat[0]) categoryId = null;
        }
        if (!categoryId) {
          categoryId = await ensureDefaultCategoryId(sql, shopId);
        }
        const rows = await sql`
          INSERT INTO public.items (
            shop_id, category_id, name, cost_price, selling_price,
            in_stock, icon, image_url, is_demo
          )
          VALUES (
            ${shopId}::UUID,
            ${categoryId}::UUID,
            ${itemName},
            ${Number(costRaw.toFixed(2))},
            ${Number(sellRaw.toFixed(2))},
            ${Boolean(body.inStock ?? true)},
            ${String(body.icon || '🛍️').trim().slice(0, 16) || '🛍️'},
            ${cleanUrl},
            false
          )
          RETURNING id, shop_id, category_id, name, cost_price, selling_price,
                    in_stock, icon, image_url, is_demo, created_at, updated_at
        `;
        return sendJson(res, 201, rows[0]);
      }

      const itemStockMatch = pathname.match(/^\/api\/admin\/items\/([^/]+)\/stock$/);
      if (itemStockMatch && method === 'PATCH') {
        requireAdmin(auth);
        const id = itemStockMatch[1];
        if (!isValidUuid(id)) return sendJson(res, 400, { error: 'Invalid product ID.' });
        const body = await readJsonBody(req);
        const rows = await sql`
          UPDATE public.items
          SET in_stock = ${Boolean(body.inStock)}
          WHERE shop_id = ${shopId}::UUID AND id = ${id}::UUID
          RETURNING id, in_stock, updated_at
        `;
        if (!rows[0]) return sendJson(res, 404, { error: 'Product not found.' });
        return sendJson(res, 200, rows[0]);
      }

      const itemMatch = pathname.match(/^\/api\/admin\/items\/([^/]+)$/);
      if (itemMatch) {
        requireAdmin(auth);
        const id = itemMatch[1];
        if (!isValidUuid(id)) return sendJson(res, 400, { error: 'Invalid product ID.' });

        if (method === 'PATCH') {
          const body = await readJsonBody(req);
          const itemName = String(body.name || '').trim();
          const costRaw = body.costPrice === '' || body.costPrice === null || body.costPrice === undefined ? 0 : Number(body.costPrice);
          const sellRaw = Number(body.sellingPrice);
          if (!itemName || itemName.length > 120) {
            return sendJson(res, 400, { error: 'Product name is required (max 120 characters).' });
          }
          if (!Number.isFinite(costRaw) || costRaw < 0 || !Number.isFinite(sellRaw) || sellRaw < 0) {
            return sendJson(res, 400, { error: 'Prices must be 0 or higher.' });
          }
          const cleanUrl = String(body.imageUrl || '').trim() || null;
          if (!isValidHttpUrl(cleanUrl)) {
            return sendJson(res, 400, { error: 'Image URL must start with http:// or https://' });
          }
          const requestedCat = isValidUuid(body.categoryId) ? body.categoryId : null;
          const rows = await sql`
            UPDATE public.items
            SET
              category_id = COALESCE(${requestedCat}::UUID, category_id),
              name = ${itemName},
              cost_price = ${Number(costRaw.toFixed(2))},
              selling_price = ${Number(sellRaw.toFixed(2))},
              in_stock = ${Boolean(body.inStock)},
              icon = ${String(body.icon || '🛍️').trim().slice(0, 16) || '🛍️'},
              image_url = ${cleanUrl}
            WHERE shop_id = ${shopId}::UUID AND id = ${id}::UUID
            RETURNING id, shop_id, category_id, name, cost_price, selling_price,
                      in_stock, icon, image_url, is_demo, created_at, updated_at
          `;
          if (!rows[0]) return sendJson(res, 404, { error: 'Product not found.' });
          return sendJson(res, 200, rows[0]);
        }

        if (method === 'DELETE') {
          await sql`DELETE FROM public.items WHERE shop_id = ${shopId}::UUID AND id = ${id}::UUID`;
          return sendJson(res, 200, { ok: true });
        }
      }

      // Orders & Bills (supports search by Bill No, Token, Customer, Phone, or Item Name)
      if (pathname === '/api/admin/orders' && method === 'GET') {
        const statusFilter = (url.searchParams.get('status') || 'UNPAID').toUpperCase();
        const searchQ = (url.searchParams.get('q') || '').trim();
        const likePattern = searchQ ? `%${searchQ}%` : null;
        const page = Math.max(0, Number.parseInt(url.searchParams.get('page') || '0', 10) || 0);
        const pageSize = Math.min(
          100,
          Math.max(1, Number.parseInt(url.searchParams.get('pageSize') || '25', 10) || 25)
        );
        const offset = page * pageSize;

        // When searching by bill no/item/phone, search across all non-archived bills unless narrowed
        const effectiveFilter =
          likePattern && (statusFilter === 'ACTIVE' || statusFilter === 'UNPAID')
            ? 'ALL'
            : statusFilter;
        const isActive = effectiveFilter === 'ACTIVE';
        const isUnpaid = effectiveFilter === 'UNPAID';
        const isPaid = effectiveFilter === 'PAID';
        const isAll = effectiveFilter === 'ALL';
        const ascending = !likePattern && ['ACTIVE', 'PENDING', 'PREPARING', 'READY'].includes(effectiveFilter);

        const countRows = await sql`
          SELECT count(*)::INTEGER AS total
          FROM public.orders o
          WHERE o.shop_id = ${shopId}::UUID
            AND o.archived_at IS NULL
            AND (
              (${isUnpaid} AND o.order_status <> 'CANCELLED' AND o.payment_status = 'UNPAID')
              OR (${isPaid} AND o.order_status <> 'CANCELLED' AND o.payment_status = 'PAID')
              OR (${isActive} AND o.order_status IN ('PENDING', 'PREPARING', 'READY'))
              OR ${isAll}
              OR (NOT ${isUnpaid} AND NOT ${isPaid} AND NOT ${isActive} AND NOT ${isAll} AND o.order_status = ${effectiveFilter})
            )
            AND (
              ${likePattern}::TEXT IS NULL
              OR COALESCE(o.bill_number, '') ILIKE ${likePattern}
              OR o.token_number::TEXT ILIKE ${likePattern}
              OR COALESCE(o.customer_name, '') ILIKE ${likePattern}
              OR COALESCE(o.customer_phone, '') ILIKE ${likePattern}
              OR COALESCE(o.bill_shop_name, '') ILIKE ${likePattern}
              OR EXISTS (
                SELECT 1 FROM public.order_items oi2
                WHERE oi2.order_id = o.id AND oi2.item_name ILIKE ${likePattern}
              )
            )
        `;

        const totalCount = countRows[0]?.total || 0;

        const orders = await sql`
          SELECT o.id, o.shop_id, o.token_number, o.token_date, o.bill_number,
                 o.bill_shop_name, o.bill_shop_address, o.bill_shop_phone, o.bill_gst_number,
                 o.customer_name, o.customer_phone,
                 o.source, o.subtotal, o.discount, o.total_amount, o.total_cost, o.total_profit,
                 o.refunded_amount,
                 o.payment_method, o.payment_status, o.order_status, o.created_at, o.updated_at, o.completed_at,
                 COALESCE((
                   SELECT json_agg(json_build_object(
                     'id', oi.id, 'item_id', oi.item_id, 'item_name', oi.item_name,
                     'quantity', oi.quantity, 'returned_qty', oi.returned_qty,
                     'unit_price', oi.unit_price, 'unit_cost', oi.unit_cost,
                     'line_total', oi.line_total, 'line_profit', oi.line_profit
                   ) ORDER BY oi.id ASC)
                   FROM public.order_items oi WHERE oi.order_id = o.id
                 ), '[]'::json) AS order_items,
                 COALESCE((
                   SELECT json_agg(json_build_object(
                     'id', r.id, 'order_item_id', r.order_item_id, 'item_name', r.item_name,
                     'quantity', r.quantity, 'unit_price', r.unit_price,
                     'refund_amount', r.refund_amount, 'reason', r.reason, 'created_at', r.created_at
                   ) ORDER BY r.created_at DESC)
                   FROM public.order_returns r WHERE r.order_id = o.id
                 ), '[]'::json) AS order_returns
          FROM public.orders o
          WHERE o.shop_id = ${shopId}::UUID
            AND o.archived_at IS NULL
            AND (
              (${isUnpaid} AND o.order_status <> 'CANCELLED' AND o.payment_status = 'UNPAID')
              OR (${isPaid} AND o.order_status <> 'CANCELLED' AND o.payment_status = 'PAID')
              OR (${isActive} AND o.order_status IN ('PENDING', 'PREPARING', 'READY'))
              OR ${isAll}
              OR (NOT ${isUnpaid} AND NOT ${isPaid} AND NOT ${isActive} AND NOT ${isAll} AND o.order_status = ${effectiveFilter})
            )
            AND (
              ${likePattern}::TEXT IS NULL
              OR COALESCE(o.bill_number, '') ILIKE ${likePattern}
              OR o.token_number::TEXT ILIKE ${likePattern}
              OR COALESCE(o.customer_name, '') ILIKE ${likePattern}
              OR COALESCE(o.customer_phone, '') ILIKE ${likePattern}
              OR COALESCE(o.bill_shop_name, '') ILIKE ${likePattern}
              OR EXISTS (
                SELECT 1 FROM public.order_items oi2
                WHERE oi2.order_id = o.id AND oi2.item_name ILIKE ${likePattern}
              )
            )
          ORDER BY
            CASE WHEN ${ascending} THEN o.created_at END ASC,
            CASE WHEN NOT ${ascending} THEN o.created_at END DESC
          LIMIT ${pageSize} OFFSET ${offset}
        `;

        return sendJson(res, 200, {
          orders,
          totalCount,
          hasMore: orders.length === pageSize && offset + pageSize < totalCount,
        });
      }

      if (pathname === '/api/admin/orders' && method === 'POST') {
        requireLicenseAndFeature(auth, 'billing');
        const body = await readJsonBody(req);
        const discount = Number(body.discount) || 0;
        if (discount > 0 && !auth.isAdmin) {
          return sendJson(res, 403, { error: 'Only owner or admin accounts can apply discounts.' });
        }
        const payStatus = String(body.paymentStatus || 'UNPAID').toUpperCase();
        const payMethod = payStatus === 'PAID' ? String(body.paymentMethod || '').toUpperCase() || null : null;
        if (!['UNPAID', 'PAID'].includes(payStatus)) {
          return sendJson(res, 400, { error: 'Invalid payment status.' });
        }
        if (payStatus === 'PAID' && !['CASH', 'UPI', 'OTHER'].includes(payMethod)) {
          return sendJson(res, 400, { error: 'Select a valid payment method.' });
        }

        const billShopName = String(body.billShopName || '').trim().slice(0, 100) || null;
        const billShopAddress = String(body.billShopAddress || '').trim().slice(0, 240) || null;
        const billShopPhone = String(body.billShopPhone || '').trim().slice(0, 30) || null;
        const billGstNumber = String(body.billGstNumber || '').trim().toUpperCase().slice(0, 30) || null;

        // Optionally save updated bill header as default shop header
        if (body.saveHeaderAsDefault && auth.isAdmin && billShopName) {
          await sql`UPDATE public.shops SET name = ${billShopName} WHERE id = ${shopId}::UUID`;
          await sql`
            UPDATE public.settings
            SET shop_name = ${billShopName},
                shop_address = COALESCE(${billShopAddress}, shop_address),
                shop_phone = COALESCE(${billShopPhone}, shop_phone),
                gst_number = COALESCE(${billGstNumber}, gst_number)
            WHERE shop_id = ${shopId}::UUID
          `;
        }

        const rows = await sql`
          SELECT public.create_order_atomic(
            ${shopId}::UUID,
            'COUNTER',
            ${JSON.stringify(body.items || [])}::JSONB,
            ${String(body.idempotencyKey || '').trim()},
            ${body.customerName || null},
            ${body.customerPhone || null},
            ${discount},
            ${payStatus},
            ${payMethod},
            ${payStatus === 'PAID' ? true : Boolean(body.markCompleted)},
            NULL,
            ${billShopName},
            ${billShopAddress},
            ${billShopPhone},
            ${billGstNumber}
          ) AS receipt
        `;
        return sendJson(res, 201, rows[0].receipt);
      }

      // Process customer item return on a bill (admin/owner/super_admin only)
      const ordReturnMatch = pathname.match(/^\/api\/admin\/orders\/([^/]+)\/returns$/);
      if (ordReturnMatch && method === 'POST') {
        requireAdmin(auth);
        const orderId = ordReturnMatch[1];
        if (!isValidUuid(orderId)) return sendJson(res, 400, { error: 'Invalid order ID.' });
        const body = await readJsonBody(req);
        if (!isValidUuid(body.orderItemId)) {
          return sendJson(res, 400, { error: 'Invalid bill line item ID.' });
        }
        const qty = Number.parseInt(body.quantity, 10);
        if (!Number.isFinite(qty) || qty < 1 || qty > 99) {
          return sendJson(res, 400, { error: 'Return quantity must be between 1 and 99.' });
        }

        const rows = await sql`
          SELECT public.process_item_return_atomic(
            ${shopId}::UUID,
            ${orderId}::UUID,
            ${body.orderItemId}::UUID,
            ${qty},
            ${String(body.reason || '').trim().slice(0, 200) || null},
            ${auth.user.id}::UUID
          ) AS result
        `;
        return sendJson(res, 201, rows[0].result);
      }

      const ordStatusMatch = pathname.match(/^\/api\/admin\/orders\/([^/]+)\/status$/);
      if (ordStatusMatch && method === 'PATCH') {
        const orderId = ordStatusMatch[1];
        if (!isValidUuid(orderId)) return sendJson(res, 400, { error: 'Invalid order ID.' });
        const body = await readJsonBody(req);
        const rows = await sql`
          SELECT public.update_order_status_atomic(
            ${shopId}::UUID,
            ${orderId}::UUID,
            ${String(body.expectedStatus || '')},
            ${String(body.newStatus || '')}
          ) AS updated
        `;
        return sendJson(res, 200, rows[0].updated);
      }

      const ordPayMatch = pathname.match(/^\/api\/admin\/orders\/([^/]+)\/payment$/);
      if (ordPayMatch && method === 'PATCH') {
        const orderId = ordPayMatch[1];
        if (!isValidUuid(orderId)) return sendJson(res, 400, { error: 'Invalid order ID.' });
        const body = await readJsonBody(req);
        const payStatus = String(body.paymentStatus || '').toUpperCase();
        const payMethod = body.paymentMethod ? String(body.paymentMethod).toUpperCase() : null;

        if (!['UNPAID', 'PAID'].includes(payStatus)) {
          return sendJson(res, 400, { error: 'Invalid payment status.' });
        }
        if (payStatus === 'PAID' && !['CASH', 'UPI', 'OTHER'].includes(payMethod)) {
          return sendJson(res, 400, { error: 'Select a payment method before marking paid.' });
        }

        const existing = await sql`
          SELECT order_status, payment_status FROM public.orders
          WHERE shop_id = ${shopId}::UUID AND id = ${orderId}::UUID AND archived_at IS NULL
          LIMIT 1
        `;
        if (!existing[0]) return sendJson(res, 404, { error: 'Order not found.' });
        if (existing[0].order_status === 'CANCELLED' && payStatus === 'PAID') {
          return sendJson(res, 400, { error: 'Cancelled orders cannot be marked as paid.' });
        }
        if (existing[0].payment_status === 'PAID' && payStatus === 'UNPAID' && !auth.isAdmin) {
          return sendJson(res, 403, { error: 'Only admin accounts can revert a paid order.' });
        }

        const rows = await sql`
          UPDATE public.orders
          SET payment_status = ${payStatus},
              payment_method = ${payStatus === 'PAID' ? payMethod : null},
              order_status = CASE
                WHEN order_status = 'CANCELLED' THEN 'CANCELLED'
                WHEN ${payStatus} = 'PAID' THEN 'COMPLETED'
                ELSE 'PENDING'
              END,
              completed_at = CASE
                WHEN ${payStatus} = 'PAID' THEN COALESCE(completed_at, now())
                ELSE NULL
              END
          WHERE shop_id = ${shopId}::UUID AND id = ${orderId}::UUID
          RETURNING id, order_status, payment_status, payment_method, completed_at, updated_at
        `;
        return sendJson(res, 200, rows[0]);
      }

      // Analytics
      if (pathname === '/api/admin/analytics' && method === 'GET') {
        requireLicenseAndFeature(auth, 'analytics');
        const startDate = url.searchParams.get('startDate') || null;
        const endDate = url.searchParams.get('endDate') || null;
        const rows = await sql`
          SELECT public.get_shop_analytics_data(
            ${shopId}::UUID,
            ${auth.isAdmin},
            ${startDate}::DATE,
            ${endDate}::DATE
          ) AS data
        `;
        return sendJson(res, 200, rows[0].data);
      }

      // CSV export orders
      if (pathname === '/api/admin/exports/orders' && method === 'GET') {
        requireAdmin(auth);
        requireLicenseAndFeature(auth, 'csv_export');
        const startDate = url.searchParams.get('startDate') || null;
        const endDate = url.searchParams.get('endDate') || null;
        const onlyArchived = url.searchParams.get('onlyArchived') === '1';

        const rows = onlyArchived
          ? await sql`
              SELECT o.id, o.token_number, o.token_date, o.customer_name, o.source,
                     o.subtotal, o.discount, o.total_amount, o.total_cost, o.total_profit,
                     o.payment_method, o.payment_status, o.order_status, o.created_at, o.completed_at, o.archived_at,
                     COALESCE((
                       SELECT json_agg(json_build_object(
                         'item_name', oi.item_name, 'quantity', oi.quantity, 'unit_price', oi.unit_price,
                         'unit_cost', oi.unit_cost, 'line_total', oi.line_total, 'line_profit', oi.line_profit
                       ) ORDER BY oi.id ASC)
                       FROM public.order_items oi WHERE oi.order_id = o.id
                     ), '[]'::json) AS order_items
              FROM public.orders o
              WHERE o.shop_id = ${shopId}::UUID AND o.archived_at IS NOT NULL
              ORDER BY o.created_at DESC
              LIMIT 20000
            `
          : await sql`
              SELECT o.id, o.token_number, o.token_date, o.customer_name, o.source,
                     o.subtotal, o.discount, o.total_amount, o.total_cost, o.total_profit,
                     o.payment_method, o.payment_status, o.order_status, o.created_at, o.completed_at, o.archived_at,
                     COALESCE((
                       SELECT json_agg(json_build_object(
                         'item_name', oi.item_name, 'quantity', oi.quantity, 'unit_price', oi.unit_price,
                         'unit_cost', oi.unit_cost, 'line_total', oi.line_total, 'line_profit', oi.line_profit
                       ) ORDER BY oi.id ASC)
                       FROM public.order_items oi WHERE oi.order_id = o.id
                     ), '[]'::json) AS order_items
              FROM public.orders o
              WHERE o.shop_id = ${shopId}::UUID AND o.archived_at IS NULL
                AND (${startDate}::DATE IS NULL OR o.token_date >= ${startDate}::DATE)
                AND (${endDate}::DATE IS NULL OR o.token_date <= ${endDate}::DATE)
              ORDER BY o.created_at DESC
              LIMIT 20000
            `;
        return sendJson(res, 200, rows);
      }

      // Archive / Purge
      if (pathname === '/api/admin/archive' && method === 'GET') {
        requireAdmin(auth);
        const days = Math.max(30, Number.parseInt(url.searchParams.get('days') || '30', 10) || 30);
        const cutoff = new Date(Date.now() - days * 86400 * 1000).toISOString();
        const [elig, arch] = await Promise.all([
          sql`
            SELECT count(*)::INTEGER AS count, min(token_date) AS oldest
            FROM public.orders
            WHERE shop_id = ${shopId}::UUID AND archived_at IS NULL
              AND order_status IN ('COMPLETED', 'CANCELLED')
              AND created_at < ${cutoff}::TIMESTAMPTZ
          `,
          sql`
            SELECT count(*)::INTEGER AS count, min(token_date) AS oldest
            FROM public.orders
            WHERE shop_id = ${shopId}::UUID AND archived_at IS NOT NULL
          `,
        ]);
        return sendJson(res, 200, {
          retention_days: days,
          cutoff_at: cutoff,
          eligible_count: elig[0]?.count || 0,
          eligible_oldest_date: elig[0]?.oldest || null,
          archived_count: arch[0]?.count || 0,
          archived_oldest_date: arch[0]?.oldest || null,
        });
      }

      if (pathname === '/api/admin/archive' && method === 'POST') {
        requireAdmin(auth);
        const body = await readJsonBody(req);
        const days = Math.max(30, Number.parseInt(body.days || '30', 10) || 30);
        const cutoff = new Date(Date.now() - days * 86400 * 1000).toISOString();
        const rows = await sql`
          UPDATE public.orders
          SET archived_at = now()
          WHERE shop_id = ${shopId}::UUID AND archived_at IS NULL
            AND order_status IN ('COMPLETED', 'CANCELLED')
            AND created_at < ${cutoff}::TIMESTAMPTZ
          RETURNING id
        `;
        return sendJson(res, 200, { archived_count: rows.length, retention_days: days });
      }

      if (pathname === '/api/admin/archive/purge' && method === 'POST') {
        requireAdmin(auth);
        const body = await readJsonBody(req);
        if (String(body.confirmation || '').trim() !== 'DELETE ARCHIVED') {
          return sendJson(res, 400, { error: 'Type DELETE ARCHIVED to confirm.' });
        }
        const rows = await sql`
          DELETE FROM public.orders
          WHERE shop_id = ${shopId}::UUID AND archived_at IS NOT NULL
          RETURNING id
        `;
        return sendJson(res, 200, { purged_count: rows.length });
      }

      // ----------------------------------------------------------------
      // SUPER ADMIN ROUTES (developer only: shops/licenses, users, monitor)
      // ----------------------------------------------------------------
      if (pathname === '/api/admin/super/overview' && method === 'GET') {
        requireSuperAdmin(auth);
        const [statsRows, shopsRows, topItemsRows, recentOrders] = await Promise.all([
          sql`
            SELECT
              (SELECT count(*)::INTEGER FROM public.shops) AS total_shops,
              (SELECT count(*)::INTEGER FROM public.shops WHERE is_active = true AND license_status IN ('ACTIVE', 'TRIAL') AND (license_expires_at IS NULL OR license_expires_at >= now())) AS active_shops,
              (SELECT count(*)::INTEGER FROM public.users) AS total_users,
              (SELECT count(*)::INTEGER FROM public.sessions WHERE expires_at > now()) AS active_sessions,
              (SELECT count(*)::INTEGER FROM public.categories) AS total_categories,
              (SELECT count(*)::INTEGER FROM public.items) AS total_items,
              (SELECT COALESCE(sum(oi.quantity), 0)::INTEGER FROM public.order_items oi INNER JOIN public.orders o ON o.id = oi.order_id WHERE o.order_status <> 'CANCELLED') AS total_units_sold,
              (SELECT count(*)::INTEGER FROM public.orders) AS total_orders,
              (SELECT count(*)::INTEGER FROM public.orders WHERE archived_at IS NOT NULL) AS archived_orders,
              (SELECT COALESCE(round(sum(total_amount), 2), 0) FROM public.orders WHERE order_status <> 'CANCELLED') AS gross_revenue,
              (SELECT COALESCE(round(sum(total_cost), 2), 0) FROM public.orders WHERE order_status <> 'CANCELLED') AS total_cost,
              (SELECT COALESCE(round(sum(total_profit), 2), 0) FROM public.orders WHERE order_status <> 'CANCELLED') AS net_profit
          `,
          sql`
            SELECT
              s.id,
              s.slug,
              COALESCE(st.shop_name, s.name) AS shop_name,
              s.is_active,
              s.license_key,
              s.license_plan,
              s.license_status,
              s.license_expires_at,
              s.max_products,
              s.theme_preset,
              s.feature_flags,
              s.created_at,
              COALESCE(st.currency, 'INR') AS currency,
              COALESCE(st.opening_status, true) AS opening_status,
              (SELECT count(*)::INTEGER FROM public.items i WHERE i.shop_id = s.id) AS item_count,
              (SELECT count(*)::INTEGER FROM public.orders o WHERE o.shop_id = s.id AND o.order_status <> 'CANCELLED') AS order_count,
              (SELECT COALESCE(sum(oi.quantity), 0)::INTEGER FROM public.order_items oi INNER JOIN public.orders o ON o.id = oi.order_id WHERE o.shop_id = s.id AND o.order_status <> 'CANCELLED') AS units_sold,
              (SELECT COALESCE(round(sum(o.total_amount), 2), 0) FROM public.orders o WHERE o.shop_id = s.id AND o.order_status <> 'CANCELLED') AS gross_revenue,
              (SELECT COALESCE(round(sum(o.total_cost), 2), 0) FROM public.orders o WHERE o.shop_id = s.id AND o.order_status <> 'CANCELLED') AS total_cost,
              (SELECT COALESCE(round(sum(o.total_profit), 2), 0) FROM public.orders o WHERE o.shop_id = s.id AND o.order_status <> 'CANCELLED') AS net_profit,
              (SELECT count(*)::INTEGER FROM public.shop_members sm WHERE sm.shop_id = s.id) AS member_count
            FROM public.shops s
            LEFT JOIN public.settings st ON st.shop_id = s.id
            ORDER BY s.created_at ASC
          `,
          sql`
            SELECT
              o.shop_id,
              COALESCE(st.shop_name, s.name) AS shop_name,
              COALESCE(st.currency, 'INR') AS currency,
              oi.item_name,
              sum(oi.quantity)::INTEGER AS quantity_sold,
              round(sum(oi.line_total), 2) AS revenue,
              round(sum(oi.line_profit), 2) AS profit
            FROM public.order_items oi
            INNER JOIN public.orders o ON o.id = oi.order_id
            INNER JOIN public.shops s ON s.id = o.shop_id
            LEFT JOIN public.settings st ON st.shop_id = o.shop_id
            WHERE o.order_status <> 'CANCELLED'
            GROUP BY o.shop_id, COALESCE(st.shop_name, s.name), COALESCE(st.currency, 'INR'), oi.item_name
            ORDER BY sum(oi.quantity) DESC, sum(oi.line_total) DESC
            LIMIT 30
          `,
          sql`
            SELECT
              o.id,
              o.shop_id,
              COALESCE(st.shop_name, s.name) AS shop_name,
              o.token_number,
              o.token_date,
              o.source,
              o.customer_name,
              o.customer_phone,
              o.subtotal,
              o.discount,
              o.total_amount,
              o.total_cost,
              o.total_profit,
              o.payment_method,
              o.payment_status,
              o.order_status,
              o.archived_at,
              o.created_at,
              COALESCE(st.currency, 'INR') AS currency
            FROM public.orders o
            INNER JOIN public.shops s ON s.id = o.shop_id
            LEFT JOIN public.settings st ON st.shop_id = o.shop_id
            ORDER BY o.created_at DESC
            LIMIT 50
          `,
        ]);

        return sendJson(res, 200, {
          stats: statsRows[0],
          shops: shopsRows.map((s) => ({
            ...s,
            feature_flags: normalizeFeatureFlags(s.feature_flags),
            license_active: isLicenseActive(s),
          })),
          topItemsSold: topItemsRows,
          recentOrders,
        });
      }

      // Super Admin: Create new shop + license + theme + feature access
      if (pathname === '/api/admin/super/shops' && method === 'POST') {
        requireSuperAdmin(auth);
        const body = await readJsonBody(req);
        const name = String(body.shop_name || '').trim();
        const slugVal = String(body.slug || '')
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9-]+/g, '-')
          .replace(/^-+|-+$/g, '');
        const plan = String(body.license_plan || 'PRO').toUpperCase();
        const status = String(body.license_status || 'ACTIVE').toUpperCase();
        const theme = String(body.theme_preset || 'teal').toLowerCase();
        const maxProducts = Math.min(10000, Math.max(1, Math.trunc(Number(body.max_products) || 100)));
        const expiresAt = body.license_expires_at ? new Date(body.license_expires_at).toISOString() : null;
        const currency = String(body.currency || 'INR').trim().toUpperCase();
        const timezone = String(body.timezone || 'Asia/Kolkata').trim();
        const flags = normalizeFeatureFlags(body.feature_flags);

        if (!name || name.length > 100) {
          return sendJson(res, 400, { error: 'Shop name is required (max 100 chars).' });
        }
        if (!slugVal || slugVal.length < 2 || slugVal.length > 64) {
          return sendJson(res, 400, { error: 'Slug must be 2–64 lowercase letters, numbers, or hyphens.' });
        }
        if (!['FREE', 'PRO', 'ENTERPRISE'].includes(plan)) {
          return sendJson(res, 400, { error: 'Invalid license plan.' });
        }
        if (!['ACTIVE', 'TRIAL', 'SUSPENDED', 'EXPIRED'].includes(status)) {
          return sendJson(res, 400, { error: 'Invalid license status.' });
        }
        if (!['teal', 'indigo', 'slate', 'amber', 'emerald'].includes(theme)) {
          return sendJson(res, 400, { error: 'Invalid theme preset.' });
        }

        const licenseKey = generateLicenseKey();
        const [created] = await sql`
          INSERT INTO public.shops (
            slug, name, is_active, license_key, license_plan, license_status,
            license_expires_at, max_products, theme_preset, feature_flags
          )
          VALUES (
            ${slugVal}, ${name}, true, ${licenseKey}, ${plan}, ${status},
            ${expiresAt}::TIMESTAMPTZ, ${maxProducts}, ${theme}, ${JSON.stringify(flags)}::JSONB
          )
          RETURNING id, slug, name, is_active, license_key, license_plan, license_status,
                    license_expires_at, max_products, theme_preset, feature_flags, created_at
        `;
        await sql`
          INSERT INTO public.settings (shop_id, shop_name, currency, timezone, opening_status)
          VALUES (${created.id}::UUID, ${name}, ${currency}, ${timezone}, true)
          ON CONFLICT (shop_id) DO NOTHING
        `;

        // Optional starter pack for Kite, Kirana, Cracker, or Cafe shops (tagged is_demo = true)
        const tplKey = String(body.starter_template || 'blank').toLowerCase();
        const template = STARTER_TEMPLATES[tplKey];
        if (template) {
          const catIdMap = new Map();
          for (let i = 0; i < template.categories.length; i += 1) {
            const catName = template.categories[i];
            const [catRow] = await sql`
              INSERT INTO public.categories (shop_id, name, sort_order, is_demo)
              VALUES (${created.id}::UUID, ${catName}, ${i + 1}, true)
              RETURNING id
            `;
            catIdMap.set(catName, catRow.id);
          }
          for (const item of template.items) {
            const catId = catIdMap.get(item.cat);
            if (!catId) continue;
            await sql`
              INSERT INTO public.items (
                shop_id, category_id, name, cost_price, selling_price, in_stock, icon, is_demo
              )
              VALUES (
                ${created.id}::UUID, ${catId}::UUID, ${item.name},
                ${item.cost}, ${item.sell}, true, ${item.icon}, true
              )
            `;
          }
        }

        return sendJson(res, 201, created);
      }

      const superShopMatch = pathname.match(/^\/api\/admin\/super\/shops\/([^/]+)$/);
      if (superShopMatch) {
        requireSuperAdmin(auth);
        const targetShopId = superShopMatch[1];
        if (!isValidUuid(targetShopId)) {
          return sendJson(res, 400, { error: 'Invalid shop ID.' });
        }

        if (method === 'PATCH') {
          const body = await readJsonBody(req);
          const existingRows = await sql`
            SELECT id, name, slug, is_active, license_key, license_plan, license_status,
                   license_expires_at, max_products, theme_preset, feature_flags
            FROM public.shops
            WHERE id = ${targetShopId}::UUID
            LIMIT 1
          `;
          const cur = existingRows[0];
          if (!cur) return sendJson(res, 404, { error: 'Shop not found.' });

          const nextName = body.shop_name !== undefined ? String(body.shop_name || '').trim() : cur.name;
          const nextActive = body.is_active !== undefined ? Boolean(body.is_active) : cur.is_active;
          const nextPlan = body.license_plan ? String(body.license_plan).toUpperCase() : cur.license_plan;
          const nextStatus = body.license_status ? String(body.license_status).toUpperCase() : cur.license_status;
          const nextTheme = body.theme_preset ? String(body.theme_preset).toLowerCase() : cur.theme_preset;
          const nextMax =
            body.max_products !== undefined
              ? Math.min(10000, Math.max(1, Math.trunc(Number(body.max_products) || 100)))
              : cur.max_products;
          const nextExpires =
            body.license_expires_at === undefined
              ? cur.license_expires_at
              : body.license_expires_at
                ? new Date(body.license_expires_at).toISOString()
                : null;
          const nextFlags =
            body.feature_flags !== undefined
              ? normalizeFeatureFlags(body.feature_flags)
              : normalizeFeatureFlags(cur.feature_flags);
          const nextKey = body.regenerate_license_key ? generateLicenseKey() : cur.license_key;

          if (!nextName || nextName.length > 100) {
            return sendJson(res, 400, { error: 'Invalid shop name.' });
          }
          if (!['FREE', 'PRO', 'ENTERPRISE'].includes(nextPlan)) {
            return sendJson(res, 400, { error: 'Invalid license plan.' });
          }
          if (!['ACTIVE', 'TRIAL', 'SUSPENDED', 'EXPIRED'].includes(nextStatus)) {
            return sendJson(res, 400, { error: 'Invalid license status.' });
          }
          if (!['teal', 'indigo', 'slate', 'amber', 'emerald'].includes(nextTheme)) {
            return sendJson(res, 400, { error: 'Invalid theme preset.' });
          }

          await sql`
            UPDATE public.shops
            SET
              name = ${nextName},
              is_active = ${nextActive},
              license_key = ${nextKey},
              license_plan = ${nextPlan},
              license_status = ${nextStatus},
              license_expires_at = ${nextExpires}::TIMESTAMPTZ,
              max_products = ${nextMax},
              theme_preset = ${nextTheme},
              feature_flags = ${JSON.stringify(nextFlags)}::JSONB
            WHERE id = ${targetShopId}::UUID
          `;
          await sql`
            UPDATE public.settings SET shop_name = ${nextName} WHERE shop_id = ${targetShopId}::UUID
          `;

          return sendJson(res, 200, { ok: true, license_key: nextKey });
        }

        if (method === 'DELETE') {
          const curRows = await sql`SELECT slug FROM public.shops WHERE id = ${targetShopId}::UUID LIMIT 1`;
          if (!curRows[0]) return sendJson(res, 404, { error: 'Shop not found.' });
          if (curRows[0].slug === 'default') {
            return sendJson(res, 400, { error: 'The default shop cannot be deleted.' });
          }
          await sql`DELETE FROM public.shops WHERE id = ${targetShopId}::UUID`;
          return sendJson(res, 200, { ok: true });
        }
      }

      const revokeMatch = pathname.match(/^\/api\/admin\/super\/users\/([^/]+)\/revoke-sessions$/);
      if (revokeMatch && method === 'POST') {
        requireSuperAdmin(auth);
        const targetUserId = revokeMatch[1];
        if (!isValidUuid(targetUserId)) {
          return sendJson(res, 400, { error: 'Invalid user ID.' });
        }
        const rows = await sql`
          DELETE FROM public.sessions WHERE user_id = ${targetUserId}::UUID RETURNING id
        `;
        return sendJson(res, 200, { revoked: rows.length });
      }

      if (pathname === '/api/admin/super/users' && method === 'GET') {
        requireSuperAdmin(auth);
        const rows = await sql`
          SELECT
            u.id,
            u.email,
            u.created_at,
            sm.shop_id,
            sm.role,
            COALESCE(st.shop_name, s.name) AS shop_name,
            (
              SELECT count(*)::INTEGER
              FROM public.sessions se
              WHERE se.user_id = u.id AND se.expires_at > now()
            ) AS active_sessions
          FROM public.users u
          LEFT JOIN public.shop_members sm ON sm.user_id = u.id
          LEFT JOIN public.shops s ON s.id = sm.shop_id
          LEFT JOIN public.settings st ON st.shop_id = sm.shop_id
          ORDER BY u.created_at ASC
        `;
        return sendJson(res, 200, rows);
      }

      if (pathname === '/api/admin/super/users' && method === 'POST') {
        requireSuperAdmin(auth);
        const body = await readJsonBody(req);
        const email = String(body.email || '').trim().toLowerCase();
        const password = String(body.password || '');
        const role = String(body.role || 'admin').trim().toLowerCase();
        const targetShopId = isValidUuid(body.shop_id) ? body.shop_id : shopId;

        if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          return sendJson(res, 400, { error: 'Enter a valid email address.' });
        }
        if (password.length < 8) {
          return sendJson(res, 400, { error: 'Password must be at least 8 characters.' });
        }
        if (!['super_admin', 'owner', 'admin', 'staff'].includes(role)) {
          return sendJson(res, 400, { error: 'Invalid role selected.' });
        }

        const existing = await sql`
          SELECT id FROM public.users WHERE lower(btrim(email)) = ${email} LIMIT 1
        `;
        if (existing[0]) {
          return sendJson(res, 409, { error: 'A user with this email already exists.' });
        }

        const passwordHash = hashSecret(password);
        const [created] = await sql`
          INSERT INTO public.users (email, password_hash)
          VALUES (${email}, ${passwordHash})
          RETURNING id, email, created_at
        `;
        await sql`
          INSERT INTO public.shop_members (shop_id, user_id, role)
          VALUES (${targetShopId}::UUID, ${created.id}::UUID, ${role})
          ON CONFLICT (shop_id, user_id) DO UPDATE SET role = ${role}
        `;

        return sendJson(res, 201, {
          ...created,
          shop_id: targetShopId,
          role,
          active_sessions: 0,
        });
      }

      const superUserMatch = pathname.match(/^\/api\/admin\/super\/users\/([^/]+)$/);
      if (superUserMatch) {
        requireSuperAdmin(auth);
        const targetUserId = superUserMatch[1];
        if (!isValidUuid(targetUserId)) {
          return sendJson(res, 400, { error: 'Invalid user ID.' });
        }

        if (method === 'PATCH') {
          const body = await readJsonBody(req);
          const email = body.email !== undefined ? String(body.email || '').trim().toLowerCase() : null;
          const password = body.password !== undefined ? String(body.password || '') : '';
          const role = body.role !== undefined ? String(body.role || '').trim().toLowerCase() : null;
          const targetShopId = isValidUuid(body.shop_id) ? body.shop_id : shopId;

          if (email !== null && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            return sendJson(res, 400, { error: 'Enter a valid email address.' });
          }
          if (password && password.length < 8) {
            return sendJson(res, 400, { error: 'Password must be at least 8 characters.' });
          }
          if (role !== null && !['super_admin', 'owner', 'admin', 'staff'].includes(role)) {
            return sendJson(res, 400, { error: 'Invalid role selected.' });
          }
          if (targetUserId === auth.user.id && role !== null && role !== 'super_admin') {
            return sendJson(res, 400, { error: 'You cannot remove your own super_admin role.' });
          }

          if (email !== null) {
            const dup = await sql`
              SELECT id FROM public.users
              WHERE lower(btrim(email)) = ${email} AND id <> ${targetUserId}::UUID
              LIMIT 1
            `;
            if (dup[0]) {
              return sendJson(res, 409, { error: 'Another user already uses this email.' });
            }
            await sql`UPDATE public.users SET email = ${email} WHERE id = ${targetUserId}::UUID`;
          }

          if (password) {
            const passwordHash = hashSecret(password);
            await sql`
              UPDATE public.users SET password_hash = ${passwordHash} WHERE id = ${targetUserId}::UUID
            `;
            // Revoke existing sessions on password reset (except current super_admin self-reset)
            if (targetUserId !== auth.user.id) {
              await sql`DELETE FROM public.sessions WHERE user_id = ${targetUserId}::UUID`;
            }
          }

          if (role !== null) {
            await sql`
              INSERT INTO public.shop_members (shop_id, user_id, role)
              VALUES (${targetShopId}::UUID, ${targetUserId}::UUID, ${role})
              ON CONFLICT (shop_id, user_id) DO UPDATE SET role = ${role}
            `;
          }

          return sendJson(res, 200, { ok: true });
        }

        if (method === 'DELETE') {
          if (targetUserId === auth.user.id) {
            return sendJson(res, 400, { error: 'You cannot delete your own account.' });
          }
          const deleted = await sql`
            DELETE FROM public.users WHERE id = ${targetUserId}::UUID RETURNING id
          `;
          if (!deleted[0]) return sendJson(res, 404, { error: 'User not found.' });
          return sendJson(res, 200, { ok: true });
        }
      }
    }

    return sendJson(res, 404, { error: 'Endpoint not found.' });
  } catch (error) {
    const mapped = mapPgError(error);
    return sendJson(res, mapped.status, { error: mapped.message });
  }
}
