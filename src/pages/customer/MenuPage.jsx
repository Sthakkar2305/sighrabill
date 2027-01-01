import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useOutletContext, useParams } from 'react-router-dom';
import {
  Search,
  X,
  UtensilsCrossed,
  ShoppingBag,
  AlertCircle,
  RefreshCw,
  Clock,
  QrCode,
  Camera,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  Input,
  Button,
  EmptyState,
  Skeleton,
} from '../../components/ui';
import { CustomerMenuItemCard } from '../../components/customer/CustomerMenuItemCard';
import { CartDrawer } from '../../components/customer/CartDrawer';
import { QrScannerModal } from '../../components/customer/QrScannerModal';
import { fetchPublicMenu } from '../../lib/publicMenu';
import { placePublicOrder, saveOrderReceipt } from '../../lib/orders';
import {
  useCartStore,
  selectActiveCartItems,
  selectCartSummary,
} from '../../store/useCartStore';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { env } from '../../config/env';
import { ROUTES } from '../../config/constants';
import { formatCurrency } from '../../utils/format';
import { cn } from '../../utils/cn';

export default function MenuPage() {
  const navigate = useNavigate();
  const { shopSlug: routeShopSlug } = useParams();
  // Only fall back to env.shopSlug when configured explicitly to a specific non-default store.
  // In multi-shop mode, bare `/` or `/order` never leaks the default store's items.
  const singleShopOverride =
    env.shopSlug && env.shopSlug !== 'default' ? env.shopSlug : '';
  const activeShopSlug = (routeShopSlug || singleShopOverride)
    .trim()
    .toLowerCase();
  const outletContext = useOutletContext() || {};
  const setShop = outletContext.setShop;
  const isOnline = useOnlineStatus();

  const [shopData, setShopData] = useState(null);
  const [categories, setCategories] = useState([]);
  const [menuItems, setMenuItems] = useState([]);
  const [loading, setLoading] = useState(Boolean(activeShopSlug));
  const [error, setError] = useState('');
  const [notFound, setNotFound] = useState(false);

  const [search, setSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState('ALL');
  const [cartOpen, setCartOpen] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const submitGuardRef = useRef(false);

  const setActiveShopSlug = useCartStore((s) => s.setActiveShopSlug);
  const cartItems = useCartStore(selectActiveCartItems);
  const addItem = useCartStore((s) => s.addItem);
  const incrementItem = useCartStore((s) => s.incrementItem);
  const decrementItem = useCartStore((s) => s.decrementItem);
  const clearCart = useCartStore((s) => s.clearCart);
  const reconcileWithMenu = useCartStore((s) => s.reconcileWithMenu);
  const ensureIdempotencyKey = useCartStore((s) => s.ensureIdempotencyKey);

  useEffect(() => {
    setShopData(null);
    setShop?.(null);
    setCategories([]);
    setMenuItems([]);
    setError('');
    setNotFound(false);
    setActiveCategory('ALL');
    setSearch('');
    setCartOpen(false);
    if (activeShopSlug) {
      setActiveShopSlug(activeShopSlug);
    }
  }, [activeShopSlug, setActiveShopSlug, setShop]);

  const loadMenu = useCallback(async () => {
    if (!activeShopSlug) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    setNotFound(false);
    try {
      const data = await fetchPublicMenu(activeShopSlug);
      setShopData(data.shop);
      setShop?.(data.shop);
      setCategories(data.categories);
      setMenuItems(data.items);

      const changes = reconcileWithMenu(data.items, activeShopSlug);
      if (changes.removed > 0) {
        toast(`${changes.removed} item(s) removed from cart.`);
      }
      if (changes.markedUnavailable > 0) {
        toast.error(`${changes.markedUnavailable} item(s) sold out.`);
      }
      if (changes.priceUpdated > 0) {
        toast('Cart prices updated.');
      }
    } catch (err) {
      setShopData(null);
      setShop?.(null);
      setCategories([]);
      setMenuItems([]);
      if (err?.status === 404) {
        setNotFound(true);
        setError('Store not found.');
      } else {
        setError('Unable to load menu right now.');
      }
    } finally {
      setLoading(false);
    }
  }, [activeShopSlug, reconcileWithMenu, setShop]);

  useEffect(() => {
    loadMenu();
  }, [loadMenu]);

  const currency = shopData?.currency || env.defaultCurrency;
  const shopOpen = shopData ? Boolean(shopData.opening_status) : false;

  const qtyByItemId = useMemo(() => {
    const map = new Map();
    for (const entry of cartItems) {
      map.set(entry.itemId, entry.quantity);
    }
    return map;
  }, [cartItems]);

  const categoryCounts = useMemo(() => {
    const counts = new Map();
    for (const item of menuItems) {
      counts.set(item.category_id, (counts.get(item.category_id) || 0) + 1);
    }
    return counts;
  }, [menuItems]);

  const categoryNameMap = useMemo(() => {
    const map = new Map();
    for (const cat of categories) map.set(cat.id, cat.name);
    return map;
  }, [categories]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return menuItems.filter((item) => {
      if (activeCategory !== 'ALL' && item.category_id !== activeCategory) {
        return false;
      }
      if (!q) return true;
      const catName = (categoryNameMap.get(item.category_id) || '').toLowerCase();
      return item.name.toLowerCase().includes(q) || catName.includes(q);
    });
  }, [menuItems, activeCategory, search, categoryNameMap]);

  const groupedSections = useMemo(() => {
    const q = search.trim();
    if (activeCategory !== 'ALL' || q) return null;

    return categories
      .map((cat) => ({
        id: cat.id,
        name: cat.name,
        items: menuItems.filter((item) => item.category_id === cat.id),
      }))
      .filter((section) => section.items.length > 0);
  }, [activeCategory, search, categories, menuItems]);

  const cartSummary = useMemo(
    () => selectCartSummary(cartItems),
    [cartItems]
  );

  const handlePlaceOrder = async ({ customerName, customerPhone }) => {
    if (submitGuardRef.current) return;
    if (!isOnline) {
      toast.error('Please connect to the internet to place your order.');
      return;
    }
    if (!shopOpen) {
      toast.error('Closed right now.');
      return;
    }
    if (cartItems.length === 0) return;

    const idempotencyKey = ensureIdempotencyKey();
    submitGuardRef.current = true;
    setSubmitting(true);

    try {
      const receipt = await placePublicOrder({
        shopSlug: activeShopSlug,
        items: cartItems,
        idempotencyKey,
        customerName,
        customerPhone,
      });

      const receiptWithSlug = { ...receipt, shop_slug: activeShopSlug };
      saveOrderReceipt(receiptWithSlug);
      clearCart();
      setCartOpen(false);
      toast.success(`Token #${receipt.token_number}`);
      navigate(ROUTES.trackOrder(receipt.order_id), {
        state: { orderReceipt: receiptWithSlug },
        replace: true,
      });
    } catch (err) {
      toast.error(err.message || 'Could not place order.');
      if (err.refreshMenu) {
        await loadMenu();
      }
    } finally {
      submitGuardRef.current = false;
      setSubmitting(false);
    }
  };

  if (!activeShopSlug) {
    return (
      <div className="pt-12 pb-6">
        <EmptyState
          icon={QrCode}
          title="Scan store QR code"
          description="Open a store's QR link to view its items and place an order."
          action={
            <Button size="lg" onClick={() => setScannerOpen(true)}>
              <Camera className="h-5 w-5" />
              Scan QR Code
            </Button>
          }
        />
        <QrScannerModal
          open={scannerOpen}
          onClose={() => setScannerOpen(false)}
          onScanSlug={(scannedSlug) => {
            setScannerOpen(false);
            navigate(ROUTES.shopMenu(scannedSlug));
          }}
        />
      </div>
    );
  }

  return (
    <div className="space-y-3.5">
      {shopData && !shopOpen && (
        <div
          role="status"
          className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 flex items-center gap-2 text-sm text-amber-900"
        >
          <Clock className="h-4 w-4 text-amber-700 shrink-0" />
          <span className="font-medium">Currently closed</span>
        </div>
      )}

      {/* Search Bar */}
      {!error && menuItems.length > 0 && (
        <div className="relative">
          <Input
            leftIcon={Search}
            placeholder="Search items…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search items"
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
      )}

      {/* Category Pills */}
      {!loading && !error && categories.length > 1 && (
        <div
          className="flex items-center gap-2 overflow-x-auto pb-0.5 -mx-3.5 px-3.5 sm:mx-0 sm:px-0"
          role="tablist"
          aria-label="Categories"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeCategory === 'ALL'}
            onClick={() => setActiveCategory('ALL')}
            className={cn(
              'h-9 px-3.5 rounded-full text-sm font-medium whitespace-nowrap border transition-colors shrink-0',
              activeCategory === 'ALL'
                ? 'bg-brand-700 text-white border-brand-700'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            )}
          >
            All
          </button>
          {categories.map((cat) => {
            const count = categoryCounts.get(cat.id) || 0;
            if (count === 0) return null;
            return (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={activeCategory === cat.id}
                onClick={() => setActiveCategory(cat.id)}
                className={cn(
                  'h-9 px-3.5 rounded-full text-sm font-medium whitespace-nowrap border transition-colors shrink-0',
                  activeCategory === cat.id
                    ? 'bg-brand-700 text-white border-brand-700'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                )}
              >
                {cat.name}
              </button>
            );
          })}
        </div>
      )}

      {/* Items */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <Skeleton key={n} className="h-[88px] w-full rounded-xl" />
          ))}
        </div>
      ) : error ? (
        <EmptyState
          icon={AlertCircle}
          title={error}
          description={
            notFound
              ? 'Please scan the store QR code again.'
              : undefined
          }
          action={
            !notFound ? (
              <Button variant="secondary" size="sm" onClick={loadMenu}>
                <RefreshCw className="h-4 w-4" />
                Retry
              </Button>
            ) : null
          }
        />
      ) : menuItems.length === 0 ? (
        <EmptyState
          icon={UtensilsCrossed}
          title="No items available"
        />
      ) : filteredItems.length === 0 ? (
        <EmptyState
          icon={Search}
          title="No matching items"
          action={
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setSearch('');
                setActiveCategory('ALL');
              }}
            >
              Show All
            </Button>
          }
        />
      ) : groupedSections ? (
        <div className="space-y-5">
          {groupedSections.map((section) => (
            <section
              key={section.id}
              aria-labelledby={groupedSections.length > 1 ? `cat-${section.id}` : undefined}
            >
              {groupedSections.length > 1 && (
                <h2
                  id={`cat-${section.id}`}
                  className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2"
                >
                  {section.name}
                </h2>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {section.items.map((item) => (
                  <CustomerMenuItemCard
                    key={item.id}
                    item={item}
                    quantity={qtyByItemId.get(item.id) || 0}
                    currency={currency}
                    shopOpen={shopOpen}
                    onAdd={addItem}
                    onIncrement={incrementItem}
                    onDecrement={decrementItem}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {filteredItems.map((item) => (
            <CustomerMenuItemCard
              key={item.id}
              item={item}
              quantity={qtyByItemId.get(item.id) || 0}
              currency={currency}
              shopOpen={shopOpen}
              onAdd={addItem}
              onIncrement={incrementItem}
              onDecrement={decrementItem}
            />
          ))}
        </div>
      )}

      {/* Sticky Bottom Cart Bar */}
      {cartSummary.count > 0 && (
        <div className="fixed bottom-0 inset-x-0 z-30 p-3 safe-bottom pointer-events-none">
          <div className="max-w-3xl mx-auto pointer-events-auto">
            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className="w-full h-14 rounded-xl bg-brand-700 hover:bg-brand-800 active:bg-brand-900 text-white px-4 flex items-center justify-between gap-3 shadow-lg transition-colors"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="h-8 w-8 rounded-lg bg-white/15 flex items-center justify-center shrink-0">
                  <ShoppingBag className="h-4 w-4" />
                </div>
                <span className="text-sm sm:text-base font-semibold tabular-nums truncate">
                  {cartSummary.count} {cartSummary.count === 1 ? 'item' : 'items'} ·{' '}
                  {formatCurrency(cartSummary.subtotal, currency)}
                </span>
              </div>
              <span className="text-sm font-semibold whitespace-nowrap">
                View Cart →
              </span>
            </button>
          </div>
        </div>
      )}

      <CartDrawer
        open={cartOpen}
        onClose={() => setCartOpen(false)}
        currency={currency}
        shopOpen={shopOpen}
        isOnline={isOnline}
        submitting={submitting}
        onPlaceOrder={handlePlaceOrder}
      />
    </div>
  );
}
