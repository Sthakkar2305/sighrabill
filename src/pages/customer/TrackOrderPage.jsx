import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useOutletContext, useParams } from 'react-router-dom';
import {
  CheckCircle2,
  XCircle,
  RefreshCw,
  AlertCircle,
  Info,
  Wifi,
  Smartphone,
  ExternalLink,
  Download,
  ZoomIn,
} from 'lucide-react';
import {
  Card,
  CardContent,
  Badge,
  Button,
  EmptyState,
  Skeleton,
  Modal,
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

function buildUpiPayUrl({ upiId, shopName, amount, note }) {
  if (!upiId) return '';
  const params = new URLSearchParams({
    pa: upiId,
    pn: (shopName || 'Shop').slice(0, 60),
    am: Number(amount || 0).toFixed(2),
    cu: 'INR',
    tn: (note || 'Bill payment').slice(0, 60),
  });
  return `upi://pay?${params.toString()}`;
}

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
  const [zoomOpen, setZoomOpen] = useState(false);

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
          setError(err.message || 'Could not load order.');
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

  const isPaid = order?.payment_status === PAYMENT_STATUS.PAID;
  const isCancelled = order?.order_status === ORDER_STATUS.CANCELLED;
  const isTerminal = isPaid || isCancelled;

  // Visibility-aware 5s sync (stops once Paid or Cancelled)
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
        <Skeleton className="h-48 w-full rounded-xl" />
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
            description="Check your link or show your token at the counter."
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
            icon={AlertCircle}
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

  const items = Array.isArray(order.items) ? order.items : [];
  const totalQty = items.reduce((sum, line) => sum + (line.quantity || 0), 0);
  const currency = order.currency || env.defaultCurrency;
  const timezone = order.timezone || env.defaultTimezone;
  const refundedAmount = Number(order.refunded_amount) || 0;
  const payableAmount = Math.max(
    0,
    Number((Number(order.total_amount) - refundedAmount).toFixed(2))
  );
  const hasQrImage = Boolean(order.payment_qr_url) && !qrBroken;
  const upiId = (order.upi_id || '').trim();
  const upiPayUrl =
    !isPaid && !isCancelled && upiId && payableAmount > 0
      ? buildUpiPayUrl({
          upiId,
          shopName: order.shop_name,
          amount: payableAmount,
          note: order.bill_number || `Token ${order.token_number}`,
        })
      : '';

  return (
    <div className="space-y-4">
      {/* Main Token Card — clean payment-only status (no Ready / Complete steps) */}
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
                  {liveState === 'LIVE' ? 'Live' : 'Sync'}
                </Badge>
              )}
              <button
                type="button"
                onClick={() => loadOrder()}
                disabled={refreshing}
                aria-label="Refresh bill"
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
                : isPaid
                  ? 'text-emerald-700'
                  : 'text-brand-700'
            )}
          >
            {formatToken(order.token_number)}
          </div>

          <div className="mt-3.5 flex items-center justify-center gap-2 flex-wrap">
            {isCancelled ? (
              <Badge tone="cancelled" dot>
                Cancelled
              </Badge>
            ) : isPaid ? (
              <Badge tone="paid" dot>
                <CheckCircle2 className="h-3 w-3" />
                Paid
              </Badge>
            ) : (
              <Badge tone="unpaid" dot>
                Unpaid
              </Badge>
            )}
          </div>

          {order.bill_number && (
            <div className="mt-2.5">
              <code className="text-[11px] font-semibold bg-slate-100 border border-slate-200 text-slate-700 px-2 py-0.5 rounded tabular-nums">
                Bill No: {order.bill_number}
              </code>
            </div>
          )}

          <p className="text-xs text-slate-500 mt-1.5">
            {formatDateTime(order.created_at, timezone)}
          </p>

          {isCancelled && (
            <div className="mt-4 rounded-lg bg-rose-50 border border-rose-200 p-3 flex items-center justify-center gap-2 text-xs text-rose-800">
              <XCircle className="h-4 w-4 shrink-0" />
              This order was cancelled. Please contact the shop.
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
            {refundedAmount > 0 && (
              <div className="flex justify-between text-rose-700">
                <span>Refunded</span>
                <span className="tabular-nums">
                  -{formatCurrency(refundedAmount, currency)}
                </span>
              </div>
            )}
            <div className="flex justify-between font-bold text-slate-900 text-base">
              <span>{refundedAmount > 0 ? 'Net Total' : 'Total Amount'}</span>
              <span className="tabular-nums">
                {formatCurrency(payableAmount, currency)}
              </span>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Shop Payment QR — Click QR or button to pay directly on phone */}
      {!isPaid && !isCancelled && (
        <Card>
          <CardContent className="p-4 sm:p-5 text-center space-y-3">
            <div className="flex items-center justify-center gap-2 text-sm font-semibold text-slate-900">
              <Smartphone className="h-4 w-4 text-brand-700" />
              Pay via UPI QR or Cash
            </div>

            {hasQrImage && (
              upiPayUrl ? (
                <a
                  href={upiPayUrl}
                  aria-label={`Tap QR code to pay ${formatCurrency(payableAmount, currency)} via UPI app`}
                  className="inline-block bg-white p-3 rounded-xl border-2 border-brand-200 hover:border-brand-400 shadow-card transition-colors"
                >
                  <img
                    src={order.payment_qr_url}
                    alt="Tap to pay via UPI"
                    onError={() => setQrBroken(true)}
                    className="w-52 h-52 object-contain"
                  />
                  <span className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-brand-700">
                    Tap QR to pay in UPI app
                    <ExternalLink className="h-3 w-3" />
                  </span>
                </a>
              ) : (
                <button
                  type="button"
                  onClick={() => setZoomOpen(true)}
                  className="inline-block bg-white p-3 rounded-xl border border-slate-200 hover:border-brand-300 shadow-card transition-colors"
                >
                  <img
                    src={order.payment_qr_url}
                    alt="Shop UPI payment QR code"
                    onError={() => setQrBroken(true)}
                    className="w-52 h-52 object-contain"
                  />
                  <span className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-slate-600">
                    <ZoomIn className="h-3.5 w-3.5" />
                    Tap QR to zoom / save
                  </span>
                </button>
              )
            )}

            {upiPayUrl && (
              <div>
                <a href={upiPayUrl} className="block">
                  <Button fullWidth size="lg">
                    <Smartphone className="h-4 w-4" />
                    Pay {formatCurrency(payableAmount, currency)} via UPI App
                  </Button>
                </a>
                <p className="text-[11px] text-slate-500 mt-1.5 break-all">
                  UPI ID: <code className="font-mono text-slate-700">{upiId}</code>
                </p>
              </div>
            )}

            {!hasQrImage && !upiPayUrl && (
              <p className="text-sm font-medium text-slate-800">
                Pay by Cash or UPI at the shop counter.
              </p>
            )}

            <div className="rounded-lg bg-amber-50 border border-amber-200 p-3 flex items-start gap-2 text-left text-xs text-amber-900 leading-relaxed">
              <Info className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
              <span>
                The shop will mark your bill Paid after confirming your payment.
              </span>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Fullscreen QR zoom modal for saving/scanning from gallery */}
      <Modal
        open={zoomOpen}
        onClose={() => setZoomOpen(false)}
        title="Payment QR Code"
        description={`Amount: ${formatCurrency(payableAmount, currency)}`}
        size="sm"
        footer={
          <div className="w-full flex items-center justify-between gap-2">
            {order.payment_qr_url && (
              <a
                href={order.payment_qr_url}
                download="payment-qr.png"
                target="_blank"
                rel="noopener noreferrer"
              >
                <Button variant="outline" size="sm">
                  <Download className="h-4 w-4" />
                  Open / Save QR
                </Button>
              </a>
            )}
            <Button variant="secondary" size="sm" onClick={() => setZoomOpen(false)}>
              Close
            </Button>
          </div>
        }
      >
        {order.payment_qr_url && (
          <div className="flex flex-col items-center gap-3">
            <img
              src={order.payment_qr_url}
              alt="Payment QR code full size"
              className="w-64 h-64 object-contain rounded-xl border border-slate-200 bg-white p-2"
            />
            <p className="text-xs text-slate-500 text-center">
              Save or screenshot this QR code, then open GPay / PhonePe / Paytm and choose &ldquo;Upload from gallery&rdquo;.
            </p>
          </div>
        )}
      </Modal>
    </div>
  );
}
