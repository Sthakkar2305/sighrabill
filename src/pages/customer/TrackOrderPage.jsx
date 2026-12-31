import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useOutletContext, useParams } from 'react-router-dom';
import {
  CheckCircle2,
  ChefHat,
  BellRing,
  Clock,
  XCircle,
  RefreshCw,
  AlertCircle,
  Info,
  Wifi,
  Smartphone,
} from 'lucide-react';
import {
  Card,
  CardContent,
  Badge,
  Button,
  EmptyState,
  Skeleton,
} from '../../components/ui';
import { fetchPublicOrderTracking } from '../../lib/tracking';
import { readOrderReceipt } from '../../lib/orders';
import { env } from '../../config/env';
import {
  ORDER_STATUS,
  PAYMENT_STATUS,
  ROUTES,
} from '../../config/constants';
import { formatCurrency, formatDateTime, formatToken } from '../../utils/format';
import { cn } from '../../utils/cn';

const PROGRESS_STEPS = [
  { id: ORDER_STATUS.PENDING, label: 'Received', icon: Clock },
  { id: ORDER_STATUS.PREPARING, label: 'Preparing', icon: ChefHat },
  { id: ORDER_STATUS.READY, label: 'Ready', icon: BellRing },
  { id: ORDER_STATUS.COMPLETED, label: 'Completed', icon: CheckCircle2 },
];

const STATUS_DISPLAY = {
  [ORDER_STATUS.PENDING]: {
    label: 'Pending',
    message: 'Order received.',
    tone: 'pending',
    stepIndex: 0,
  },
  [ORDER_STATUS.PREPARING]: {
    label: 'Preparing',
    message: 'Preparing your order.',
    tone: 'preparing',
    stepIndex: 1,
  },
  [ORDER_STATUS.READY]: {
    label: 'Ready',
    message: 'Ready for pickup.',
    tone: 'ready',
    stepIndex: 2,
  },
  [ORDER_STATUS.COMPLETED]: {
    label: 'Completed',
    message: 'Order completed.',
    tone: 'completed',
    stepIndex: 3,
  },
  [ORDER_STATUS.CANCELLED]: {
    label: 'Cancelled',
    message: 'This order was cancelled. Please contact the counter.',
    tone: 'cancelled',
    stepIndex: -1,
  },
};

export default function TrackOrderPage() {
  const { orderId } = useParams();
  const location = useLocation();
  const outletContext = useOutletContext() || {};
  const setShopSlug = outletContext.setShopSlug;

  const initialReceipt =
    location.state?.orderReceipt?.order_id === orderId
      ? location.state.orderReceipt
      : readOrderReceipt(orderId);

  const [order, setOrder] = useState(initialReceipt || null);
  const [loading, setLoading] = useState(!initialReceipt);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [notFound, setNotFound] = useState(false);
  const [liveState, setLiveState] = useState('LIVE');
  const [qrBroken, setQrBroken] = useState(false);

  const menuBackPath = order?.shop_slug
    ? ROUTES.shopMenu(order.shop_slug)
    : ROUTES.HOME;

  useEffect(() => {
    setShopSlug?.(order?.shop_slug || '');
  }, [order?.shop_slug, setShopSlug]);

  const loadOrder = useCallback(
    async ({ silent = false } = {}) => {
      if (!orderId) return;
      if (!silent) {
        if (order) setRefreshing(true);
        else setLoading(true);
      }
      setError('');
      try {
        const data = await fetchPublicOrderTracking(orderId);
        if (!data) {
          setNotFound(true);
          setOrder(null);
          return;
        }
        setNotFound(false);
        setOrder(data);
        setLiveState('LIVE');
        setQrBroken(false);
      } catch (err) {
        if (silent) {
          setLiveState('POLLING');
        } else {
          setError(err.message || 'Could not load order status.');
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [orderId]
  );

  useEffect(() => {
    loadOrder();
  }, [loadOrder]);

  const isTerminal =
    order?.order_status === ORDER_STATUS.COMPLETED ||
    order?.order_status === ORDER_STATUS.CANCELLED;

  // Visibility-aware 5s live tracking (pauses when hidden, stops on Completed/Cancelled)
  useEffect(() => {
    if (!orderId || notFound || isTerminal) {
      if (isTerminal) setLiveState('DONE');
      return undefined;
    }

    const pollTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadOrder({ silent: true });
      }
    }, 5000);

    return () => {
      window.clearInterval(pollTimer);
    };
  }, [orderId, notFound, isTerminal, loadOrder]);

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-56 w-full rounded-xl" />
        <Skeleton className="h-32 w-full rounded-xl" />
      </div>
    );
  }

  if (notFound) {
    return (
      <Card>
        <CardContent>
          <EmptyState
            icon={AlertCircle}
            title="Order not found"
            description="Check your tracking link or show your order confirmation at the counter."
            action={
              <Link to={menuBackPath}>
                <Button size="sm">{order?.shop_slug ? 'Back to Menu' : 'Home'}</Button>
              </Link>
            }
          />
        </CardContent>
      </Card>
    );
  }

  if (error && !order) {
    return (
      <Card>
        <CardContent>
          <EmptyState
            icon={AlertCircle}
            title="Unable to load order"
            description={error}
            action={
              <Button variant="secondary" size="sm" onClick={() => loadOrder()}>
                <RefreshCw className="h-4 w-4" />
                Try Again
              </Button>
            }
          />
        </CardContent>
      </Card>
    );
  }

  if (!order) {
    return (
      <Card>
        <CardContent>
          <EmptyState
            icon={Clock}
            title="Order unavailable"
            description="Please check your link or ask at the counter."
            action={
              <Link to={menuBackPath}>
                <Button size="sm">{order?.shop_slug ? 'Back to Menu' : 'Home'}</Button>
              </Link>
            }
          />
        </CardContent>
      </Card>
    );
  }

  const display =
    STATUS_DISPLAY[order.order_status] || STATUS_DISPLAY[ORDER_STATUS.PENDING];
  const isCancelled = order.order_status === ORDER_STATUS.CANCELLED;
  const isPaid = order.payment_status === PAYMENT_STATUS.PAID;
  const items = Array.isArray(order.items) ? order.items : [];
  const totalQty = items.reduce((sum, line) => sum + (line.quantity || 0), 0);
  const currency = order.currency || env.defaultCurrency;
  const timezone = order.timezone || env.defaultTimezone;
  const showPaymentQr =
    !isPaid && !isCancelled && order.payment_qr_url && !qrBroken;

  return (
    <div className="space-y-4">
      {/* Main Token Card */}
      <Card>
        <CardContent className="p-6 text-center">
          <div className="flex items-center justify-between gap-2 mb-3">
            <span className="text-xs font-semibold text-slate-600 truncate">
              {order.shop_name || 'Order'}
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              {!isTerminal && (
                <Badge tone={liveState === 'LIVE' ? 'ready' : 'neutral'} dot>
                  <Wifi className="h-3 w-3" />
                  {liveState === 'LIVE' ? 'Live' : 'Auto-sync'}
                </Badge>
              )}
              <button
                type="button"
                onClick={() => loadOrder()}
                disabled={refreshing}
                aria-label="Refresh status"
                className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-slate-500 hover:bg-slate-100"
              >
                <RefreshCw
                  className={cn('h-4 w-4', refreshing && 'animate-spin')}
                />
              </button>
            </div>
          </div>

          <p className="text-xs font-medium uppercase tracking-widest text-slate-500">
            Token
          </p>
          <div
            className={cn(
              'text-6xl font-bold tracking-tight tabular-nums mt-1',
              isCancelled
                ? 'text-slate-400 line-through'
                : order.order_status === ORDER_STATUS.READY
                  ? 'text-emerald-700'
                  : 'text-brand-700'
            )}
          >
            {formatToken(order.token_number)}
          </div>

          <div className="mt-3.5 flex items-center justify-center gap-2 flex-wrap">
            <Badge tone={display.tone} dot>
              {display.label}
            </Badge>
            <Badge tone={isPaid ? 'paid' : 'unpaid'}>
              {isPaid ? 'Paid' : 'Unpaid'}
            </Badge>
          </div>

          <p className="text-base font-medium text-slate-900 mt-3">
            {display.message}
          </p>
          {order.bill_number && (
            <div className="mt-2">
              <code className="text-[11px] font-semibold bg-slate-100 border border-slate-200 text-slate-700 px-2 py-0.5 rounded tabular-nums">
                Bill No: {order.bill_number}
              </code>
            </div>
          )}
          <p className="text-xs text-slate-500 mt-1">
            Placed {formatDateTime(order.created_at, timezone)}
          </p>

          {/* Status Step Progress */}
          {!isCancelled ? (
            <div
              className="mt-6 grid grid-cols-4 gap-1.5"
              aria-label="Order progress"
            >
              {PROGRESS_STEPS.map((step, idx) => {
                const Icon = step.icon;
                const reached = idx <= display.stepIndex;
                const active = idx === display.stepIndex;
                return (
                  <div key={step.id} className="flex flex-col items-center gap-1.5">
                    <div
                      className={cn(
                        'h-9 w-9 rounded-full flex items-center justify-center border transition-colors',
                        active
                          ? 'bg-brand-700 border-brand-700 text-white'
                          : reached
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                            : 'bg-slate-50 border-slate-200 text-slate-400'
                      )}
                    >
                      <Icon className="h-4 w-4" />
                    </div>
                    <span
                      className={cn(
                        'text-[11px] font-medium',
                        reached ? 'text-slate-900' : 'text-slate-400'
                      )}
                    >
                      {step.label}
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="mt-5 rounded-lg bg-rose-50 border border-rose-200 p-3 flex items-center justify-center gap-2 text-xs text-rose-800">
              <XCircle className="h-4 w-4 shrink-0" />
              Please speak with the shop counter if you have questions.
            </div>
          )}
        </CardContent>
      </Card>

      {/* Order Summary Card */}
      <Card>
        <CardContent className="p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              Order Summary
            </h2>
            {totalQty > 0 && (
              <span className="text-xs text-slate-500 tabular-nums">
                {totalQty} {totalQty === 1 ? 'item' : 'items'}
              </span>
            )}
          </div>

          {items.length > 0 && (
            <ul className="divide-y divide-slate-100 text-sm">
              {items.map((line, idx) => (
                <li
                  key={`${line.item_name}-${idx}`}
                  className="py-2 flex items-center justify-between gap-2"
                >
                  <span className="text-slate-700 truncate">
                    <span className="font-semibold text-slate-900 tabular-nums mr-1.5">
                      {line.quantity}×
                    </span>
                    {line.item_name}
                  </span>
                  <span className="tabular-nums font-medium text-slate-900 shrink-0">
                    {formatCurrency(line.line_total, currency)}
                  </span>
                </li>
              ))}
            </ul>
          )}

          <div className="pt-2.5 border-t border-slate-100 space-y-1 text-sm">
            {Number(order.discount) > 0 && (
              <div className="flex justify-between text-slate-600">
                <span>Discount</span>
                <span className="tabular-nums">
                  -{formatCurrency(order.discount, currency)}
                </span>
              </div>
            )}
            <div className="flex justify-between font-bold text-slate-900 text-base">
              <span>Total Amount</span>
              <span className="tabular-nums">
                {formatCurrency(order.total_amount, currency)}
              </span>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Shop Payment QR Card (only when Unpaid & not Cancelled) */}
      {!isPaid && !isCancelled && (
        <Card>
          <CardContent className="p-4 sm:p-5 text-center space-y-3">
            <div className="flex items-center justify-center gap-2 text-sm font-semibold text-slate-900">
              <Smartphone className="h-4 w-4 text-brand-700" />
              Payment Options
            </div>

            {showPaymentQr && (
              <div className="inline-block bg-white p-3 rounded-xl border border-slate-200 shadow-card">
                <img
                  src={order.payment_qr_url}
                  alt="Shop UPI payment QR code"
                  onError={() => setQrBroken(true)}
                  className="w-48 h-48 object-contain"
                />
              </div>
            )}

            <p className="text-sm font-medium text-slate-800">
              Pay via UPI QR or Cash at the counter when collecting your order.
            </p>

            <div className="rounded-lg bg-amber-50 border border-amber-200 p-3 flex items-start gap-2 text-left text-xs text-amber-900 leading-relaxed">
              <Info className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
              <span>
                Payment is confirmed at the counter after you pay via UPI QR or Cash.
              </span>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
