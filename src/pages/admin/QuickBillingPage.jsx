import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Search,
  X,
  Plus,
  Minus,
  Trash2,
  ReceiptText,
  ShoppingCart,
  RefreshCw,
  AlertCircle,
  Printer,
  Banknote,
  Smartphone,
  Wallet,
  CheckCircle2,
  ClipboardList,
  ShieldCheck,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  PageHeader,
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  Input,
  Label,
  Button,
  Badge,
  EmptyState,
  Skeleton,
  Modal,
} from '../../components/ui';
import { PrintableReceipt } from '../../components/orders/PrintableReceipt';
import { fetchCategories, fetchItems } from '../../lib/catalog';
import { placeCounterOrder } from '../../lib/orders';
import { generateIdempotencyKey } from '../../store/useCartStore';
import { useAuthStore } from '../../store/useAuthStore';
import {
  MAX_ITEM_QUANTITY,
  PAYMENT_METHOD,
  PAYMENT_STATUS,
  ROUTES,
} from '../../config/constants';
import { formatCurrency, formatToken } from '../../utils/format';
import { cn } from '../../utils/cn';

const PAYMENT_OPTIONS = [
  { id: PAYMENT_METHOD.CASH, label: 'Cash', icon: Banknote },
  { id: PAYMENT_METHOD.UPI, label: 'UPI / QR', icon: Smartphone },
  { id: PAYMENT_METHOD.OTHER, label: 'Other', icon: Wallet },
];

function BillFormBody({
  billItems,
  currency,
  subtotal,
  discountInput,
  onDiscountChange,
  discountAmount,
  discountError,
  total,
  isAdmin,
  billShopName,
  billShopAddress,
  billShopPhone,
  billGstNumber,
  saveHeaderAsDefault,
  onBillShopNameChange,
  onBillShopAddressChange,
  onBillShopPhoneChange,
  onBillGstNumberChange,
  onSaveHeaderChange,
  customerName,
  customerPhone,
  onCustomerNameChange,
  onCustomerPhoneChange,
  paymentStatus,
  paymentMethod,
  onPaymentStatusChange,
  onPaymentMethodChange,
  paymentQrUrl,
  markCompleted,
  onMarkCompletedChange,
  onIncrement,
  onDecrement,
  onRemove,
  onClear,
  onSubmit,
  submitting,
}) {
  const [qrFailed, setQrFailed] = useState(false);

  useEffect(() => {
    setQrFailed(false);
  }, [paymentQrUrl]);

  const showPaymentQr =
    paymentStatus === PAYMENT_STATUS.PAID &&
    paymentMethod === PAYMENT_METHOD.UPI &&
    paymentQrUrl &&
    !qrFailed;

  const canSubmit = billItems.length > 0 && !discountError && !submitting;

  return (
    <div className="space-y-4">
      {billItems.length === 0 ? (
        <EmptyState
          icon={ShoppingCart}
          title="Bill is empty"
          description="Tap products on the left to add them to this walk-in bill."
          className="py-8"
        />
      ) : (
        <>
          <ul className="divide-y divide-slate-100 max-h-[280px] overflow-y-auto -mx-1 px-1">
            {billItems.map((line) => (
              <li
                key={line.itemId}
                className="py-2.5 flex items-center justify-between gap-2"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium text-slate-900 truncate">
                    {line.icon} {line.name}
                  </div>
                  <div className="text-xs text-slate-500 tabular-nums">
                    {formatCurrency(line.unitPrice, currency)} × {line.quantity}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white overflow-hidden">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => onDecrement(line.itemId)}
                      aria-label={`Decrease ${line.name}`}
                      className="h-8 w-8 inline-flex items-center justify-center text-slate-700 hover:bg-slate-100"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <span className="min-w-[24px] text-center text-xs font-semibold tabular-nums">
                      {line.quantity}
                    </span>
                    <button
                      type="button"
                      disabled={submitting || line.quantity >= MAX_ITEM_QUANTITY}
                      onClick={() => onIncrement(line.itemId)}
                      aria-label={`Increase ${line.name}`}
                      className="h-8 w-8 inline-flex items-center justify-center text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => onRemove(line.itemId)}
                    aria-label={`Remove ${line.name}`}
                    className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </li>
            ))}
          </ul>

          <div className="flex justify-end">
            <button
              type="button"
              disabled={submitting}
              onClick={onClear}
              className="text-xs text-slate-500 hover:text-rose-600 underline underline-offset-2"
            >
              Clear bill
            </button>
          </div>
        </>
      )}

      {/* Shop Name / Header Printed on Bill */}
      <details className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs">
        <summary className="cursor-pointer font-semibold text-slate-700 select-none">
          Bill Header: {billShopName || 'Shop Name'} (edit)
        </summary>
        <div className="mt-2.5 space-y-2">
          <div>
            <Label htmlFor="bill-header-name" className="text-[11px] mb-1">
              Shop Name on Bill
            </Label>
            <Input
              id="bill-header-name"
              value={billShopName}
              onChange={(e) => onBillShopNameChange(e.target.value)}
              placeholder="Enter shop name for bill header"
              maxLength={100}
              disabled={submitting}
              className="h-9 text-xs"
            />
          </div>
          <div>
            <Label htmlFor="bill-header-addr" className="text-[11px] mb-1">
              Address (opt.)
            </Label>
            <Input
              id="bill-header-addr"
              value={billShopAddress}
              onChange={(e) => onBillShopAddressChange(e.target.value)}
              placeholder="Market road, city"
              maxLength={240}
              disabled={submitting}
              className="h-9 text-xs"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label htmlFor="bill-header-phone" className="text-[11px] mb-1">
                Shop Phone
              </Label>
              <Input
                id="bill-header-phone"
                value={billShopPhone}
                onChange={(e) => onBillShopPhoneChange(e.target.value)}
                placeholder="9876543210"
                maxLength={30}
                disabled={submitting}
                className="h-9 text-xs"
              />
            </div>
            <div>
              <Label htmlFor="bill-header-gst" className="text-[11px] mb-1">
                GSTIN (opt.)
              </Label>
              <Input
                id="bill-header-gst"
                value={billGstNumber}
                onChange={(e) => onBillGstNumberChange(e.target.value.toUpperCase())}
                placeholder="Optional"
                maxLength={30}
                disabled={submitting}
                className="h-9 text-xs"
              />
            </div>
          </div>
          {isAdmin && (
            <label className="flex items-center gap-2 text-[11px] text-slate-600 cursor-pointer pt-0.5">
              <input
                type="checkbox"
                checked={saveHeaderAsDefault}
                onChange={(e) => onSaveHeaderChange(e.target.checked)}
                disabled={submitting}
                className="h-3.5 w-3.5 rounded border-slate-300 text-brand-700"
              />
              <span>Save as default shop header</span>
            </label>
          )}
        </div>
      </details>

      {/* Optional customer details */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-3 border-t border-slate-100">
        <div>
          <Label htmlFor="bill-cust-name" className="text-xs mb-1">
            Customer Name (opt.)
          </Label>
          <Input
            id="bill-cust-name"
            placeholder="Walk-in"
            maxLength={100}
            value={customerName}
            onChange={(e) => onCustomerNameChange(e.target.value)}
            disabled={submitting}
            className="h-9 text-xs"
          />
        </div>
        <div>
          <Label htmlFor="bill-cust-phone" className="text-xs mb-1">
            Phone (opt.)
          </Label>
          <Input
            id="bill-cust-phone"
            type="tel"
            inputMode="tel"
            placeholder="9876543210"
            maxLength={20}
            value={customerPhone}
            onChange={(e) => onCustomerPhoneChange(e.target.value)}
            disabled={submitting}
            className="h-9 text-xs"
          />
        </div>
      </div>

      {/* Discount (permission-gated) */}
      <div className="pt-2 border-t border-slate-100">
        <div className="flex items-center justify-between mb-1">
          <Label htmlFor="bill-discount" className="text-xs mb-0">
            Discount ({currency})
          </Label>
          {!isAdmin && (
            <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
              <ShieldCheck className="h-3 w-3" />
              Admin only
            </span>
          )}
        </div>
        <Input
          id="bill-discount"
          type="number"
          inputMode="decimal"
          min="0"
          step="0.01"
          placeholder="0"
          value={discountInput}
          onChange={(e) => onDiscountChange(e.target.value)}
          disabled={!isAdmin || submitting || billItems.length === 0}
          error={discountError}
          className="h-9 text-sm tabular-nums"
        />
      </div>

      {/* Totals */}
      <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1.5 text-sm">
        <div className="flex justify-between text-slate-600">
          <span>Subtotal</span>
          <span className="tabular-nums font-medium">
            {formatCurrency(subtotal, currency)}
          </span>
        </div>
        {discountAmount > 0 && (
          <div className="flex justify-between text-emerald-700">
            <span>Discount</span>
            <span className="tabular-nums font-medium">
              -{formatCurrency(discountAmount, currency)}
            </span>
          </div>
        )}
        <div className="flex justify-between text-base font-bold text-slate-900 pt-1.5 border-t border-slate-200">
          <span>Total</span>
          <span className="tabular-nums">{formatCurrency(total, currency)}</span>
        </div>
      </div>

      {/* Payment Settlement */}
      <div className="space-y-2.5 pt-1">
        <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            disabled={submitting}
            onClick={() => onPaymentStatusChange(PAYMENT_STATUS.PAID)}
            className={cn(
              'h-9 rounded-md text-xs font-semibold transition-colors',
              paymentStatus === PAYMENT_STATUS.PAID
                ? 'bg-white text-slate-900 shadow-card'
                : 'text-slate-600 hover:text-slate-900'
            )}
          >
            Paid Now
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => onPaymentStatusChange(PAYMENT_STATUS.UNPAID)}
            className={cn(
              'h-9 rounded-md text-xs font-semibold transition-colors',
              paymentStatus === PAYMENT_STATUS.UNPAID
                ? 'bg-white text-slate-900 shadow-card'
                : 'text-slate-600 hover:text-slate-900'
            )}
          >
            Pay Later (Unpaid)
          </button>
        </div>

        {paymentStatus === PAYMENT_STATUS.PAID && (
          <div className="grid grid-cols-3 gap-1.5">
            {PAYMENT_OPTIONS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                disabled={submitting}
                onClick={() => onPaymentMethodChange(id)}
                className={cn(
                  'h-12 rounded-lg border flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors',
                  paymentMethod === id
                    ? 'bg-brand-50 border-brand-400 text-brand-800'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            ))}
          </div>
        )}

        {showPaymentQr && (
          <div className="rounded-xl border border-slate-200 bg-white p-3 text-center space-y-1.5">
            <img
              src={paymentQrUrl}
              alt="Shop payment QR code"
              onError={() => setQrFailed(true)}
              className="w-36 h-36 mx-auto rounded-lg object-contain border border-slate-100"
            />
            <p className="text-[11px] text-slate-500">
              Confirm payment received in your UPI app before saving as Paid.
            </p>
          </div>
        )}

        <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer pt-1">
          <input
            type="checkbox"
            checked={markCompleted}
            onChange={(e) => onMarkCompletedChange(e.target.checked)}
            disabled={submitting}
            className="h-4 w-4 rounded border-slate-300 text-brand-700 focus:ring-brand-600"
          />
          <span>Mark order completed immediately (handed over at counter)</span>
        </label>
      </div>

      <Button
        fullWidth
        size="lg"
        loading={submitting}
        disabled={!canSubmit}
        onClick={onSubmit}
      >
        <ReceiptText className="h-4 w-4" />
        Generate Token &amp; Bill
      </Button>
    </div>
  );
}

export default function QuickBillingPage() {
  const shopContext = useAuthStore((s) => s.shopContext);
  const fetchShopContext = useAuthStore((s) => s.fetchShopContext);
  const isAdmin = useAuthStore((s) => s.isAdminRole());
  const shopId = shopContext?.shop_id;
  const shopName = shopContext?.shop_name;
  const currency = shopContext?.currency || 'INR';
  const timezone = shopContext?.timezone;
  const paymentQrUrl = shopContext?.payment_qr_url;

  const [categories, setCategories] = useState([]);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');

  const [billItems, setBillItems] = useState([]);
  const [billShopName, setBillShopName] = useState(shopContext?.shop_name || '');
  const [billShopAddress, setBillShopAddress] = useState(shopContext?.shop_address || '');
  const [billShopPhone, setBillShopPhone] = useState(shopContext?.shop_phone || '');
  const [billGstNumber, setBillGstNumber] = useState(shopContext?.gst_number || '');
  const [saveHeaderAsDefault, setSaveHeaderAsDefault] = useState(false);

  useEffect(() => {
    if (!shopContext) return;
    setBillShopName(shopContext.shop_name || '');
    setBillShopAddress(shopContext.shop_address || '');
    setBillShopPhone(shopContext.shop_phone || '');
    setBillGstNumber(shopContext.gst_number || '');
  }, [shopContext]);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [discountInput, setDiscountInput] = useState('');
  const [paymentStatus, setPaymentStatus] = useState(PAYMENT_STATUS.PAID);
  const [paymentMethod, setPaymentMethod] = useState(PAYMENT_METHOD.CASH);
  const [markCompleted, setMarkCompleted] = useState(false);

  const [idempotencyKey, setIdempotencyKey] = useState(() =>
    generateIdempotencyKey()
  );
  const [submitting, setSubmitting] = useState(false);
  const submitGuardRef = useRef(false);

  const [mobileBillOpen, setMobileBillOpen] = useState(false);
  const [completedReceipt, setCompletedReceipt] = useState(null);

  const loadCatalog = useCallback(async () => {
    if (!shopId) return;
    setLoading(true);
    setError('');
    try {
      const [cats, prods] = await Promise.all([
        fetchCategories(shopId),
        fetchItems(shopId),
      ]);
      setCategories(cats);
      setItems(prods);
    } catch (err) {
      setError(err.message || 'Could not load catalog.');
    } finally {
      setLoading(false);
    }
  }, [shopId]);

  useEffect(() => {
    loadCatalog();
  }, [loadCatalog]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (categoryFilter !== 'ALL' && item.category_id !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return item.name.toLowerCase().includes(q);
    });
  }, [items, search, categoryFilter]);

  const billQtyMap = useMemo(() => {
    const map = new Map();
    for (const line of billItems) map.set(line.itemId, line.quantity);
    return map;
  }, [billItems]);

  const billCount = useMemo(
    () => billItems.reduce((sum, l) => sum + l.quantity, 0),
    [billItems]
  );

  const subtotal = useMemo(
    () =>
      Number(
        billItems
          .reduce((sum, l) => sum + l.unitPrice * l.quantity, 0)
          .toFixed(2)
      ),
    [billItems]
  );

  const { discountAmount, discountError } = useMemo(() => {
    if (!isAdmin || discountInput.trim() === '') {
      return { discountAmount: 0, discountError: '' };
    }
    const parsed = Number(discountInput);
    if (!Number.isFinite(parsed) || parsed < 0) {
      return { discountAmount: 0, discountError: 'Enter a non-negative discount.' };
    }
    const rounded = Number(parsed.toFixed(2));
    if (rounded > subtotal) {
      return {
        discountAmount: 0,
        discountError: 'Discount cannot exceed subtotal.',
      };
    }
    return { discountAmount: rounded, discountError: '' };
  }, [discountInput, subtotal, isAdmin]);

  const total = Number(Math.max(0, subtotal - discountAmount).toFixed(2));

  const handleAddItem = (item) => {
    if (!item.in_stock) return;
    setBillItems((prev) => {
      const existing = prev.find((l) => l.itemId === item.id);
      if (existing) {
        return prev.map((l) =>
          l.itemId === item.id
            ? { ...l, quantity: Math.min(MAX_ITEM_QUANTITY, l.quantity + 1) }
            : l
        );
      }
      return [
        ...prev,
        {
          itemId: item.id,
          name: item.name,
          icon: item.icon || '🍽️',
          unitPrice: Number(item.selling_price) || 0,
          quantity: 1,
        },
      ];
    });
  };

  const handleIncrement = (itemId) => {
    setBillItems((prev) =>
      prev.map((l) =>
        l.itemId === itemId
          ? { ...l, quantity: Math.min(MAX_ITEM_QUANTITY, l.quantity + 1) }
          : l
      )
    );
  };

  const handleDecrement = (itemId) => {
    setBillItems((prev) =>
      prev
        .map((l) =>
          l.itemId === itemId ? { ...l, quantity: l.quantity - 1 } : l
        )
        .filter((l) => l.quantity > 0)
    );
  };

  const handleRemove = (itemId) => {
    setBillItems((prev) => prev.filter((l) => l.itemId !== itemId));
  };

  const resetBill = () => {
    setBillItems([]);
    setCustomerName('');
    setCustomerPhone('');
    setDiscountInput('');
    setPaymentStatus(PAYMENT_STATUS.PAID);
    setPaymentMethod(PAYMENT_METHOD.CASH);
    setMarkCompleted(false);
    setIdempotencyKey(generateIdempotencyKey());
  };

  const handleSubmitBill = async () => {
    if (submitGuardRef.current || !shopId || billItems.length === 0 || discountError) {
      return;
    }

    const cleanPhone = customerPhone.trim();
    if (cleanPhone && !/^[+]?[\d\s()-]{7,20}$/.test(cleanPhone)) {
      toast.error('Enter a valid phone number or leave it blank.');
      return;
    }

    submitGuardRef.current = true;
    setSubmitting(true);
    const snapshotLines = billItems.map((l) => ({
      id: l.itemId,
      item_name: l.name,
      quantity: l.quantity,
      unit_price: l.unitPrice,
      line_total: Number((l.unitPrice * l.quantity).toFixed(2)),
    }));
    const savedName = customerName.trim() || null;
    const savedPhone = cleanPhone || null;

    try {
      const result = await placeCounterOrder({
        shopId,
        items: billItems,
        idempotencyKey,
        customerName: savedName,
        customerPhone: savedPhone,
        discount: isAdmin ? discountAmount : 0,
        paymentMethod:
          paymentStatus === PAYMENT_STATUS.PAID ? paymentMethod : null,
        paymentStatus,
        markCompleted,
        billShopName: billShopName.trim() || null,
        billShopAddress: billShopAddress.trim() || null,
        billShopPhone: billShopPhone.trim() || null,
        billGstNumber: billGstNumber.trim().toUpperCase() || null,
        saveHeaderAsDefault: isAdmin && saveHeaderAsDefault,
      });

      if (isAdmin && saveHeaderAsDefault && billShopName.trim()) {
        setSaveHeaderAsDefault(false);
        fetchShopContext().catch(() => {});
      }

      const printableOrder = {
        ...result,
        id: result.order_id,
        source: 'COUNTER',
        customer_name: savedName,
        customer_phone: savedPhone,
        order_items: snapshotLines,
      };

      setCompletedReceipt(printableOrder);
      setMobileBillOpen(false);
      resetBill();
      toast.success(
        `Bill ${result.bill_number || ''} saved · Token ${formatToken(result.token_number)}`
      );
    } catch (err) {
      toast.error(err.message || 'Could not generate bill.');
      if (err.refreshMenu) {
        await loadCatalog();
      }
    } finally {
      submitGuardRef.current = false;
      setSubmitting(false);
    }
  };

  const handlePrintReceipt = () => {
    if (!completedReceipt) return;
    document.body.classList.add('printing-receipt');
    const cleanup = () => {
      document.body.classList.remove('printing-receipt');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    window.setTimeout(cleanup, 1500);
  };

  const billProps = {
    billItems,
    currency,
    subtotal,
    discountInput,
    onDiscountChange: setDiscountInput,
    discountAmount,
    discountError,
    total,
    isAdmin,
    billShopName,
    billShopAddress,
    billShopPhone,
    billGstNumber,
    saveHeaderAsDefault,
    onBillShopNameChange: setBillShopName,
    onBillShopAddressChange: setBillShopAddress,
    onBillShopPhoneChange: setBillShopPhone,
    onBillGstNumberChange: setBillGstNumber,
    onSaveHeaderChange: setSaveHeaderAsDefault,
    customerName,
    customerPhone,
    onCustomerNameChange: setCustomerName,
    onCustomerPhoneChange: setCustomerPhone,
    paymentStatus,
    paymentMethod,
    onPaymentStatusChange: setPaymentStatus,
    onPaymentMethodChange: setPaymentMethod,
    paymentQrUrl,
    markCompleted,
    onMarkCompletedChange: setMarkCompleted,
    onIncrement: handleIncrement,
    onDecrement: handleDecrement,
    onRemove: handleRemove,
    onClear: resetBill,
    onSubmit: handleSubmitBill,
    submitting,
  };

  return (
    <div className="pb-16 lg:pb-0">
      <PageHeader
        title="Quick Billing"
        description="Fast walk-in counter billing sharing the same token queue as QR orders."
        actions={
          <Button
            variant="secondary"
            size="sm"
            onClick={loadCatalog}
            disabled={loading}
          >
            <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} />
            Refresh
          </Button>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Catalog Grid */}
        <Card className="lg:col-span-7 xl:col-span-8">
          <CardHeader className="space-y-3">
            <div className="relative">
              <Input
                leftIcon={Search}
                placeholder="Search products…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Search products"
                className="pr-10"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Clear search"
                  className="absolute right-0 top-0 h-11 w-11 inline-flex items-center justify-center text-slate-400 hover:text-slate-700"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            {!loading && categories.length > 0 && (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                <button
                  type="button"
                  onClick={() => setCategoryFilter('ALL')}
                  className={cn(
                    'h-8 px-3 rounded-full text-xs font-medium whitespace-nowrap border transition-colors shrink-0',
                    categoryFilter === 'ALL'
                      ? 'bg-brand-700 text-white border-brand-700'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  )}
                >
                  All
                </button>
                {categories.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategoryFilter(cat.id)}
                    className={cn(
                      'h-8 px-3 rounded-full text-xs font-medium whitespace-nowrap border transition-colors shrink-0',
                      categoryFilter === cat.id
                        ? 'bg-brand-700 text-white border-brand-700'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    )}
                  >
                    {cat.name}
                  </button>
                ))}
              </div>
            )}
          </CardHeader>

          <CardContent>
            {loading ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <Skeleton key={n} className="h-24 w-full rounded-xl" />
                ))}
              </div>
            ) : error ? (
              <EmptyState
                icon={AlertCircle}
                title="Could not load catalog"
                description={error}
                action={
                  <Button variant="secondary" size="sm" onClick={loadCatalog}>
                    Try Again
                  </Button>
                }
              />
            ) : filteredItems.length === 0 ? (
              <EmptyState
                icon={ReceiptText}
                title="No matching products"
                description="Add products in Inventory or adjust your search."
              />
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-2.5">
                {filteredItems.map((item) => {
                  const qty = billQtyMap.get(item.id) || 0;
                  const unavailable = !item.in_stock;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      disabled={unavailable}
                      onClick={() => handleAddItem(item)}
                      className={cn(
                        'relative text-left p-3 rounded-xl border transition-colors min-h-[96px] flex flex-col justify-between',
                        unavailable
                          ? 'bg-slate-50 border-slate-200 opacity-55 cursor-not-allowed'
                          : qty > 0
                            ? 'bg-brand-50 border-brand-300 hover:bg-brand-100/70 active:bg-brand-100'
                            : 'bg-white border-slate-200 hover:border-brand-300 hover:bg-slate-50 active:bg-slate-100'
                      )}
                    >
                      {qty > 0 && (
                        <span className="absolute top-2 right-2 h-6 min-w-[24px] px-1.5 rounded-full bg-brand-700 text-white text-xs font-bold flex items-center justify-center tabular-nums">
                          {qty}
                        </span>
                      )}
                      <div className="text-2xl leading-none select-none">
                        {item.icon || '🍽️'}
                      </div>
                      <div className="mt-2 min-w-0 w-full">
                        <div className="text-xs sm:text-sm font-semibold text-slate-900 truncate">
                          {item.name}
                        </div>
                        <div className="flex items-center justify-between gap-1 mt-0.5">
                          <span className="text-xs font-medium text-slate-600 tabular-nums">
                            {formatCurrency(item.selling_price, currency)}
                          </span>
                          {unavailable && (
                            <span className="text-[10px] font-medium text-rose-600">
                              Out
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Desktop Sticky Bill Panel */}
        <Card className="hidden lg:block lg:col-span-5 xl:col-span-4 lg:sticky lg:top-20">
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Current Bill</CardTitle>
            {billCount > 0 && (
              <Badge tone="primary">{billCount} items</Badge>
            )}
          </CardHeader>
          <CardContent>
            <BillFormBody {...billProps} />
          </CardContent>
        </Card>
      </div>

      {/* Mobile / Tablet Sticky Bill Trigger */}
      {billCount > 0 && (
        <div className="lg:hidden fixed bottom-[calc(4rem+env(safe-area-inset-bottom))] md:bottom-0 inset-x-0 z-30 p-3 pointer-events-none no-print">
          <div className="max-w-3xl mx-auto pointer-events-auto">
            <button
              type="button"
              onClick={() => setMobileBillOpen(true)}
              className="w-full h-14 rounded-xl bg-brand-700 hover:bg-brand-800 text-white px-4 flex items-center justify-between gap-3 shadow-lg"
            >
              <span className="text-sm font-medium tabular-nums">
                {billCount} {billCount === 1 ? 'item' : 'items'} ·{' '}
                <strong>{formatCurrency(total, currency)}</strong>
              </span>
              <span className="text-sm font-semibold">Review Bill →</span>
            </button>
          </div>
        </div>
      )}

      {/* Mobile / Tablet Bill Drawer */}
      <Modal
        open={mobileBillOpen}
        onClose={() => !submitting && setMobileBillOpen(false)}
        title={`Current Bill (${billCount})`}
        description="Complete payment or mark unpaid to generate token."
      >
        <BillFormBody {...billProps} />
      </Modal>

      {/* Post-Billing Token & Print Modal */}
      <Modal
        open={Boolean(completedReceipt)}
        onClose={() => setCompletedReceipt(null)}
        title="Counter Bill Created"
        size="sm"
        footer={
          <div className="w-full flex flex-col sm:flex-row gap-2">
            <Button
              variant="secondary"
              size="sm"
              fullWidth
              onClick={handlePrintReceipt}
            >
              <Printer className="h-4 w-4" />
              Print Bill
            </Button>
            <Button
              variant="primary"
              size="sm"
              fullWidth
              onClick={() => setCompletedReceipt(null)}
            >
              New Bill
            </Button>
          </div>
        }
      >
        {completedReceipt && (
          <div className="text-center space-y-3 py-2">
            <div className="h-11 w-11 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center mx-auto">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <div>
              {completedReceipt.bill_number && (
                <div className="mb-1.5">
                  <code className="text-xs font-bold bg-slate-100 border border-slate-200 text-slate-800 px-2.5 py-1 rounded-md tabular-nums">
                    BILL NO: {completedReceipt.bill_number}
                  </code>
                </div>
              )}
              <div className="text-xs font-medium uppercase tracking-wider text-slate-500">
                Token Number
              </div>
              <div className="text-5xl font-bold text-slate-900 tabular-nums mt-0.5">
                {formatToken(completedReceipt.token_number)}
              </div>
            </div>
            <div className="flex items-center justify-center gap-2 flex-wrap">
              <Badge
                tone={
                  completedReceipt.payment_status === PAYMENT_STATUS.PAID
                    ? 'paid'
                    : 'unpaid'
                }
              >
                {completedReceipt.payment_status === PAYMENT_STATUS.PAID
                  ? `Paid (${completedReceipt.payment_method})`
                  : 'Unpaid'}
              </Badge>
              <Badge tone="neutral">{completedReceipt.order_status}</Badge>
            </div>
            <div className="text-lg font-semibold text-slate-900 tabular-nums">
              {formatCurrency(completedReceipt.total_amount, currency)}
            </div>
            <Link
              to={ROUTES.ADMIN.ORDERS}
              onClick={() => setCompletedReceipt(null)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-brand-700 hover:underline pt-1"
            >
              <ClipboardList className="h-3.5 w-3.5" />
              View in Live Orders Queue
            </Link>
          </div>
        )}
      </Modal>

      <PrintableReceipt
        order={completedReceipt}
        shopName={shopName}
        shopAddress={shopContext?.shop_address}
        shopPhone={shopContext?.shop_phone}
        gstNumber={shopContext?.gst_number}
        billFooter={shopContext?.bill_footer}
        currency={currency}
        timezone={timezone}
      />
    </div>
  );
}
