-- ============================================================================
-- KitePOS First Admin Bootstrap Helper
-- ============================================================================
-- 1. In Supabase Dashboard → Authentication → Users → Add User (Email/Password).
-- 2. Replace 'owner@example.com' below with that exact email and run in SQL Editor.
-- Never grant admin privileges automatically on public signup.
-- ============================================================================

INSERT INTO public.shop_members (shop_id, user_id, role)
SELECT s.id, u.id, 'owner'
FROM public.shops s
CROSS JOIN auth.users u
WHERE s.slug = 'default'
  AND lower(u.email) = lower('owner@example.com')
ON CONFLICT (shop_id, user_id) DO UPDATE SET role = 'owner';
