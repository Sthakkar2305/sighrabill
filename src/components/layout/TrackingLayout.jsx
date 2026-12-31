import { useState } from 'react';
import { Outlet, Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { ConnectionBanner } from '../ui';
import { ROUTES } from '../../config/constants';

export function TrackingLayout() {
  const [shopSlug, setShopSlug] = useState('');
  const backPath = shopSlug ? ROUTES.shopMenu(shopSlug) : ROUTES.HOME;

  return (
    <div className="min-h-dvh flex flex-col bg-slate-50 overflow-x-hidden">
      <ConnectionBanner context="customer" />

      <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-4 h-14 flex items-center">
        <div className="max-w-lg w-full mx-auto flex items-center justify-between gap-3">
          <Link
            to={backPath}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 min-h-[44px]"
          >
            <ArrowLeft className="h-4 w-4" />
            {shopSlug ? 'Menu' : 'Home'}
          </Link>
          <span className="text-sm font-semibold text-slate-900 truncate">
            Order Status
          </span>
          <span className="w-12" aria-hidden="true" />
        </div>
      </header>

      <main className="flex-1 w-full max-w-lg mx-auto px-4 py-6">
        <Outlet context={{ shopSlug, setShopSlug }} />
      </main>
    </div>
  );
}
