import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AdminLayout } from '../components/layout/AdminLayout';
import { CustomerLayout } from '../components/layout/CustomerLayout';
import { TrackingLayout } from '../components/layout/TrackingLayout';
import { ProtectedRoute } from '../components/auth/ProtectedRoute';
import { LoadingScreen } from '../components/ui';
import { ROUTES } from '../config/constants';

const OfflinePage = lazy(() => import('../pages/OfflinePage'));
const NotFoundPage = lazy(() => import('../pages/NotFoundPage'));

const MenuPage = lazy(() => import('../pages/customer/MenuPage'));
const TrackOrderPage = lazy(() => import('../pages/customer/TrackOrderPage'));

const AdminLoginPage = lazy(() => import('../pages/admin/AdminLoginPage'));
const DashboardPage = lazy(() => import('../pages/admin/DashboardPage'));
const OrdersPage = lazy(() => import('../pages/admin/OrdersPage'));
const QuickBillingPage = lazy(() => import('../pages/admin/QuickBillingPage'));
const ProductsPage = lazy(() => import('../pages/admin/ProductsPage'));
const CategoriesPage = lazy(() => import('../pages/admin/CategoriesPage'));
const AnalyticsPage = lazy(() => import('../pages/admin/AnalyticsPage'));
const QrManagementPage = lazy(() => import('../pages/admin/QrManagementPage'));
const SettingsPage = lazy(() => import('../pages/admin/SettingsPage'));
const SuperAdminPage = lazy(() => import('../pages/admin/SuperAdminPage'));

export function AppRouter() {
  return (
    <BrowserRouter>
      <Suspense fallback={<LoadingScreen />}>
        <Routes>
          <Route path={ROUTES.OFFLINE} element={<OfflinePage />} />

          {/* Customer storefront: `/`, `/order`, or multi-shop `/s/:shopSlug` */}
          <Route element={<CustomerLayout />}>
            <Route path={ROUTES.HOME} element={<MenuPage />} />
            <Route path={ROUTES.ORDER} element={<MenuPage />} />
            <Route path={ROUTES.SHOP_MENU} element={<MenuPage />} />
          </Route>

          <Route element={<TrackingLayout />}>
            <Route path={ROUTES.TRACK} element={<TrackOrderPage />} />
          </Route>

          {/* Admin auth route */}
          <Route path={ROUTES.ADMIN.LOGIN} element={<AdminLoginPage />} />

          {/* Protected admin routes (HttpOnly session auth + shop_members RBAC) */}
          <Route
            path={ROUTES.ADMIN.ROOT}
            element={
              <ProtectedRoute>
                <AdminLayout />
              </ProtectedRoute>
            }
          >
            <Route index element={<DashboardPage />} />
            <Route path="orders" element={<OrdersPage />} />
            <Route path="billing" element={<QuickBillingPage />} />
            <Route path="products" element={<ProductsPage />} />
            <Route path="categories" element={<CategoriesPage />} />
            <Route path="analytics" element={<AnalyticsPage />} />
            <Route path="qr" element={<QrManagementPage />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route
              path="super"
              element={
                <ProtectedRoute allowedRoles={['super_admin']}>
                  <SuperAdminPage />
                </ProtectedRoute>
              }
            />
          </Route>

          {/* Convenience alias for developer console (still protected by super_admin guard) */}
          <Route
            path="/superadmin"
            element={<Navigate to={ROUTES.ADMIN.SUPER} replace />}
          />

          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
