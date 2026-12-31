import { useEffect } from 'react';
import { Outlet, Link, useNavigate } from 'react-router-dom';
import { ReceiptText, ExternalLink, Lock, LogOut } from 'lucide-react';
import { AdminSidebar, BrandMark } from './AdminSidebar';
import { MobileBottomNav } from './MobileBottomNav';
import { CounterLockModal } from '../auth/CounterLockModal';
import { ConnectionBanner, Badge, Button } from '../ui';
import { useUIStore } from '../../store/useUIStore';
import { useAuthStore } from '../../store/useAuthStore';
import { env } from '../../config/env';
import { ROUTES } from '../../config/constants';
import { applyThemePreset } from '../../utils/theme';

export function AdminLayout() {
  const navigate = useNavigate();
  const sidebarCollapsed = useUIStore((s) => s.sidebarCollapsed);
  const toggleSidebar = useUIStore((s) => s.toggleSidebar);
  const mobileMenuOpen = useUIStore((s) => s.mobileMenuOpen);
  const setMobileMenuOpen = useUIStore((s) => s.setMobileMenuOpen);

  const shopContext = useAuthStore((s) => s.shopContext);
  const lockCounter = useAuthStore((s) => s.lockCounter);
  const signOut = useAuthStore((s) => s.signOut);

  useEffect(() => {
    applyThemePreset(shopContext?.theme_preset || 'teal');
  }, [shopContext?.theme_preset]);

  const handleSignOut = async () => {
    await signOut();
    navigate(ROUTES.ADMIN.LOGIN, { replace: true });
  };
  const shopMenuPath = shopContext?.shop_slug
    ? ROUTES.shopMenu(shopContext.shop_slug)
    : ROUTES.HOME;

  return (
    <div className="min-h-dvh flex bg-slate-50 overflow-x-hidden">
      <AdminSidebar
        collapsed={sidebarCollapsed}
        onToggleCollapse={toggleSidebar}
        shopName={shopContext?.shop_name}
        shopSlug={shopContext?.shop_slug}
        role={shopContext?.role}
        hasPin={Boolean(shopContext?.has_counter_pin)}
        onLock={lockCounter}
        onSignOut={handleSignOut}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <ConnectionBanner context="admin" />

        <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-3 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <div className="md:hidden">
              <BrandMark collapsed={false} shopName={shopContext?.shop_name} />
            </div>
            <div className="hidden md:flex items-center gap-2.5 min-w-0">
              <span className="text-sm font-medium text-slate-700 truncate">
                {shopContext?.shop_name || env.appName}
              </span>
              <Badge
                tone={shopContext?.opening_status ? 'ready' : 'neutral'}
                dot
              >
                {shopContext?.opening_status ? 'Open' : 'Closed'}
              </Badge>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {shopContext?.has_counter_pin && (
              <Button
                variant="secondary"
                size="icon"
                onClick={lockCounter}
                aria-label="Lock counter screen"
                title="Lock counter"
                className="h-9 w-9"
              >
                <Lock className="h-4 w-4" />
              </Button>
            )}
            <Link to={shopMenuPath} target="_blank" rel="noopener noreferrer" className="hidden sm:inline-flex">
              <Button variant="secondary" size="sm">
                <ExternalLink className="h-4 w-4" />
                Menu
              </Button>
            </Link>
            <Link to={ROUTES.ADMIN.BILLING}>
              <Button variant="primary" size="sm">
                <ReceiptText className="h-4 w-4" />
                <span className="sm:hidden">Bill</span>
                <span className="hidden sm:inline">Quick Bill</span>
              </Button>
            </Link>
            <Button
              variant="ghost"
              size="icon"
              onClick={handleSignOut}
              aria-label="Sign out"
              title="Sign out"
              className="hidden md:inline-flex h-9 w-9 text-slate-500"
            >
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        </header>

        <main className="flex-1 w-full max-w-7xl mx-auto px-4 py-5 sm:px-6 sm:py-6 pb-nav md:pb-8">
          <Outlet />
        </main>
      </div>

      <MobileBottomNav
        moreOpen={mobileMenuOpen}
        setMoreOpen={setMobileMenuOpen}
        shopSlug={shopContext?.shop_slug}
        role={shopContext?.role}
        hasPin={Boolean(shopContext?.has_counter_pin)}
        onLock={lockCounter}
        onSignOut={handleSignOut}
      />

      <CounterLockModal />
    </div>
  );
}
