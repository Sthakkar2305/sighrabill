import { Navigate, useLocation } from 'react-router-dom';
import { LoadingScreen } from '../ui';
import { ROUTES } from '../../config/constants';
import { useAuthStore } from '../../store/useAuthStore';

export function ProtectedRoute({ children, allowedRoles }) {
  const location = useLocation();
  const initialized = useAuthStore((s) => s.initialized);
  const user = useAuthStore((s) => s.user);
  const shopContext = useAuthStore((s) => s.shopContext);

  if (!initialized) {
    return <LoadingScreen message="Checking session…" />;
  }

  if (!user || !shopContext) {
    return (
      <Navigate
        to={ROUTES.ADMIN.LOGIN}
        state={{ from: location }}
        replace
      />
    );
  }

  if (
    Array.isArray(allowedRoles) &&
    allowedRoles.length > 0 &&
    !allowedRoles.includes(shopContext.role)
  ) {
    return <Navigate to={ROUTES.ADMIN.ROOT} replace />;
  }

  return children;
}
