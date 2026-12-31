# KitePOS — Lightweight Cloud QR Ordering & Smart POS Billing System

A fast, mobile-first, cloud-based **QR Self-Ordering, Restaurant/Shop Billing, and Inventory Management PWA** built with React, Vite, Tailwind CSS, and Supabase.

- **Single-shop per deployment** out of the box, with a **multi-shop SaaS-ready PostgreSQL schema** (`shop_id` tenant scoping across all tables).
- **Minimal storage & low hosting cost** — emoji-first menu (optional HTTPS image URLs; Base64 images blocked in PostgreSQL), compressed Payment QR upload to Supabase Storage, database-side analytics, and explicit 30-day archive/purge workflow.

---

## Application Routes

| Interface | Route | Auth Required |
|---|---|---|
| Launcher | `/` | No |
| Customer Menu & Checkout | `/order` | No |
| Customer Token Tracking | `/track/:orderId` | No (unguessable UUID, no phone/cost/profit exposed) |
| Offline Fallback | `/offline` · `/offline.html` | No |
| Admin Login | `/admin/login` | — |
| Dashboard Overview | `/admin` | Yes (Supabase Auth + `shop_members`) |
| Live Order Queue | `/admin/orders` | Yes |
| Quick Counter Billing | `/admin/billing` | Yes |
| Products & Inventory | `/admin/products` | Yes (Admin/Owner edit, Staff read-only) |
| Categories | `/admin/categories` | Yes (Admin/Owner edit, Staff read-only) |
| Sales & Profit Analytics | `/admin/analytics` | Yes (Cost/Profit/CSV/Archive admin-only) |
| QR Management (Menu + Payment) | `/admin/qr` | Yes (Payment QR admin-only) |
| Shop Settings | `/admin/settings` | Yes (Edit admin-only) |

> **Important:** Placing orders requires an active internet connection. The PWA caches app shell assets and shows a clear offline banner/fallback — it never pretends an order succeeded offline.

---

## Tech Stack

- **Frontend:** React 18, Vite 6, JavaScript, Tailwind CSS 3, React Router 7, Zustand, Lucide React, `react-hot-toast`, `vite-plugin-pwa`
- **Charts & QR (lazy-isolated):** `recharts` (loaded only on `/admin/analytics`), `qrcode` (loaded only on `/admin/qr`)
- **Backend:** Supabase Cloud (PostgreSQL, Auth, Realtime, Storage)
- **Exports & Receipts:** Native Blob CSV (UTF-8 BOM + formula-injection neutralization), zero-dependency PDF 1.4 Menu QR poster, `@media print` thermal/A4 receipt portal

---

## Local Setup

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment variables:**
   Copy `.env.example` to `.env.local` and fill in your Supabase credentials:
   ```env
   VITE_SUPABASE_URL=https://<your-project>.supabase.co
   VITE_SUPABASE_ANON_KEY=<your-anon-key>
   VITE_SHOP_SLUG=default
   VITE_APP_NAME=KitePOS
   VITE_DEFAULT_CURRENCY=INR
   VITE_DEFAULT_TIMEZONE=Asia/Kolkata
   ```
   > **Never put `service_role` keys in `.env.local` or any `VITE_*` variable.**

3. **Run database migrations in Supabase Dashboard → SQL Editor (exact order):**
   1. `supabase/migrations/001_initial_schema.sql`
   2. `supabase/migrations/002_rls_and_rpcs.sql`
   3. `supabase/migrations/003_order_creation_rpcs.sql`
   4. `supabase/migrations/004_realtime_and_order_admin_rpcs.sql`
   5. `supabase/migrations/005_tracking_and_storage.sql`
   6. `supabase/migrations/006_analytics_and_retention_rpcs.sql`
   7. `supabase/seed.sql` *(optional sample categories `Beverages`/`Snacks` and 5 demo products tagged `is_demo = true`)*

4. **Create your first Admin user:**
   - Go to **Supabase Dashboard → Authentication → Users → Add User** (Email/Password).
   - Replace `owner@example.com` in `supabase/bootstrap_admin.sql` with that exact email and run it in SQL Editor.

5. **Run the post-migration security verifier:**
   - Execute `supabase/tests/security_checklist.sql` in SQL Editor. Confirm it raises notice: `ALL KITEPOS SECURITY INVARIANTS PASSED`.

6. **Start development server:**
   ```bash
   npm run dev
   ```

---

## Deploying to Vercel

1. Push this repository to GitHub/GitLab (verify `.env.local` is ignored by `.gitignore`).
2. Import the project in **Vercel** (`Framework: Vite`, `Build command: npm run build`, `Output directory: dist`).
3. Add the environment variables from `.env.example` in **Vercel Project Settings → Environment Variables**.
4. Deploy. `vercel.json` is preconfigured with SPA rewrites, `/sw.js` `no-cache`, and HTTP security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`).
5. **Custom Domain:** Add your domain in Vercel; **Customer Menu QR** (`/admin/qr`) automatically encodes `https://<your-domain>/order`.

---

## Security & Architecture Highlights

- **Atomic Daily Token Generation:** `daily_tokens` row-locked `ON CONFLICT ... DO UPDATE` per `(shop_id, token_date)` in the shop's timezone (`Asia/Kolkata`), starting at `#101` every business day.
- **Immutable Profit Snapshots:** `order_items` captures `item_name`, `unit_price`, `unit_cost`, `line_total`, and `line_profit` at order time. Editing or deleting a product never alters historical sales reports.
- **Server-Side Pricing & Idempotency:** Public orders call `create_public_order`, which locks `items` (`FOR SHARE`), ignores client prices/discounts, deduplicates retries via `pg_advisory_xact_lock`, and rate-limits submissions (`10` / 5 min per hashed client IP, `60` / min shop-wide).
- **Privacy by Design:** `get_public_menu` omits `cost_price`. `get_public_order_tracking` omits `customer_phone`, `total_cost`, `total_profit`, `unit_cost`, and `line_profit`. `orders` Realtime Postgres Changes are strictly restricted to authenticated shop members; customers receive lightweight Broadcast wake-ups per unguessable `orderId` channel.
- **Payment Honesty:** Showing a UPI Payment QR never auto-confirms payment. Only authenticated shop members can mark an order `PAID` via `record_order_payment`.
- **No Unattended Deletion:** Orders older than 30 days require explicit export-first confirmation to archive, and typing `DELETE ARCHIVED` to purge.

---

## Pre-Production Checklist

- [ ] Run all 6 migrations + `bootstrap_admin.sql` + `security_checklist.sql`.
- [ ] Sign in to `/admin/login` and verify `/admin/settings` shop name, currency, timezone, and opening status.
- [ ] Remove seeded sample items via **Settings → Remove Demo Records** once real items are added.
- [ ] Upload your real UPI Payment QR in **QR Management → Shop Payment QR**.
- [ ] Download & print your **Customer Menu QR PDF** from **QR Management → Customer Menu QR**.
- [ ] Place a test QR order from a phone, confirm it appears live in `/admin/orders`, update status, verify `/track/:orderId` updates live, record payment, and print a test receipt.
- [ ] Run a test CSV export in `/admin/analytics` and confirm Excel opens it cleanly.
