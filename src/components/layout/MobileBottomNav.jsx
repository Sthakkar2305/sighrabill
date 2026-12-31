import { Link, NavLink, useLocation } from 'react-router-dom';
import { MoreHorizontal, ExternalLink, Lock, LogOut } from 'lucide-react';
import { cn } from '../../utils/cn';
import { ROUTES } from '../../config/constants';
import { ADMIN_NAV_ITEMS } from './adminNav';
import { Modal } from '../ui';

const PRIMARY_ITEMS = ADMIN_NAV_ITEMS.filter((item) => item.mobilePrimary);
const SECONDARY_ITEMS = ADMIN_NAV_ITEMS.filter((item) => !item.mobilePrimary);

export function MobileBottomNav({
  moreOpen,
  setMoreOpen,
  shopSlug,
  role,
  hasPin,
  onLock,
  onSignOut,
}) {
  const menuPath = shopSlug ? ROUTES.shopMenu(shopSlug) : ROUTES.HOME;
  const location = useLocation();
  const visibleSecondary = SECONDARY_ITEMS.filter(
    (item) => !item.superAdminOnly || role === 'super_admin'
  );
  const isSecondaryActive = visibleSecondary.some((item) =>
    location.pathname.startsWith(item.to)
  );

  return (
    <>
      <nav
        aria-label="Primary admin navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white border-t border-slate-200 shadow-bar safe-bottom no-print"
      >
        <div className="grid grid-cols-5 h-16">
          {PRIMARY_ITEMS.map(({ id, shortLabel, to, end, icon: Icon }) => (
            <NavLink
              key={id}
              to={to}
              end={end}
              className={({ isActive }) =>
                cn(
                  'flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors',
                  isActive ? 'text-brand-700' : 'text-slate-500 hover:text-slate-900'
                )
              }
            >
              <Icon className="h-5 w-5" strokeWidth={1.9} />
              <span className="truncate max-w-full px-1">{shortLabel}</span>
            </NavLink>
          ))}

          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            aria-expanded={moreOpen}
            className={cn(
              'flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors',
              isSecondaryActive || moreOpen
                ? 'text-brand-700'
                : 'text-slate-500 hover:text-slate-900'
            )}
          >
            <MoreHorizontal className="h-5 w-5" strokeWidth={1.9} />
            <span>More</span>
          </button>
        </div>
      </nav>

      <Modal
        open={moreOpen}
        onClose={() => setMoreOpen(false)}
        title="More Admin Tools"
        description="Categories, analytics, QR codes, and shop settings"
      >
        <div className="grid grid-cols-2 gap-2.5">
          {visibleSecondary.map(({ id, label, to, icon: Icon }) => (
            <NavLink
              key={id}
              to={to}
              onClick={() => setMoreOpen(false)}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-3 p-3.5 rounded-xl border text-sm font-medium transition-colors min-h-[52px]',
                  isActive
                    ? 'bg-brand-50 border-brand-200 text-brand-800'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                )
              }
            >
              <Icon className="h-5 w-5 shrink-0" strokeWidth={1.85} />
              <span className="truncate">{label}</span>
            </NavLink>
          ))}
        </div>

        <div className="mt-4 pt-4 border-t border-slate-100 flex flex-col gap-2">
          <Link
            to={menuPath}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setMoreOpen(false)}
            className="flex items-center gap-3 px-3.5 h-11 rounded-lg border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <ExternalLink className="h-4 w-4 text-slate-500" />
            Open Customer Menu
          </Link>
          {hasPin && (
            <button
              type="button"
              onClick={() => {
                setMoreOpen(false);
                onLock?.();
              }}
              className="flex items-center gap-3 px-3.5 h-11 rounded-lg border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <Lock className="h-4 w-4 text-slate-500" />
              Lock Counter
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setMoreOpen(false);
              onSignOut?.();
            }}
            className="flex items-center gap-3 px-3.5 h-11 rounded-lg border border-rose-200 text-sm font-medium text-rose-700 hover:bg-rose-50"
          >
            <LogOut className="h-4 w-4" />
            Sign Out
          </button>
        </div>
      </Modal>
    </>
  );
}
