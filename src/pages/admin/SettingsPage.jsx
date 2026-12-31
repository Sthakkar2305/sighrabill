import { useEffect, useState } from 'react';
import { Save, Lock, Trash2, ShieldCheck, AlertTriangle } from 'lucide-react';
import toast from 'react-hot-toast';
import {
  PageHeader,
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  Input,
  Select,
  Label,
  Button,
  Badge,
  Modal,
} from '../../components/ui';
import { env } from '../../config/env';
import { apiRequest } from '../../lib/api';
import { useAuthStore } from '../../store/useAuthStore';

const TIMEZONE_OPTIONS = [
  'Asia/Kolkata',
  'UTC',
  'Asia/Dubai',
  'Asia/Singapore',
  'Europe/London',
  'America/New_York',
];

const CURRENCY_OPTIONS = [
  { code: 'INR', label: 'INR (₹)' },
  { code: 'USD', label: 'USD ($)' },
  { code: 'EUR', label: 'EUR (€)' },
  { code: 'GBP', label: 'GBP (£)' },
  { code: 'AED', label: 'AED' },
  { code: 'SGD', label: 'SGD' },
];

export default function SettingsPage() {
  const shopContext = useAuthStore((s) => s.shopContext);
  const fetchShopContext = useAuthStore((s) => s.fetchShopContext);
  const isAdmin = useAuthStore((s) => s.isAdminRole());

  const [shopName, setShopName] = useState(shopContext?.shop_name || '');
  const [shopAddress, setShopAddress] = useState(shopContext?.shop_address || '');
  const [shopPhone, setShopPhone] = useState(shopContext?.shop_phone || '');
  const [gstNumber, setGstNumber] = useState(shopContext?.gst_number || '');
  const [billFooter, setBillFooter] = useState(
    shopContext?.bill_footer || 'Thank you for shopping with us!'
  );
  const [logoUrl, setLogoUrl] = useState(shopContext?.shop_logo_url || '');
  const [currency, setCurrency] = useState(shopContext?.currency || env.defaultCurrency);
  const [timezone, setTimezone] = useState(shopContext?.timezone || env.defaultTimezone);
  const [openingStatus, setOpeningStatus] = useState(
    shopContext?.opening_status ?? true
  );
  const [saving, setSaving] = useState(false);

  // Counter PIN state
  const [newPin, setNewPin] = useState('');
  const [pinBusy, setPinBusy] = useState(false);

  // Demo cleanup state
  const [demoModalOpen, setDemoModalOpen] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);

  useEffect(() => {
    if (!shopContext) return;
    setShopName(shopContext.shop_name || '');
    setShopAddress(shopContext.shop_address || '');
    setShopPhone(shopContext.shop_phone || '');
    setGstNumber(shopContext.gst_number || '');
    setBillFooter(shopContext.bill_footer || 'Thank you for shopping with us!');
    setLogoUrl(shopContext.shop_logo_url || '');
    setCurrency(shopContext.currency || env.defaultCurrency);
    setTimezone(shopContext.timezone || env.defaultTimezone);
    setOpeningStatus(Boolean(shopContext.opening_status));
  }, [shopContext]);

  const handleSaveProfile = async (event) => {
    event.preventDefault();
    if (!isAdmin || !shopContext?.shop_id) return;

    const trimmedName = shopName.trim();
    const trimmedLogo = logoUrl.trim();
    if (!trimmedName) {
      toast.error('Shop name is required.');
      return;
    }
    if (trimmedLogo && !/^https?:\/\//i.test(trimmedLogo)) {
      toast.error('Logo URL must start with http:// or https://');
      return;
    }

    setSaving(true);
    try {
      await apiRequest('/api/admin/settings', {
        method: 'POST',
        body: {
          shop_name: trimmedName,
          shop_address: shopAddress.trim() || null,
          shop_phone: shopPhone.trim() || null,
          gst_number: gstNumber.trim().toUpperCase() || null,
          bill_footer: billFooter.trim() || 'Thank you for shopping with us!',
          shop_logo_url: trimmedLogo || null,
          currency,
          timezone,
          opening_status: openingStatus,
        },
      });
      await fetchShopContext();
      toast.success('Shop settings saved');
    } catch (err) {
      toast.error(err.message || 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleSetPin = async (event) => {
    event.preventDefault();
    if (!isAdmin || !shopContext?.shop_id) return;

    if (!/^\d{4,6}$/.test(newPin)) {
      toast.error('Counter PIN must be 4 to 6 digits.');
      return;
    }

    setPinBusy(true);
    try {
      await apiRequest('/api/admin/pin', {
        method: 'POST',
        body: { pin: newPin },
      });
      setNewPin('');
      await fetchShopContext();
      toast.success('Counter lock PIN updated');
    } catch (err) {
      toast.error(err.message || 'Failed to update counter PIN.');
    } finally {
      setPinBusy(false);
    }
  };

  const handleRemovePin = async () => {
    if (!isAdmin || !shopContext?.shop_id) return;
    setPinBusy(true);
    try {
      await apiRequest('/api/admin/pin', {
        method: 'POST',
        body: { pin: null },
      });
      await fetchShopContext();
      toast.success('Counter lock PIN removed');
    } catch (err) {
      toast.error(err.message || 'Failed to remove counter PIN.');
    } finally {
      setPinBusy(false);
    }
  };

  const handleRemoveDemoData = async () => {
    if (!isAdmin || !shopContext?.shop_id) return;
    setDemoBusy(true);
    try {
      const data = await apiRequest('/api/admin/demo-cleanup', {
        method: 'POST',
      });
      setDemoModalOpen(false);
      toast.success(
        `Removed ${data?.deleted_items ?? 0} demo item(s) and ${data?.deleted_categories ?? 0} demo category(ies).`
      );
    } catch (err) {
      toast.error(err.message || 'Failed to remove demo records.');
    } finally {
      setDemoBusy(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Shop Settings"
        description="Configure shop identity, currency, timezone, opening status, and security controls."
        actions={
          <Badge tone={isAdmin ? 'primary' : 'neutral'} dot>
            Role: {shopContext?.role || '—'}
          </Badge>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <CardTitle>Shop Profile</CardTitle>
            <CardDescription>
              Displayed on the customer menu, printable QR, receipts, and tracking screen.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {!isAdmin && (
              <div className="mb-4 rounded-lg bg-slate-50 border border-slate-200 p-3 text-xs text-slate-600 flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-slate-500 shrink-0" />
                Only owner or admin accounts can modify shop settings.
              </div>
            )}

            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div>
                <Label htmlFor="shop-name" required>
                  Shop Name (Printed on Bill Header)
                </Label>
                <Input
                  id="shop-name"
                  value={shopName}
                  onChange={(e) => setShopName(e.target.value)}
                  disabled={!isAdmin || saving}
                  maxLength={100}
                />
              </div>

              <div>
                <Label htmlFor="shop-address">Shop Address (on Bill)</Label>
                <Input
                  id="shop-address"
                  placeholder="Shop No. 12, Main Market, City"
                  value={shopAddress}
                  onChange={(e) => setShopAddress(e.target.value)}
                  disabled={!isAdmin || saving}
                  maxLength={240}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="shop-phone">Shop Phone (on Bill)</Label>
                  <Input
                    id="shop-phone"
                    type="tel"
                    placeholder="9876543210"
                    value={shopPhone}
                    onChange={(e) => setShopPhone(e.target.value)}
                    disabled={!isAdmin || saving}
                    maxLength={30}
                  />
                </div>
                <div>
                  <Label htmlFor="shop-gst">GSTIN (optional)</Label>
                  <Input
                    id="shop-gst"
                    placeholder="24ABCDE1234F1Z5"
                    value={gstNumber}
                    onChange={(e) => setGstNumber(e.target.value.toUpperCase())}
                    disabled={!isAdmin || saving}
                    maxLength={30}
                  />
                </div>
              </div>

              <div>
                <Label htmlFor="bill-footer">Bill Footer Note</Label>
                <Input
                  id="bill-footer"
                  placeholder="Thank you for shopping with us!"
                  value={billFooter}
                  onChange={(e) => setBillFooter(e.target.value)}
                  disabled={!isAdmin || saving}
                  maxLength={160}
                />
              </div>

              <div>
                <Label htmlFor="shop-logo-url">Shop Logo URL (optional)</Label>
                <Input
                  id="shop-logo-url"
                  type="url"
                  placeholder="https://example.com/logo.png"
                  value={logoUrl}
                  onChange={(e) => setLogoUrl(e.target.value)}
                  disabled={!isAdmin || saving}
                />
                <p className="mt-1 text-xs text-slate-500">
                  Use a hosted HTTPS URL — Base64 images are rejected by database constraints.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="shop-currency">Currency</Label>
                  <Select
                    id="shop-currency"
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value)}
                    disabled={!isAdmin || saving}
                  >
                    {CURRENCY_OPTIONS.map((opt) => (
                      <option key={opt.code} value={opt.code}>
                        {opt.label}
                      </option>
                    ))}
                  </Select>
                </div>

                <div>
                  <Label htmlFor="shop-timezone">Timezone</Label>
                  <Select
                    id="shop-timezone"
                    value={timezone}
                    onChange={(e) => setTimezone(e.target.value)}
                    disabled={!isAdmin || saving}
                  >
                    {TIMEZONE_OPTIONS.map((tz) => (
                      <option key={tz} value={tz}>
                        {tz}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>

              <label className="flex items-center justify-between gap-3 p-3 rounded-lg border border-slate-200 cursor-pointer">
                <div>
                  <div className="text-sm font-medium text-slate-900">
                    Shop Open for QR Ordering
                  </div>
                  <div className="text-xs text-slate-500">
                    Customers see an open/closed status banner on the menu.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={openingStatus}
                  onChange={(e) => setOpeningStatus(e.target.checked)}
                  disabled={!isAdmin || saving}
                  className="h-5 w-5 rounded border-slate-300 text-brand-700 focus:ring-brand-600"
                />
              </label>

              {isAdmin && (
                <Button type="submit" loading={saving}>
                  <Save className="h-4 w-4" />
                  Save Settings
                </Button>
              )}
            </form>
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <CardTitle>Counter Screen Lock PIN</CardTitle>
                <Badge tone={shopContext?.has_counter_pin ? 'ready' : 'neutral'} dot>
                  {shopContext?.has_counter_pin ? 'Enabled' : 'Not Set'}
                </Badge>
              </div>
              <CardDescription>
                Optional extra lock for shared counter devices. Does not replace Email/Password login.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSetPin} className="space-y-3">
                <div>
                  <Label htmlFor="counter-pin">
                    {shopContext?.has_counter_pin ? 'Change PIN (4–6 digits)' : 'Set PIN (4–6 digits)'}
                  </Label>
                  <Input
                    id="counter-pin"
                    type="password"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={6}
                    placeholder="••••"
                    value={newPin}
                    onChange={(e) =>
                      setNewPin(e.target.value.replace(/\D/g, '').slice(0, 6))
                    }
                    disabled={!isAdmin || pinBusy}
                    className="tabular-nums tracking-[0.25em]"
                  />
                </div>
                {isAdmin && (
                  <div className="flex flex-wrap gap-2">
                    <Button type="submit" size="sm" loading={pinBusy} disabled={!newPin}>
                      <Lock className="h-4 w-4" />
                      Save PIN
                    </Button>
                    {shopContext?.has_counter_pin && (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={pinBusy}
                        onClick={handleRemovePin}
                      >
                        Remove PIN
                      </Button>
                    )}
                  </div>
                )}
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Demo Data Cleanup</CardTitle>
              <CardDescription>
                Remove seeded sample categories and items (
                <code className="text-[11px] bg-slate-100 px-1 rounded">is_demo = true</code>
                ) before going live. Historical order snapshots stay intact.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button
                variant="danger"
                size="sm"
                disabled={!isAdmin}
                onClick={() => setDemoModalOpen(true)}
              >
                <Trash2 className="h-4 w-4" />
                Remove Demo Records
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>

      <Modal
        open={demoModalOpen}
        onClose={() => !demoBusy && setDemoModalOpen(false)}
        title="Remove Demo Records?"
        description="This permanently deletes seeded sample items and unused sample categories for this shop."
        footer={
          <>
            <Button
              variant="secondary"
              size="sm"
              disabled={demoBusy}
              onClick={() => setDemoModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              loading={demoBusy}
              onClick={handleRemoveDemoData}
            >
              Confirm Removal
            </Button>
          </>
        }
      >
        <div className="flex items-start gap-3 text-sm text-slate-600">
          <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            Any items you created manually are untouched. Existing order line-item
            snapshots remain preserved with their original prices, costs, and
            profits.
          </p>
        </div>
      </Modal>
    </div>
  );
}
