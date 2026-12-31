import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Lock, ArrowLeft, Eye, EyeOff, AlertCircle, Database } from 'lucide-react';
import toast from 'react-hot-toast';
import {
  Card,
  CardContent,
  Input,
  Label,
  Button,
  Badge,
} from '../../components/ui';
import { ROUTES } from '../../config/constants';
import { useAuthStore } from '../../store/useAuthStore';

export default function AdminLoginPage() {
  const navigate = useNavigate();
  const location = useLocation();

  const user = useAuthStore((s) => s.user);
  const shopContext = useAuthStore((s) => s.shopContext);
  const loading = useAuthStore((s) => s.loading);
  const initialized = useAuthStore((s) => s.initialized);
  const dbConfigured = useAuthStore((s) => s.dbConfigured);
  const authError = useAuthStore((s) => s.authError);
  const signIn = useAuthStore((s) => s.signIn);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [localError, setLocalError] = useState('');

  if (initialized && user && shopContext) {
    const destination = location.state?.from?.pathname || ROUTES.ADMIN.ROOT;
    return <Navigate to={destination} replace />;
  }

  const handleSubmit = async (event) => {
    event.preventDefault();
    setLocalError('');

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setLocalError('Please enter both your email address and password.');
      return;
    }

    try {
      await signIn(trimmedEmail, password);
      toast.success('Signed in');
      const destination = location.state?.from?.pathname || ROUTES.ADMIN.ROOT;
      navigate(destination, { replace: true });
    } catch (err) {
      setLocalError(err.message || 'Sign in failed.');
    }
  };

  const displayError = localError || authError;

  return (
    <div className="min-h-dvh bg-slate-50 flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <div className="text-center mb-6">
          <div className="h-12 w-12 rounded-xl bg-brand-700 text-white flex items-center justify-center mx-auto mb-3">
            <Lock className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-semibold text-slate-900">Admin Sign In</h1>
          <p className="text-sm text-slate-500 mt-1">Owner &amp; staff console</p>
        </div>

        <Card>
          <CardContent className="p-5 sm:p-6">
            {!dbConfigured && (
              <div className="mb-4 rounded-lg bg-amber-50 border border-amber-200 p-3.5 text-xs text-amber-900 space-y-1.5">
                <div className="flex items-center gap-2 font-semibold">
                  <Database className="h-4 w-4 text-amber-700 shrink-0" />
                  Neon database not connected
                </div>
                <p className="text-amber-800 leading-relaxed">
                  Add <code className="bg-amber-100/80 px-1 rounded">DATABASE_URL</code>{' '}
                  in <code className="bg-amber-100/80 px-1 rounded">.env.local</code>{' '}
                  and run <code className="bg-amber-100/80 px-1 rounded">node neon/setup.mjs</code>.
                </p>
              </div>
            )}

            {displayError && (
              <div
                role="alert"
                className="mb-4 rounded-lg bg-rose-50 border border-rose-200 p-3 flex items-start gap-2 text-xs text-rose-800"
              >
                <AlertCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{displayError}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              <div>
                <Label htmlFor="admin-email" required>
                  Email address
                </Label>
                <Input
                  id="admin-email"
                  type="email"
                  autoComplete="email"
                  placeholder="owner@shop.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={loading}
                />
              </div>

              <div>
                <Label htmlFor="admin-password" required>
                  Password
                </Label>
                <div className="relative">
                  <Input
                    id="admin-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    disabled={loading}
                    className="pr-11"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-0 top-0 h-11 w-11 inline-flex items-center justify-center text-slate-400 hover:text-slate-700"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              <Button type="submit" fullWidth loading={loading}>
                Sign In
              </Button>
            </form>

            <div className="mt-4 pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
              <span>Neon PostgreSQL</span>
              <Badge tone={dbConfigured ? 'ready' : 'neutral'} dot>
                {dbConfigured ? 'Connected' : 'Setup Needed'}
              </Badge>
            </div>
          </CardContent>
        </Card>

        <div className="mt-4 text-center">
          <Link
            to={ROUTES.HOME}
            className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-slate-900 min-h-[44px]"
          >
            <ArrowLeft className="h-4 w-4" />
            View Menu
          </Link>
        </div>
      </div>
    </div>
  );
}
