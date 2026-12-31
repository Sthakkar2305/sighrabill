# Supabase Setup Order

Run these SQL scripts in your **Supabase Dashboard → SQL Editor** in this exact order:

1. [migrations/001_initial_schema.sql](./migrations/001_initial_schema.sql) — creates multi-shop-ready tables (`shops`, `shop_members`, `categories`, `items`, `orders`, `order_items`, `settings`, `daily_tokens`, `order_rate_limits`), constraints, triggers, and required indexes.
2. [migrations/002_rls_and_rpcs.sql](./migrations/002_rls_and_rpcs.sql) — enables Row Level Security on every table, restricts `cost_price` and `counter_pin_hash`, and installs public/admin RPC functions.
3. [migrations/003_order_creation_rpcs.sql](./migrations/003_order_creation_rpcs.sql) — installs atomic server-side order creation (`create_public_order`, `create_counter_order`), idempotency locking, public rate limiting, and transactional daily token numbering (`#101`+).
4. [migrations/004_realtime_and_order_admin_rpcs.sql](./migrations/004_realtime_and_order_admin_rpcs.sql) — adds order state-machine & payment RPCs (`update_order_status`, `record_order_payment`), closes direct client `UPDATE` on `orders`, and enables RLS-protected Realtime on `public.orders`.
5. [migrations/005_tracking_and_storage.sql](./migrations/005_tracking_and_storage.sql) — adds privacy-safe `get_public_order_tracking` RPC (omits phone/cost/profit), `update_payment_qr_url` RPC, and `shop-assets` Supabase Storage bucket policies (1 MB limit, admin-only writes under `<shop_id>/`).
6. [migrations/006_analytics_and_retention_rpcs.sql](./migrations/006_analytics_and_retention_rpcs.sql) — adds database-side analytics RPC (`get_shop_analytics`) and confirmed 30-day archive/purge RPCs (`get_archive_summary`, `archive_old_orders`, `purge_archived_orders`).
7. [seed.sql](./seed.sql) — idempotent seed for the `default` shop, 2 demo categories (`Beverages`, `Snacks`), and 5 demo products tagged `is_demo = true`.
8. Create your first admin user in **Authentication → Users → Add User** (Email/Password), then edit the email in [bootstrap_admin.sql](./bootstrap_admin.sql) and run it once to grant the `owner` role.

> **Security Reminder:** Never put your Supabase `service_role` key in `.env.local` or any `VITE_*` environment variable.
