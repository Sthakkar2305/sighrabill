import { useEffect, useState } from 'react';
import { Outlet, Link } from 'react-router-dom';
import { Store } from 'lucide-react';
import { ConnectionBanner, Badge } from '../ui';
import { ROUTES } from '../../config/constants';
import { applyThemePreset } from '../../utils/theme';

export function CustomerLayout() {
  const [shop, setShop] = useState(null);
  const [logoFailed, setLogoFailed] = useState(false);

  useEffect(() => {
    setLogoFailed(false);
  }, [shop?.shop_logo_url]);

  useEffect(() => {
    applyThemePreset(shop?.theme_preset || 'teal');
  }, [shop?.theme_preset]);

  const showLogo = shop?.shop_logo_url && !logoFailed;
  const shopName = shop?.shop_name || 'Menu';

  return (
    <div className="min-h-dvh flex flex-col bg-slate-50 overflow-x-hidden">
      <ConnectionBanner context="customer" />

      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200 px-4 h-14 flex items-center">
        <div className="max-w-3xl w-full mx-auto flex items-center justify-between gap-3">
          <Link
            to={
              shop?.shop_slug && shop.shop_slug !== 'default'
                ? ROUTES.shopMenu(shop.shop_slug)
                : ROUTES.HOME
            }
            className="flex items-center gap-2.5 min-w-0"
          >
            {showLogo ? (
              <img
                src={shop.shop_logo_url}
                alt=""
                onError={() => setLogoFailed(true)}
                className="h-8 w-8 rounded-lg object-cover border border-slate-200 shrink-0"
              />
            ) : (
              <div className="h-8 w-8 rounded-lg bg-brand-700 text-white flex items-center justify-center shrink-0">
                <Store className="h-4 w-4" strokeWidth={2} />
              </div>
            )}
            <span className="text-base font-semibold text-slate-900 truncate">
              {shopName}
            </span>
          </Link>

          {shop && !shop.opening_status && (
            <Badge tone="cancelled" dot>
              Closed
            </Badge>
          )}
        </div>
      </header>

      <main className="flex-1 w-full max-w-3xl mx-auto px-3.5 py-3.5 sm:px-4 sm:py-4 pb-24">
        <Outlet context={{ shop, setShop }} />
      </main>
    </div>
  );
}
