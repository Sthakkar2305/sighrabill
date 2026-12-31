import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Shield,
  Users,
  Store,
  KeyRound,
  Plus,
  Pencil,
  Trash2,
  RefreshCw,
  AlertCircle,
  Activity,
  ShoppingBag,
  IndianRupee,
  TrendingUp,
  Copy,
  LogOut,
  Search,
  Package,
  BarChart3,
  PauseCircle,
  PlayCircle,
  ExternalLink,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  PageHeader,
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  Button,
  Badge,
  Input,
  Select,
  Label,
  Modal,
  EmptyState,
  Skeleton,
} from '../../components/ui';
import {
  fetchSuperOverview,
  fetchSuperUsers,
  createSuperUser,
  updateSuperUser,
  deleteSuperUser,
  revokeSuperUserSessions,
  createSuperShop,
  updateSuperShop,
  deleteSuperShop,
} from '../../lib/superAdmin';
import { useAuthStore } from '../../store/useAuthStore';
import { THEME_PRESETS, applyThemePreset } from '../../utils/theme';
import { formatCurrency, formatDateTime, formatToken } from '../../utils/format';
import { cn } from '../../utils/cn';

const TABS = [
  { id: 'overview', label: 'Overview', icon: BarChart3 },
  { id: 'shops', label: 'Shops & Licenses', icon: KeyRound },
  { id: 'users', label: 'Users & Access', icon: Users },
  { id: 'orders', label: 'Orders Monitor', icon: ShoppingBag },
];

const ROLE_OPTIONS = [
  { id: 'super_admin', label: 'Super Admin (Developer)' },
  { id: 'owner', label: 'Owner' },
  { id: 'admin', label: 'Admin' },
  { id: 'staff', label: 'Staff' },
];

const PLAN_OPTIONS = ['FREE', 'PRO', 'ENTERPRISE'];
const STATUS_OPTIONS = ['ACTIVE', 'TRIAL', 'SUSPENDED', 'EXPIRED'];

const STARTER_OPTIONS = [
  { id: 'blank', label: 'Blank Shop (Empty)' },
  { id: 'kite', label: '🪁 Kite Shop (Patang, Firki, Manjha)' },
  { id: 'kirana', label: '🛍️ Kirana Store (Staples & Daily Needs)' },
  { id: 'crackers', label: '🧨 Cracker Shop (Sparklers & Fireworks)' },
  { id: 'cafe', label: '🍵 Cafe / Snacks (Tea, Coffee, Snacks)' },
];

const FEATURE_META = [
  { key: 'analytics', label: 'Sales & Profit Analytics' },
  { key: 'billing', label: 'Quick Counter Billing' },
  { key: 'csv_export', label: 'CSV Report Exports' },
  { key: 'qr_payment', label: 'UPI Payment QR' },
];

const ROLE_TONE = {
  super_admin: 'primary',
  owner: 'ready',
  admin: 'preparing',
  staff: 'neutral',
};

const LICENSE_TONE = {
  ACTIVE: 'ready',
  TRIAL: 'pending',
  SUSPENDED: 'cancelled',
  EXPIRED: 'cancelled',
};

function toDateInput(iso) {
  if (!iso) return '';
  return String(iso).slice(0, 10);
}

function ShopFormModal({ open, onClose, onSubmit, initialShop, saving }) {
  const isEditing = Boolean(initialShop);

  const [shopName, setShopName] = useState('');
  const [slug, setSlug] = useState('');
  const [licensePlan, setLicensePlan] = useState('PRO');
  const [licenseStatus, setLicenseStatus] = useState('ACTIVE');
  const [expiresAt, setExpiresAt] = useState('');
  const [maxProducts, setMaxProducts] = useState('100');
  const [themePreset, setThemePreset] = useState('teal');
  const [starterTemplate, setStarterTemplate] = useState('blank');
  const [flags, setFlags] = useState({
    analytics: true,
    billing: true,
    csv_export: true,
    qr_payment: true,
  });
  const [regenKey, setRegenKey] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    if (initialShop) {
      setShopName(initialShop.shop_name || '');
      setSlug(initialShop.slug || '');
      setLicensePlan(initialShop.license_plan || 'PRO');
      setLicenseStatus(initialShop.license_status || 'ACTIVE');
      setExpiresAt(toDateInput(initialShop.license_expires_at));
      setMaxProducts(String(initialShop.max_products ?? 100));
      setThemePreset(initialShop.theme_preset || 'teal');
      setFlags({
        analytics: initialShop.feature_flags?.analytics !== false,
        billing: initialShop.feature_flags?.billing !== false,
        csv_export: initialShop.feature_flags?.csv_export !== false,
        qr_payment: initialShop.feature_flags?.qr_payment !== false,
      });
    } else {
      setShopName('');
      setSlug('');
      setLicensePlan('PRO');
      setLicenseStatus('ACTIVE');
      setExpiresAt('');
      setMaxProducts('100');
      setThemePreset('teal');
      setStarterTemplate('kite');
      setFlags({ analytics: true, billing: true, csv_export: true, qr_payment: true });
    }
    setRegenKey(false);
    setError('');
  }, [open, initialShop]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!shopName.trim()) {
      setError('Shop name is required.');
      return;
    }
    if (!isEditing && !/^[a-z0-9][a-z0-9-]{0,62}[a-z0-9]$/.test(slug.trim())) {
      setError('Slug must be 2–64 lowercase letters, numbers, or hyphens.');
      return;
    }
    const maxNum = Number(maxProducts);
    if (!Number.isFinite(maxNum) || maxNum < 1) {
      setError('Max products must be at least 1.');
      return;
    }

    setError('');
    try {
      await onSubmit({
        id: initialShop?.id,
        shop_name: shopName.trim(),
        slug: slug.trim(),
        license_plan: licensePlan,
        license_status: licenseStatus,
        license_expires_at: expiresAt ? `${expiresAt}T23:59:59.000Z` : null,
        max_products: Math.trunc(maxNum),
        theme_preset: themePreset,
        starter_template: isEditing ? undefined : starterTemplate,
        feature_flags: flags,
        regenerate_license_key: regenKey,
      });
    } catch (err) {
      setError(err.message || 'Could not save shop.');
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => !saving && onClose()}
      title={isEditing ? `Manage Shop — ${initialShop.shop_name}` : 'Create New Shop'}
      description="Control license plan, expiry, product limit, live theme preset, and module access."
      footer={
        <>
          <Button variant="secondary" size="sm" disabled={saving} onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="super-shop-form" size="sm" loading={saving}>
            {isEditing ? 'Save Changes' : 'Create Shop'}
          </Button>
        </>
      }
    >
      <form id="super-shop-form" onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className={isEditing ? 'sm:col-span-2' : ''}>
            <Label htmlFor="ss-name" required>
              Shop Name
            </Label>
            <Input
              id="ss-name"
              value={shopName}
              onChange={(e) => setShopName(e.target.value)}
              placeholder="e.g. Aroma Cafe"
              disabled={saving}
              autoFocus
            />
          </div>
          {!isEditing && (
            <div>
              <Label htmlFor="ss-slug" required>
                Shop Slug
              </Label>
              <Input
                id="ss-slug"
                value={slug}
                onChange={(e) =>
                  setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))
                }
                placeholder="aroma-cafe"
                disabled={saving}
              />
            </div>
          )}
        </div>

        {!isEditing && (
          <div>
            <Label htmlFor="ss-template">Starter Catalog Template</Label>
            <Select
              id="ss-template"
              value={starterTemplate}
              onChange={(e) => setStarterTemplate(e.target.value)}
              disabled={saving}
            >
              {STARTER_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </Select>
            <p className="text-[11px] text-slate-500 mt-1">
              Starter items are marked as demo so the shop owner can clear them anytime.
            </p>
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <div>
            <Label htmlFor="ss-plan">License Plan</Label>
            <Select
              id="ss-plan"
              value={licensePlan}
              onChange={(e) => setLicensePlan(e.target.value)}
              disabled={saving}
            >
              {PLAN_OPTIONS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="ss-status">License Status</Label>
            <Select
              id="ss-status"
              value={licenseStatus}
              onChange={(e) => setLicenseStatus(e.target.value)}
              disabled={saving}
            >
              {STATUS_OPTIONS.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </Select>
          </div>
          <div className="col-span-2 sm:col-span-1">
            <Label htmlFor="ss-max">Max Products</Label>
            <Input
              id="ss-max"
              type="number"
              min="1"
              max="10000"
              value={maxProducts}
              onChange={(e) => setMaxProducts(e.target.value)}
              disabled={saving}
              className="tabular-nums"
            />
          </div>
        </div>

        <div>
          <Label htmlFor="ss-exp">License Expiry Date (leave blank for lifetime)</Label>
          <Input
            id="ss-exp"
            type="date"
            value={expiresAt}
            onChange={(e) => setExpiresAt(e.target.value)}
            disabled={saving}
          />
        </div>

        {/* Theme Access Picker */}
        <div>
          <Label>Theme Access</Label>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {THEME_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                disabled={saving}
                onClick={() => setThemePreset(preset.id)}
                className={cn(
                  'flex items-center gap-2 px-3 h-10 rounded-lg border text-xs font-medium transition-colors text-left',
                  themePreset === preset.id
                    ? 'border-brand-600 bg-brand-50 text-brand-900'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                )}
              >
                <span
                  className="h-4 w-4 rounded-full shrink-0 border border-black/10"
                  style={{ backgroundColor: preset.swatch }}
                  aria-hidden="true"
                />
                <span className="truncate">{preset.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Module Feature Access Toggles */}
        <div>
          <Label>Module Access Permissions</Label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {FEATURE_META.map((feat) => (
              <label
                key={feat.key}
                className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg border border-slate-200 cursor-pointer text-xs"
              >
                <span className="font-medium text-slate-800">{feat.label}</span>
                <input
                  type="checkbox"
                  checked={Boolean(flags[feat.key])}
                  onChange={(e) =>
                    setFlags((prev) => ({ ...prev, [feat.key]: e.target.checked }))
                  }
                  disabled={saving}
                  className="h-4 w-4 rounded border-slate-300 text-brand-700 focus:ring-brand-600"
                />
              </label>
            ))}
          </div>
        </div>

        {isEditing && (
          <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
            <input
              type="checkbox"
              checked={regenKey}
              onChange={(e) => setRegenKey(e.target.checked)}
              disabled={saving}
              className="h-4 w-4 rounded border-slate-300 text-brand-700"
            />
            <span>Regenerate a new license key on save</span>
          </label>
        )}

        {error && (
          <p role="alert" className="text-xs font-medium text-rose-600">
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}

function UserFormModal({ open, onClose, onSubmit, initialUser, shops, currentUserId, saving }) {
  const isEditing = Boolean(initialUser);
  const isSelf = initialUser?.id === currentUserId;

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('admin');
  const [shopId, setShopId] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setEmail(initialUser?.email || '');
    setPassword('');
    setRole(initialUser?.role || 'admin');
    setShopId(initialUser?.shop_id || shops[0]?.id || '');
    setError('');
  }, [open, initialUser, shops]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('Enter a valid email address.');
      return;
    }
    if (!isEditing && password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (isEditing && password && password.length < 8) {
      setError('New password must be at least 8 characters.');
      return;
    }
    setError('');
    try {
      await onSubmit({
        id: initialUser?.id,
        email: cleanEmail,
        password: password || undefined,
        role,
        shopId: shopId || shops[0]?.id,
      });
    } catch (err) {
      setError(err.message || 'Could not save user.');
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => !saving && onClose()}
      title={isEditing ? 'Edit User Account' : 'Create Admin / User'}
      description="Assign shop access, role permission, and password."
      size="sm"
      footer={
        <>
          <Button variant="secondary" size="sm" disabled={saving} onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="super-user-form" size="sm" loading={saving}>
            {isEditing ? 'Save Changes' : 'Create User'}
          </Button>
        </>
      }
    >
      <form id="super-user-form" onSubmit={handleSubmit} className="space-y-3.5">
        <div>
          <Label htmlFor="su-email" required>
            Email
          </Label>
          <Input
            id="su-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="admin@shop.com"
            disabled={saving}
            autoFocus
          />
        </div>

        <div>
          <Label htmlFor="su-password" required={!isEditing}>
            {isEditing ? 'Reset Password (optional)' : 'Password'}
          </Label>
          <Input
            id="su-password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={isEditing ? 'Leave blank to keep current' : 'Minimum 8 characters'}
            disabled={saving}
          />
        </div>

        <div>
          <Label htmlFor="su-role" required>
            Role
          </Label>
          <Select
            id="su-role"
            value={role}
            onChange={(e) => setRole(e.target.value)}
            disabled={saving || isSelf}
          >
            {ROLE_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </Select>
          {isSelf && (
            <p className="text-[11px] text-slate-500 mt-1">
              You cannot remove your own super_admin role.
            </p>
          )}
        </div>

        <div>
          <Label htmlFor="su-shop" required>
            Assigned Shop
          </Label>
          <Select
            id="su-shop"
            value={shopId}
            onChange={(e) => setShopId(e.target.value)}
            disabled={saving}
          >
            {shops.map((s) => (
              <option key={s.id} value={s.id}>
                {s.shop_name} ({s.slug})
              </option>
            ))}
          </Select>
        </div>

        {error && (
          <p role="alert" className="text-xs font-medium text-rose-600">
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}

export default function SuperAdminPage() {
  const currentUser = useAuthStore((s) => s.user);
  const shopContext = useAuthStore((s) => s.shopContext);
  const fetchShopContext = useAuthStore((s) => s.fetchShopContext);
  const currency = shopContext?.currency || 'INR';
  const timezone = shopContext?.timezone;

  const [tab, setTab] = useState('overview');
  const [overview, setOverview] = useState(null);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [userSearch, setUserSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');

  const [shopModalOpen, setShopModalOpen] = useState(false);
  const [editingShop, setEditingShop] = useState(null);
  const [savingShop, setSavingShop] = useState(false);
  const [deletingShop, setDeletingShop] = useState(null);
  const [busyShopId, setBusyShopId] = useState(null);

  const [userModalOpen, setUserModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [savingUser, setSavingUser] = useState(false);
  const [deletingUser, setDeletingUser] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [ov, us] = await Promise.all([
        fetchSuperOverview(),
        fetchSuperUsers(),
      ]);
      setOverview(ov);
      setUsers(us || []);
    } catch (err) {
      setError(err.message || 'Could not load developer console.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const shops = useMemo(() => overview?.shops || [], [overview]);
  const topItemsSold = overview?.topItemsSold || [];
  const recentOrders = overview?.recentOrders || [];
  const stats = overview?.stats;

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== 'ALL' && u.role !== roleFilter) return false;
      if (!q) return true;
      return (
        u.email.toLowerCase().includes(q) ||
        (u.shop_name || '').toLowerCase().includes(q)
      );
    });
  }, [users, userSearch, roleFilter]);

  const handleSaveShop = async (payload) => {
    setSavingShop(true);
    try {
      if (payload.id) {
        await updateSuperShop(payload.id, payload);
        if (payload.id === shopContext?.shop_id) {
          applyThemePreset(payload.theme_preset);
          await fetchShopContext();
        }
        toast.success('Shop license & access updated');
      } else {
        await createSuperShop(payload);
        toast.success('Shop created with license key');
      }
      setShopModalOpen(false);
      setEditingShop(null);
      await loadAll();
    } finally {
      setSavingShop(false);
    }
  };

  const handleToggleShopStatus = async (shop) => {
    setBusyShopId(shop.id);
    const nextStatus = shop.license_status === 'SUSPENDED' ? 'ACTIVE' : 'SUSPENDED';
    try {
      await updateSuperShop(shop.id, { license_status: nextStatus });
      toast.success(`${shop.shop_name} → ${nextStatus}`);
      await loadAll();
    } catch (err) {
      toast.error(err.message || 'Could not update license status.');
    } finally {
      setBusyShopId(null);
    }
  };

  const handleDeleteShop = async () => {
    if (!deletingShop) return;
    setDeleting(true);
    try {
      await deleteSuperShop(deletingShop.id);
      toast.success(`Deleted shop ${deletingShop.shop_name}`);
      setDeletingShop(null);
      await loadAll();
    } catch (err) {
      toast.error(err.message || 'Could not delete shop.');
    } finally {
      setDeleting(false);
    }
  };

  const handleSaveUser = async (payload) => {
    setSavingUser(true);
    try {
      if (payload.id) {
        await updateSuperUser(payload);
        toast.success('User updated');
      } else {
        await createSuperUser(payload);
        toast.success('User account created');
      }
      setUserModalOpen(false);
      setEditingUser(null);
      await loadAll();
    } finally {
      setSavingUser(false);
    }
  };

  const handleRevokeSessions = async (user) => {
    try {
      const res = await revokeSuperUserSessions(user.id);
      toast.success(`Signed out ${res?.revoked ?? 0} session(s) for ${user.email}`);
      await loadAll();
    } catch (err) {
      toast.error(err.message || 'Could not revoke sessions.');
    }
  };

  const handleDeleteUser = async () => {
    if (!deletingUser) return;
    setDeleting(true);
    try {
      await deleteSuperUser(deletingUser.id);
      toast.success(`Deleted ${deletingUser.email}`);
      setDeletingUser(null);
      await loadAll();
    } catch (err) {
      toast.error(err.message || 'Could not delete user.');
    } finally {
      setDeleting(false);
    }
  };

  const copyText = async (value, label = 'Copied') => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      toast.success(`${label} copied`);
    } catch {
      toast.error('Copy failed');
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Super Admin Console"
        description="Control shops, licenses, themes, feature access, admin accounts, and all sales records."
        actions={
          <>
            <Badge tone="primary" dot>
              <Shield className="h-3 w-3" />
              Developer Only
            </Badge>
            <Button variant="secondary" size="sm" onClick={loadAll} disabled={loading}>
              <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} />
              Refresh
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setEditingShop(null);
                setShopModalOpen(true);
              }}
            >
              <Store className="h-4 w-4" />
              New Shop
            </Button>
            <Button
              size="sm"
              onClick={() => {
                setEditingUser(null);
                setUserModalOpen(true);
              }}
            >
              <Plus className="h-4 w-4" />
              Create Admin
            </Button>
          </>
        }
      />

      {/* Tabs */}
      <div
        className="flex items-center gap-1.5 overflow-x-auto pb-1 -mx-4 px-4 sm:mx-0 sm:px-0"
        role="tablist"
      >
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={cn(
              'h-9 px-3.5 rounded-lg text-sm font-medium whitespace-nowrap border transition-colors shrink-0 inline-flex items-center gap-1.5',
              tab === id
                ? 'bg-brand-700 text-white border-brand-700'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            )}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[1, 2, 3, 4].map((n) => (
              <Skeleton key={n} className="h-24 w-full rounded-xl" />
            ))}
          </div>
          <Skeleton className="h-64 w-full rounded-xl" />
        </div>
      ) : error ? (
        <Card>
          <CardContent>
            <EmptyState
              icon={AlertCircle}
              title="Unable to load console"
              description={error}
              action={
                <Button variant="secondary" size="sm" onClick={loadAll}>
                  Try Again
                </Button>
              }
            />
          </CardContent>
        </Card>
      ) : tab === 'overview' ? (
        <div className="space-y-5">
          {/* Global KPIs */}
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
            <Card>
              <CardContent className="p-3.5">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>Active Shops</span>
                  <Store className="h-3.5 w-3.5" />
                </div>
                <div className="text-xl font-semibold text-slate-900 tabular-nums mt-1">
                  {stats?.active_shops ?? 0} / {stats?.total_shops ?? 0}
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-3.5">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>Admin Users</span>
                  <Users className="h-3.5 w-3.5" />
                </div>
                <div className="text-xl font-semibold text-slate-900 tabular-nums mt-1">
                  {stats?.total_users ?? 0}
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-3.5">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>Live Sessions</span>
                  <Activity className="h-3.5 w-3.5" />
                </div>
                <div className="text-xl font-semibold text-emerald-700 tabular-nums mt-1">
                  {stats?.active_sessions ?? 0}
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-3.5">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>Items Sold</span>
                  <Package className="h-3.5 w-3.5" />
                </div>
                <div className="text-xl font-semibold text-slate-900 tabular-nums mt-1">
                  {stats?.total_units_sold ?? 0}
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-3.5">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>Gross Revenue</span>
                  <IndianRupee className="h-3.5 w-3.5" />
                </div>
                <div className="text-lg font-semibold text-slate-900 tabular-nums mt-1 truncate">
                  {formatCurrency(stats?.gross_revenue ?? 0, currency)}
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-3.5">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>Net Profit</span>
                  <TrendingUp className="h-3.5 w-3.5" />
                </div>
                <div className="text-lg font-semibold text-emerald-700 tabular-nums mt-1 truncate">
                  {formatCurrency(stats?.net_profit ?? 0, currency)}
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Per-shop sales summary */}
          <Card>
            <CardHeader>
              <CardTitle>All Shops Performance</CardTitle>
              <CardDescription>
                Real-time totals for items sold, orders, revenue, profit, and license status per shop.
              </CardDescription>
            </CardHeader>
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse text-left">
                <thead className="bg-slate-50/70 border-y border-slate-100 text-xs text-slate-500">
                  <tr>
                    <th className="py-2.5 px-4 font-medium">Shop</th>
                    <th className="py-2.5 px-3 font-medium">License</th>
                    <th className="py-2.5 px-3 font-medium text-right">Listed</th>
                    <th className="py-2.5 px-3 font-medium text-right">Units Sold</th>
                    <th className="py-2.5 px-3 font-medium text-right">Orders</th>
                    <th className="py-2.5 px-3 font-medium text-right">Revenue</th>
                    <th className="py-2.5 px-4 font-medium text-right">Profit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {shops.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/60">
                      <td className="py-3 px-4 font-medium text-slate-900">
                        {s.shop_name}
                        <div className="text-[11px] text-slate-400 font-normal">
                          /{s.slug} · {s.member_count} user(s)
                        </div>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <Badge tone={LICENSE_TONE[s.license_status] || 'neutral'} dot>
                          {s.license_plan} · {s.license_status}
                        </Badge>
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums text-slate-600">
                        {s.item_count} / {s.max_products}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums font-medium text-slate-900">
                        {s.units_sold}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums text-slate-700">
                        {s.order_count}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums font-medium text-slate-900">
                        {formatCurrency(s.gross_revenue, s.currency)}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums font-semibold text-emerald-700">
                        {formatCurrency(s.net_profit, s.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Top Items Sold Across All Shops */}
          <Card>
            <CardHeader>
              <CardTitle>Items Sold Across All Shops (Top 30)</CardTitle>
            </CardHeader>
            {topItemsSold.length === 0 ? (
              <CardContent>
                <p className="text-sm text-slate-500 text-center py-6">
                  No items sold yet.
                </p>
              </CardContent>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm border-collapse text-left">
                  <thead className="bg-slate-50/70 border-y border-slate-100 text-xs text-slate-500">
                    <tr>
                      <th className="py-2.5 px-4 font-medium">Shop</th>
                      <th className="py-2.5 px-3 font-medium">Item</th>
                      <th className="py-2.5 px-3 font-medium text-right">Qty Sold</th>
                      <th className="py-2.5 px-3 font-medium text-right">Revenue</th>
                      <th className="py-2.5 px-4 font-medium text-right">Profit</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {topItemsSold.map((row) => (
                      <tr key={`${row.shop_id}-${row.item_name}`}>
                        <td className="py-2.5 px-4 text-slate-600">{row.shop_name}</td>
                        <td className="py-2.5 px-3 font-medium text-slate-900">{row.item_name}</td>
                        <td className="py-2.5 px-3 text-right tabular-nums font-semibold">{row.quantity_sold}</td>
                        <td className="py-2.5 px-3 text-right tabular-nums">
                          {formatCurrency(row.revenue, row.currency)}
                        </td>
                        <td className="py-2.5 px-4 text-right tabular-nums text-emerald-700 font-medium">
                          {formatCurrency(row.profit, row.currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      ) : tab === 'shops' ? (
        <div className="space-y-4">
          <div className="rounded-xl bg-brand-50 border border-brand-200 px-4 py-3 text-xs text-brand-900">
            <strong>Zero-redeploy multi-shop on Vercel:</strong> Add unlimited Kite, Kirana, Cracker, or general shops right here. Each shop gets its own isolated{' '}
            <code className="bg-white px-1.5 py-0.5 rounded border border-brand-200">/s/&lt;slug&gt;</code>{' '}
            customer link, QR code, theme, license, and private owner login — no Vercel env changes required.
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {shops.map((s) => {
            const themeInfo = THEME_PRESETS.find((t) => t.id === s.theme_preset) || THEME_PRESETS[0];
            const isSuspended = s.license_status === 'SUSPENDED';
            const shopPath = s.slug === 'default' ? '/' : `/s/${encodeURIComponent(s.slug)}`;
            const shopUrl = typeof window !== 'undefined' ? `${window.location.origin}${shopPath}` : shopPath;
            return (
              <Card key={s.id}>
                <CardHeader className="flex flex-row items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <CardTitle>{s.shop_name}</CardTitle>
                      <Badge tone={LICENSE_TONE[s.license_status] || 'neutral'} dot>
                        {s.license_status}
                      </Badge>
                    </div>
                    <CardDescription>
                      Slug: <code>{s.slug}</code> · Plan: <strong>{s.license_plan}</strong>
                    </CardDescription>
                  </div>
                  <div className="flex items-center gap-1.5 text-xs text-slate-600 shrink-0">
                    <span
                      className="h-3.5 w-3.5 rounded-full border border-black/10"
                      style={{ backgroundColor: themeInfo.swatch }}
                    />
                    {themeInfo.id}
                  </div>
                </CardHeader>

                <CardContent className="space-y-3.5 text-xs">
                  {/* Live Customer URL */}
                  <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[10px] uppercase tracking-wider text-slate-400">
                        Customer Link
                      </div>
                      <code className="font-mono font-medium text-brand-700 break-all">
                        {shopUrl}
                      </code>
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        aria-label="Copy customer link"
                        onClick={() => copyText(shopUrl, 'Customer link')}
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </Button>
                      <a href={shopPath} target="_blank" rel="noopener noreferrer">
                        <Button variant="ghost" size="icon" className="h-8 w-8" aria-label="Open customer link">
                          <ExternalLink className="h-3.5 w-3.5" />
                        </Button>
                      </a>
                    </div>
                  </div>

                  {/* License key */}
                  <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[10px] uppercase tracking-wider text-slate-400">
                        License Key
                      </div>
                      <code className="font-mono font-semibold text-slate-800 break-all">
                        {s.license_key || '—'}
                      </code>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 shrink-0"
                      aria-label="Copy license key"
                      onClick={() => copyText(s.license_key, 'License key')}
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </Button>
                  </div>

                  {/* Quotas & Sales */}
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-lg border border-slate-100 p-2">
                      <div className="text-[11px] text-slate-500">Products</div>
                      <div className="font-semibold text-slate-900 tabular-nums mt-0.5">
                        {s.item_count}/{s.max_products}
                      </div>
                    </div>
                    <div className="rounded-lg border border-slate-100 p-2">
                      <div className="text-[11px] text-slate-500">Units Sold</div>
                      <div className="font-semibold text-slate-900 tabular-nums mt-0.5">
                        {s.units_sold}
                      </div>
                    </div>
                    <div className="rounded-lg border border-slate-100 p-2">
                      <div className="text-[11px] text-slate-500">Expiry</div>
                      <div className="font-semibold text-slate-900 tabular-nums mt-0.5">
                        {s.license_expires_at ? toDateInput(s.license_expires_at) : 'Lifetime'}
                      </div>
                    </div>
                  </div>

                  {/* Module access badges */}
                  <div className="flex flex-wrap gap-1.5">
                    {FEATURE_META.map((feat) => {
                      const enabled = s.feature_flags?.[feat.key] !== false;
                      return (
                        <Badge key={feat.key} tone={enabled ? 'primary' : 'neutral'}>
                          {enabled ? '✓' : '✕'} {feat.key}
                        </Badge>
                      );
                    })}
                  </div>

                  {/* Actions */}
                  <div className="pt-2 border-t border-slate-100 flex flex-wrap gap-2">
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => {
                        setEditingShop(s);
                        setShopModalOpen(true);
                      }}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Manage License &amp; Theme
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={busyShopId === s.id}
                      onClick={() => handleToggleShopStatus(s)}
                    >
                      {isSuspended ? (
                        <>
                          <PlayCircle className="h-3.5 w-3.5 text-emerald-700" />
                          Activate
                        </>
                      ) : (
                        <>
                          <PauseCircle className="h-3.5 w-3.5 text-amber-700" />
                          Suspend
                        </>
                      )}
                    </Button>
                    {s.slug !== 'default' && (
                      <Button
                        variant="secondary"
                        size="sm"
                        className="text-rose-600 border-rose-200 hover:bg-rose-50"
                        onClick={() => setDeletingShop(s)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
          </div>
        </div>
      ) : tab === 'users' ? (
        <Card>
          <CardHeader className="space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <CardTitle>Admin &amp; Staff Accounts ({filteredUsers.length})</CardTitle>
                <CardDescription>
                  Create accounts, assign shops/roles, reset passwords, or force logout.
                </CardDescription>
              </div>
              <Button
                size="sm"
                onClick={() => {
                  setEditingUser(null);
                  setUserModalOpen(true);
                }}
              >
                <Plus className="h-4 w-4" />
                Add User
              </Button>
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <Input
                leftIcon={Search}
                placeholder="Search by email or shop…"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
              />
              <Select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                className="sm:max-w-[180px]"
              >
                <option value="ALL">All Roles</option>
                {ROLE_OPTIONS.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </Select>
            </div>
          </CardHeader>
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse text-left">
              <thead className="bg-slate-50/70 border-y border-slate-100 text-xs text-slate-500">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Email</th>
                  <th className="py-2.5 px-3 font-medium">Role</th>
                  <th className="py-2.5 px-3 font-medium">Shop</th>
                  <th className="py-2.5 px-3 font-medium text-right">Sessions</th>
                  <th className="py-2.5 px-3 font-medium">Created</th>
                  <th className="py-2.5 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredUsers.map((u) => {
                  const isSelf = u.id === currentUser?.id;
                  return (
                    <tr key={u.id} className="hover:bg-slate-50/60">
                      <td className="py-3 px-4 font-medium text-slate-900">
                        {u.email}{' '}
                        {isSelf && <Badge tone="neutral">You</Badge>}
                      </td>
                      <td className="py-3 px-3">
                        <Badge tone={ROLE_TONE[u.role] || 'neutral'}>
                          {u.role || 'unassigned'}
                        </Badge>
                      </td>
                      <td className="py-3 px-3 text-slate-600">{u.shop_name || '—'}</td>
                      <td className="py-3 px-3 text-right tabular-nums text-slate-600">
                        {u.active_sessions}
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-500 whitespace-nowrap">
                        {formatDateTime(u.created_at, timezone)}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-end gap-1">
                          {u.active_sessions > 0 && !isSelf && (
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-9 w-9 text-amber-700 hover:bg-amber-50"
                              title="Force logout all sessions"
                              aria-label={`Revoke sessions for ${u.email}`}
                              onClick={() => handleRevokeSessions(u)}
                            >
                              <LogOut className="h-4 w-4" />
                            </Button>
                          )}
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-9 w-9 text-slate-600"
                            aria-label={`Edit ${u.email}`}
                            onClick={() => {
                              setEditingUser(u);
                              setUserModalOpen(true);
                            }}
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            disabled={isSelf}
                            className="h-9 w-9 text-rose-600 hover:bg-rose-50"
                            aria-label={`Delete ${u.email}`}
                            onClick={() => setDeletingUser(u)}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>All Order Records Across All Shops (Latest 50)</CardTitle>
            <CardDescription>
              Full audit log including active, completed, cancelled, and archived orders with cost &amp; profit.
            </CardDescription>
          </CardHeader>
          {recentOrders.length === 0 ? (
            <CardContent>
              <p className="text-sm text-slate-500 text-center py-6">
                No orders recorded yet.
              </p>
            </CardContent>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse text-left">
                <thead className="bg-slate-50/70 border-y border-slate-100 text-slate-500">
                  <tr>
                    <th className="py-2.5 px-3 font-medium">Shop</th>
                    <th className="py-2.5 px-3 font-medium">Token</th>
                    <th className="py-2.5 px-3 font-medium">Date</th>
                    <th className="py-2.5 px-3 font-medium">Source</th>
                    <th className="py-2.5 px-3 font-medium">Customer</th>
                    <th className="py-2.5 px-3 font-medium text-right">Total</th>
                    <th className="py-2.5 px-3 font-medium text-right">Profit</th>
                    <th className="py-2.5 px-3 font-medium">Payment</th>
                    <th className="py-2.5 px-3 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recentOrders.map((o) => (
                    <tr key={o.id} className="hover:bg-slate-50/60">
                      <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">
                        {o.shop_name}
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                        {formatToken(o.token_number)}
                        {o.archived_at && (
                          <span className="ml-1 text-[10px] text-slate-400">[ARCH]</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-slate-500 whitespace-nowrap">
                        {formatDateTime(o.created_at, timezone)}
                      </td>
                      <td className="py-2.5 px-3">{o.source}</td>
                      <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                        {o.customer_name || '—'}
                        {o.customer_phone && (
                          <div className="text-[10px] text-slate-400 tabular-nums">
                            {o.customer_phone}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-medium tabular-nums">
                        {formatCurrency(o.total_amount, o.currency)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-medium text-emerald-700 tabular-nums">
                        {formatCurrency(o.total_profit, o.currency)}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <Badge tone={o.payment_status === 'PAID' ? 'paid' : 'unpaid'}>
                          {o.payment_status}
                          {o.payment_method ? ` · ${o.payment_method}` : ''}
                        </Badge>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <Badge tone="neutral">{o.order_status}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      <ShopFormModal
        open={shopModalOpen}
        onClose={() => {
          setShopModalOpen(false);
          setEditingShop(null);
        }}
        onSubmit={handleSaveShop}
        initialShop={editingShop}
        saving={savingShop}
      />

      <UserFormModal
        open={userModalOpen}
        onClose={() => {
          setUserModalOpen(false);
          setEditingUser(null);
        }}
        onSubmit={handleSaveUser}
        initialUser={editingUser}
        shops={shops}
        currentUserId={currentUser?.id}
        saving={savingUser}
      />

      <Modal
        open={Boolean(deletingUser)}
        onClose={() => !deleting && setDeletingUser(null)}
        title="Delete User Account?"
        description={`Permanently remove "${deletingUser?.email}" and revoke all sessions.`}
        size="sm"
        footer={
          <>
            <Button variant="secondary" size="sm" disabled={deleting} onClick={() => setDeletingUser(null)}>
              Cancel
            </Button>
            <Button variant="danger" size="sm" loading={deleting} onClick={handleDeleteUser}>
              Delete User
            </Button>
          </>
        }
      >
        <p className="text-sm text-slate-600">
          Orders, products, and shop records remain untouched.
        </p>
      </Modal>

      <Modal
        open={Boolean(deletingShop)}
        onClose={() => !deleting && setDeletingShop(null)}
        title={`Delete Shop "${deletingShop?.shop_name}"?`}
        description="Removes this shop, its items, orders, and memberships permanently."
        size="sm"
        footer={
          <>
            <Button variant="secondary" size="sm" disabled={deleting} onClick={() => setDeletingShop(null)}>
              Cancel
            </Button>
            <Button variant="danger" size="sm" loading={deleting} onClick={handleDeleteShop}>
              Delete Shop
            </Button>
          </>
        }
      >
        <p className="text-sm text-slate-600">
          This cannot be undone. Consider suspending the license instead if you only want to pause access.
        </p>
      </Modal>
    </div>
  );
}
