import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ClipboardList,
  Bell,
  BellOff,
  RefreshCw,
  AlertCircle,
  Wifi,
  Search,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  PageHeader,
  Card,
  CardContent,
  EmptyState,
  Button,
  Badge,
  Input,
  Skeleton,
  Modal,
} from '../../components/ui';
import { OrderCard } from '../../components/orders/OrderCard';
import { OrderDetailsModal } from '../../components/orders/OrderDetailsModal';
import { PrintableReceipt } from '../../components/orders/PrintableReceipt';
import {
  fetchOrdersPage,
  transitionOrderStatus,
  saveOrderPayment,
  processItemReturn,
} from '../../lib/adminOrders';
import {
  getAlertsPreference,
  setAlertsPreference,
  playNewOrderChime,
  requestBrowserNotificationPermission,
  showNewOrderNotification,
} from '../../utils/alerts';
import { useAuthStore } from '../../store/useAuthStore';
import { ORDER_STATUS, ORDERS_PAGE_SIZE } from '../../config/constants';
import { formatCurrency, formatToken } from '../../utils/format';
import { cn } from '../../utils/cn';

const STATUS_TABS = [
  { id: 'UNPAID', label: 'Unpaid' },
  { id: 'PAID', label: 'Paid' },
  { id: ORDER_STATUS.CANCELLED, label: 'Cancelled' },
  { id: 'ALL', label: 'All Bills' },
];

function matchesTab(order, tab) {
  if (tab === 'ALL') return true;
  if (tab === 'UNPAID') {
    return order.order_status !== ORDER_STATUS.CANCELLED && order.payment_status !== 'PAID';
  }
  if (tab === 'PAID') {
    return order.order_status !== ORDER_STATUS.CANCELLED && order.payment_status === 'PAID';
  }
  return order.order_status === tab;
}

export default function OrdersPage() {
  const shopContext = useAuthStore((s) => s.shopContext);
  const isAdmin = useAuthStore((s) => s.isAdminRole());
  const shopId = shopContext?.shop_id;
  const shopName = shopContext?.shop_name;
  const currency = shopContext?.currency || 'INR';
  const timezone = shopContext?.timezone;

  const [statusTab, setStatusTab] = useState('UNPAID');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [orders, setOrders] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');

  const [realtimeStatus, setRealtimeStatus] = useState('CONNECTING');
  const [alertsEnabled, setAlertsEnabled] = useState(() => getAlertsPreference());

  const [busyIds, setBusyIds] = useState(() => new Set());
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [focusPayment, setFocusPayment] = useState(false);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [printOrder, setPrintOrder] = useState(null);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedSearch(searchInput.trim()), 250);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  // Refs avoid stale closures inside live polling callbacks
  const tabRef = useRef(statusTab);
  const searchRef = useRef(debouncedSearch);
  const alertsRef = useRef(alertsEnabled);
  const seenOrderIdsRef = useRef(new Set());
  const seededOnceRef = useRef(false);
  tabRef.current = statusTab;
  searchRef.current = debouncedSearch;
  alertsRef.current = alertsEnabled;

  const loadOrders = useCallback(
    async (
      targetTab = statusTab,
      targetPage = 0,
      append = false,
      silent = false,
      targetSearch = searchRef.current
    ) => {
      if (!shopId) return;
      if (append) {
        setLoadingMore(true);
      } else if (!silent) {
        setLoading(true);
        setError('');
      }
      try {
        const res = await fetchOrdersPage({
          statusFilter: targetTab,
          search: targetSearch,
          page: targetPage,
          pageSize: ORDERS_PAGE_SIZE,
        });

        // Alert on newly arrived orders during background live sync
        if (silent && seededOnceRef.current) {
          for (const row of res.orders) {
            if (!seenOrderIdsRef.current.has(row.id) && row.order_status === ORDER_STATUS.PENDING) {
              if (alertsRef.current) {
                playNewOrderChime();
                showNewOrderNotification({
                  tokenNumber: row.token_number,
                  totalFormatted: formatCurrency(row.total_amount, currency),
                  source: row.source,
                });
              }
              toast.success(`New order ${formatToken(row.token_number)} arrived`);
            }
          }
        }
        for (const row of res.orders) seenOrderIdsRef.current.add(row.id);
        seededOnceRef.current = true;

        setOrders((prev) => {
          if (!append) return res.orders;
          const seen = new Set(prev.map((o) => o.id));
          return [...prev, ...res.orders.filter((o) => !seen.has(o.id))];
        });
        setTotalCount(res.totalCount);
        setPage(targetPage);
        setHasMore(res.hasMore);
        setRealtimeStatus('LIVE');
      } catch (err) {
        if (silent) {
          setRealtimeStatus('ERROR');
        } else if (!append) {
          setError(err.message || 'Could not load orders.');
        } else {
          toast.error(err.message || 'Failed to load more orders.');
        }
      } finally {
        if (!silent) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [shopId, statusTab, currency]
  );

  useEffect(() => {
    loadOrders(statusTab, 0, false, false, debouncedSearch);
  }, [statusTab, debouncedSearch, loadOrders]);

  // Visibility-aware 5s live sync (pauses when tab hidden to keep Neon compute minimal)
  useEffect(() => {
    if (!shopId) return undefined;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadOrders(tabRef.current, 0, false, true, searchRef.current);
      }
    }, 5000);
    return () => window.clearInterval(timer);
  }, [shopId, loadOrders]);

  const setOrderBusy = (orderId, isBusy) => {
    setBusyIds((prev) => {
      const next = new Set(prev);
      if (isBusy) next.add(orderId);
      else next.delete(orderId);
      return next;
    });
  };

  const handleToggleAlerts = async () => {
    if (alertsEnabled) {
      setAlertsEnabled(false);
      setAlertsPreference(false);
      toast('Order alerts muted');
      return;
    }
    const perm = await requestBrowserNotificationPermission();
    setAlertsEnabled(true);
    setAlertsPreference(true);
    playNewOrderChime();
    if (perm === 'granted') {
      toast.success('Sound & browser notifications enabled');
    } else {
      toast.success('Sound alerts enabled');
    }
  };

  const handleAdvanceStatus = async (order, nextStatus) => {
    if (!shopId || busyIds.has(order.id)) return;
    setOrderBusy(order.id, true);
    try {
      const updated = await transitionOrderStatus({
        shopId,
        orderId: order.id,
        expectedStatus: order.order_status,
        newStatus: nextStatus,
      });

      setOrders((prev) =>
        prev
          .map((o) => (o.id === order.id ? { ...o, ...updated } : o))
          .filter((o) => matchesTab(o, statusTab))
      );
      if (!matchesTab({ ...order, ...updated }, statusTab)) {
        setTotalCount((c) => Math.max(0, c - 1));
      }
      setCancelTarget(null);
      toast.success(
        `Token ${formatToken(order.token_number)} → ${updated.order_status}`
      );
    } catch (err) {
      toast.error(err.message || 'Could not update order status.');
      if (err.conflict) {
        await loadOrders(statusTab, 0, false);
      }
    } finally {
      setOrderBusy(order.id, false);
    }
  };

  const handleRecordPayment = async (order, paymentStatus, paymentMethod) => {
    if (!shopId || busyIds.has(order.id)) return;
    setOrderBusy(order.id, true);
    try {
      const updated = await saveOrderPayment({
        shopId,
        orderId: order.id,
        paymentStatus,
        paymentMethod,
      });

      setOrders((prev) =>
        prev
          .map((o) => (o.id === order.id ? { ...o, ...updated } : o))
          .filter((o) => matchesTab(o, statusTab))
      );
      if (!matchesTab({ ...order, ...updated }, statusTab)) {
        setTotalCount((c) => Math.max(0, c - 1));
      }
      setSelectedOrder((prev) =>
        prev && prev.id === order.id ? { ...prev, ...updated } : prev
      );
      toast.success(
        paymentStatus === 'PAID'
          ? `Bill ${order.bill_number || formatToken(order.token_number)} marked Paid (${paymentMethod})`
          : `Bill ${order.bill_number || formatToken(order.token_number)} marked Unpaid`
      );
    } catch (err) {
      toast.error(err.message || 'Could not record payment.');
    } finally {
      setOrderBusy(order.id, false);
    }
  };

  const handleProcessReturn = async ({ order, orderItemId, quantity, reason }) => {
    try {
      const res = await processItemReturn({
        orderId: order.id,
        orderItemId,
        quantity,
        reason,
      });

      const applyPatch = (o) => {
        if (o.id !== order.id) return o;
        return {
          ...o,
          refunded_amount: res.new_refunded_amount,
          order_items: (o.order_items || []).map((line) =>
            line.id === orderItemId
              ? { ...line, returned_qty: res.new_returned_qty }
              : line
          ),
          order_returns: [res.return_record, ...(o.order_returns || [])],
        };
      };

      setOrders((prev) => prev.map(applyPatch));
      setSelectedOrder((prev) => (prev ? applyPatch(prev) : prev));
      toast.success(
        `Returned ${quantity}× ${res.return_record.item_name} (Refund ${formatCurrency(res.return_record.refund_amount, currency)})`
      );
    } catch (err) {
      toast.error(err.message || 'Could not process return.');
    }
  };

  const handlePrint = (order) => {
    setPrintOrder(order);
    window.setTimeout(() => {
      document.body.classList.add('printing-receipt');
      const cleanup = () => {
        document.body.classList.remove('printing-receipt');
        window.removeEventListener('afterprint', cleanup);
      };
      window.addEventListener('afterprint', cleanup);
      window.print();
      window.setTimeout(cleanup, 1500);
    }, 60);
  };

  return (
    <div>
      <PageHeader
        title="Bills & Orders"
        description="Tap Mark Paid after collecting money. Search by Bill No, item, or phone for returns."
        actions={
          <>
            <Badge
              tone={
                realtimeStatus === 'LIVE'
                  ? 'ready'
                  : realtimeStatus === 'ERROR'
                    ? 'cancelled'
                    : 'neutral'
              }
              dot
            >
              <Wifi className="h-3 w-3" />
              {realtimeStatus === 'LIVE'
                ? 'Live'
                : realtimeStatus === 'ERROR'
                  ? 'Reconnect'
                  : 'Syncing'}
            </Badge>
            <Button
              variant={alertsEnabled ? 'outline' : 'secondary'}
              size="sm"
              onClick={handleToggleAlerts}
            >
              {alertsEnabled ? (
                <Bell className="h-4 w-4" />
              ) : (
                <BellOff className="h-4 w-4" />
              )}
              {alertsEnabled ? 'Alerts On' : 'Alerts Off'}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => loadOrders(statusTab, 0, false)}
              disabled={loading}
            >
              <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} />
              Refresh
            </Button>
          </>
        }
      />

      <div className="mb-4 relative">
        <Input
          leftIcon={Search}
          placeholder="Search by Bill No (e.g. INV-0001), Token, Item name, Customer, or Phone…"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          aria-label="Search bills and orders"
          className="pr-10"
        />
        {searchInput && (
          <button
            type="button"
            onClick={() => setSearchInput('')}
            aria-label="Clear search"
            className="absolute right-0 top-0 h-11 w-11 inline-flex items-center justify-center text-slate-400 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <div
        className="flex items-center gap-1.5 overflow-x-auto pb-2 mb-5 -mx-4 px-4 sm:mx-0 sm:px-0"
        role="tablist"
        aria-label="Order status filter"
      >
        {STATUS_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={statusTab === tab.id}
            onClick={() => setStatusTab(tab.id)}
            className={cn(
              'h-9 px-3.5 rounded-lg text-sm font-medium whitespace-nowrap border transition-colors shrink-0 inline-flex items-center gap-1.5',
              statusTab === tab.id
                ? 'bg-brand-700 text-white border-brand-700'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            )}
          >
            {tab.label}
            {statusTab === tab.id && !loading && (
              <span className="text-[11px] px-1.5 py-0.2 rounded-full bg-white/20 tabular-nums">
                {totalCount}
              </span>
            )}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {[1, 2, 3].map((n) => (
            <Skeleton key={n} className="h-64 w-full rounded-xl" />
          ))}
        </div>
      ) : error ? (
        <Card>
          <CardContent>
            <EmptyState
              icon={AlertCircle}
              title="Could not load orders"
              description={error}
              action={
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => loadOrders(statusTab, 0, false)}
                >
                  <RefreshCw className="h-4 w-4" />
                  Try Again
                </Button>
              }
            />
          </CardContent>
        </Card>
      ) : orders.length === 0 ? (
        <Card>
          <CardContent>
            <EmptyState
              icon={ClipboardList}
              title={
                statusTab === 'UNPAID'
                  ? 'All caught up — no unpaid bills'
                  : 'No bills here'
              }
              description={
                statusTab === 'UNPAID'
                  ? 'New customer QR orders and unpaid counter bills appear here automatically.'
                  : 'Bills matching this filter will appear here.'
              }
            />
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {orders.map((order) => (
              <OrderCard
                key={order.id}
                order={order}
                currency={currency}
                timezone={timezone}
                busy={busyIds.has(order.id)}
                onMarkPaid={(target, method) =>
                  handleRecordPayment(target, 'PAID', method)
                }
                onCancel={(target) => setCancelTarget(target)}
                onViewDetails={(target) => {
                  setFocusPayment(false);
                  setSelectedOrder(target);
                }}
                onOpenPayment={(target) => {
                  setFocusPayment(true);
                  setSelectedOrder(target);
                }}
                onPrint={handlePrint}
              />
            ))}
          </div>

          {hasMore && (
            <div className="mt-5 flex justify-center">
              <Button
                variant="secondary"
                loading={loadingMore}
                onClick={() => loadOrders(statusTab, page + 1, true)}
              >
                Load More Orders ({orders.length} of {totalCount})
              </Button>
            </div>
          )}
        </>
      )}

      <OrderDetailsModal
        order={selectedOrder}
        open={Boolean(selectedOrder)}
        onClose={() => setSelectedOrder(null)}
        currency={currency}
        timezone={timezone}
        isAdmin={isAdmin}
        busy={selectedOrder ? busyIds.has(selectedOrder.id) : false}
        initialFocusPayment={focusPayment}
        onRecordPayment={handleRecordPayment}
        onProcessReturn={handleProcessReturn}
        onPrint={handlePrint}
      />

      <Modal
        open={Boolean(cancelTarget)}
        onClose={() =>
          cancelTarget && !busyIds.has(cancelTarget.id) && setCancelTarget(null)
        }
        title={`Cancel Order ${formatToken(cancelTarget?.token_number)}?`}
        description="Cancelled orders cannot be reopened or marked as paid."
        size="sm"
        footer={
          <>
            <Button
              variant="secondary"
              size="sm"
              disabled={cancelTarget ? busyIds.has(cancelTarget.id) : false}
              onClick={() => setCancelTarget(null)}
            >
              Keep Order
            </Button>
            <Button
              variant="danger"
              size="sm"
              loading={cancelTarget ? busyIds.has(cancelTarget.id) : false}
              onClick={() =>
                cancelTarget &&
                handleAdvanceStatus(cancelTarget, ORDER_STATUS.CANCELLED)
              }
            >
              Cancel Order
            </Button>
          </>
        }
      >
        <p className="text-sm text-slate-600">
          The customer tracking screen will show this order as cancelled.
        </p>
      </Modal>

      <PrintableReceipt
        order={printOrder}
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
