import { Link, NavLink } from 'react-router-dom';
import {
  PanelLeftClose,
  PanelLeftOpen,
  ExternalLink,
  LogOut,
  Lock,
} from 'lucide-react';
import { cn } from '../../utils/cn';
import { env } from '../../config/env';
import { ROUTES } from '../../config/constants';
import { ADMIN_NAV_ITEMS } from './adminNav';

export function BrandMark({ collapsed = false, shopName, role }) {
  return (
    <Link
      to={ROUTES.ADMIN.ROOT}
      className={cn(
        'flex items-center gap-2.5 min-w-0 focus:outline-none',
        collapsed && 'justify-center'
      )}
    >
      <div className="h-9 w-9 rounded-lg bg-brand-700 text-white flex items-center justify-center shrink-0">
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <rect x="3" y="3" width="7" height="7" rx="1.5" />
          <rect x="14" y="3" width="7" height="7" rx="1.5" />
          <rect x="3" y="14" width="7" height="7" rx="1.5" />
          <path d="M14 14h3v3h-3z" />
          <path d="M17 17h4v4h-4z" />
          <path d="M14 20h1" />
          <path d="M20 14h1" />
        </svg>
      </div>
      {!collapsed && (
        <div className="min-w-0">
          <div className="text-sm font-semibold text-slate-900 leading-tight truncate">
            {shopName || env.appName}
          </div>
          <div className="text-[11px] text-slate-500 leading-tight truncate capitalize">
            {role ? `${role} console` : 'Admin Console'}
          </div>
        </div>
      )}
    </Link>
  );
}

export function AdminSidebar({
  collapsed,
  onToggleCollapse,
  shopName,
  shopSlug,
  role,
  hasPin,
  onLock,
  onSignOut,
}) {
  const menuPath = shopSlug ? ROUTES.shopMenu(shopSlug) : ROUTES.HOME;
  return (
    <aside
      className={cn(
        'hidden md:flex flex-col bg-white border-r border-slate-200 sticky top-0 h-dvh shrink-0 transition-[width] duration-200 no-print',
        collapsed ? 'w-[72px]' : 'w-60'
      )}
      aria-label="Admin navigation"
    >
      <div
        className={cn(
          'h-16 px-4 border-b border-slate-100 flex items-center',
          collapsed ? 'justify-center px-2' : 'justify-between'
        )}
      >
        <BrandMark collapsed={collapsed} shopName={shopName} role={role} />
        {!collapsed && (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label="Collapse sidebar"
            title="Collapse sidebar"
            className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <PanelLeftClose className="h-4 w-4" />
          </button>
        )}
      </div>

      <nav className="flex-1 overflow-y-auto p-2.5 space-y-1">
        {ADMIN_NAV_ITEMS.filter(
          (item) => !item.superAdminOnly || role === 'super_admin'
        ).map(({ id, label, to, end, icon: Icon }) => (
          <NavLink
            key={id}
            to={to}
            end={end}
            title={collapsed ? label : undefined}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-3 rounded-lg px-3 h-10 text-sm font-medium transition-colors',
                collapsed && 'justify-center px-0',
                isActive
                  ? 'bg-brand-50 text-brand-800'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              )
            }
          >
            <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={1.85} />
            {!collapsed && <span className="truncate">{label}</span>}
          </NavLink>
        ))}
      </nav>

      <div className="p-2.5 border-t border-slate-100 space-y-1">
        {collapsed && (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label="Expand sidebar"
            title="Expand sidebar"
            className="w-full flex items-center justify-center h-10 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <PanelLeftOpen className="h-[18px] w-[18px]" />
          </button>
        )}
        <Link
          to={menuPath}
          target="_blank"
          rel="noopener noreferrer"
          title={collapsed ? 'Open customer menu' : undefined}
          className={cn(
            'flex items-center gap-3 rounded-lg px-3 h-10 text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors',
            collapsed && 'justify-center px-0'
          )}
        >
          <ExternalLink className="h-[18px] w-[18px] shrink-0" strokeWidth={1.85} />
          {!collapsed && <span className="truncate">Customer Menu</span>}
        </Link>
        {hasPin && (
          <button
            type="button"
            onClick={onLock}
            title={collapsed ? 'Lock counter' : undefined}
            className={cn(
              'w-full flex items-center gap-3 rounded-lg px-3 h-10 text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors',
              collapsed && 'justify-center px-0'
            )}
          >
            <Lock className="h-[18px] w-[18px] shrink-0" strokeWidth={1.85} />
            {!collapsed && <span className="truncate">Lock Counter</span>}
          </button>
        )}
        <button
          type="button"
          onClick={onSignOut}
          title={collapsed ? 'Sign out' : undefined}
          className={cn(
            'w-full flex items-center gap-3 rounded-lg px-3 h-10 text-sm font-medium text-slate-600 hover:bg-rose-50 hover:text-rose-700 transition-colors',
            collapsed && 'justify-center px-0'
          )}
        >
          <LogOut className="h-[18px] w-[18px] shrink-0" strokeWidth={1.85} />
          {!collapsed && <span className="truncate">Sign Out</span>}
        </button>
      </div>
    </aside>
  );
}
