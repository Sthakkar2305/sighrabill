import { useState } from 'react';
import {
  Phone,
  Printer,
  Eye,
  XCircle,
  CheckCircle2,
  Banknote,
  Smartphone,
  Wallet,
  CreditCard,
  Clock,
} from 'lucide-react';
import { Card, CardContent, Badge, Button } from '../ui';
import {
  ORDER_STATUS,
  PAYMENT_METHOD,
  PAYMENT_STATUS,
} from '../../config/constants';
import { formatCurrency, formatTime, formatToken } from '../../utils/format';

const PAYMENT_LABEL = {
  [PAYMENT_METHOD.CASH]: 'Cash',
  [PAYMENT_METHOD.UPI]: 'UPI/QR',
  [PAYMENT_METHOD.OTHER]: 'Other',
};

const QUICK_PAY_OPTIONS = [
  { id: PAYMENT_METHOD.CASH, label: 'Cash', icon: Banknote },
  { id: PAYMENT_METHOD.UPI, label: 'UPI / QR', icon: Smartphone },
  { id: PAYMENT_METHOD.OTHER, label: 'Other', icon: Wallet },
];

export function OrderCard({
  order,
  currency = 'INR',
  timezone,
  busy = false,
  onMarkPaid,
  onCancel,
  onViewDetails,
  onOpenPayment,
  onPrint,
}) {
  const [pickingMethod, setPickingMethod] = useState(false);

  const items = Array.isArray(order.order_items) ? order.order_items : [];
  const isCancelled = order.order_status === ORDER_STATUS.CANCELLED;
  const isPaid = order.payment_status === PAYMENT_STATUS.PAID;
  const canCancel = !isCancelled && !isPaid;

  const handleQuickPay = async (method) => {
    setPickingMethod(false);
    await onMarkPaid?.(order, method);
  };

  return (
    <Card className="flex flex-col h-full">
      <CardContent className="p-4 flex flex-col flex-1">
        {/* Top Row: Token, Bill No, Source, Payment Status */}
        <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xl font-bold text-slate-900 tabular-nums tracking-tight">
                {formatToken(order.token_number)}
              </span>
              {order.bill_number && (
                <code className="text-[11px] font-semibold bg-slate-100 border border-slate-200 text-slate-700 px-1.5 py-0.5 rounded tabular-nums">
                  {order.bill_number}
                </code>
              )}
              <Badge tone={order.source === 'COUNTER' ? 'primary' : 'neutral'}>
                {order.source === 'COUNTER' ? 'Counter' : 'QR'}
              </Badge>
            </div>
            <div className="flex items-center gap-1.5 text-xs text-slate-500 mt-1">
              <Clock className="h-3.5 w-3.5 shrink-0" />
              <span>{formatTime(order.created_at, timezone)}</span>
              {order.customer_name && (
                <>
                  <span>·</span>
                  <span className="truncate font-medium text-slate-700">
                    {order.customer_name}
                  </span>
                </>
              )}
            </div>
            {order.customer_phone && (
              <div className="flex items-center gap-1.5 text-xs text-slate-500 mt-0.5 tabular-nums">
                <Phone className="h-3 w-3 shrink-0" />
                <a
                  href={`tel:${order.customer_phone}`}
                  className="hover:text-brand-700 underline-offset-2 hover:underline"
                >
                  {order.customer_phone}
                </a>
              </div>
            )}
          </div>

          <div className="flex flex-col items-end gap-1.5 shrink-0">
            {isCancelled ? (
              <Badge tone="cancelled" dot>
                Cancelled
              </Badge>
            ) : (
              <Badge tone={isPaid ? 'paid' : 'unpaid'} dot>
                {isPaid
                  ? `Paid${order.payment_method ? ` · ${PAYMENT_LABEL[order.payment_method] || order.payment_method}` : ''}`
                  : 'Unpaid'}
              </Badge>
            )}
          </div>
        </div>

        {/* Ordered Items */}
        <ul className="py-3 space-y-1.5 text-sm flex-1">
          {items.map((line) => (
            <li
              key={line.id || line.item_name}
              className="flex items-start justify-between gap-2"
            >
              <span className="text-slate-700 min-w-0">
                <span className="font-semibold text-slate-900 tabular-nums mr-1.5">
                  {line.quantity}×
                </span>
                {line.item_name}
                {Number(line.returned_qty) > 0 && (
                  <span className="ml-1.5 text-[11px] font-medium text-rose-600">
                    (Ret: {line.returned_qty})
                  </span>
                )}
              </span>
              <span className="text-xs text-slate-500 tabular-nums shrink-0 mt-0.5">
                {formatCurrency(line.line_total, currency)}
              </span>
            </li>
          ))}
        </ul>

        {/* Total Row */}
        <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
          <div>
            <span className="text-xs font-medium text-slate-500">
              {Number(order.refunded_amount) > 0 ? 'Net Total' : 'Total Amount'}
            </span>
            {Number(order.refunded_amount) > 0 && (
              <div className="text-[11px] text-rose-600 font-medium tabular-nums">
                Refunded: -{formatCurrency(order.refunded_amount, currency)}
              </div>
            )}
          </div>
          <span className="text-base font-bold text-slate-900 tabular-nums">
            {formatCurrency(
              Math.max(
                0,
                Number(order.total_amount) - (Number(order.refunded_amount) || 0)
              ),
              currency
            )}
          </span>
        </div>

        {/* Actions — Direct Mark Paid (no Ready / Complete steps) */}
        <div className="mt-3 pt-3 border-t border-slate-100 space-y-2">
          {!isCancelled && !isPaid && (
            pickingMethod ? (
              <div className="space-y-1.5">
                <div className="text-[11px] font-medium text-slate-500 flex items-center justify-between">
                  <span>Payment received by:</span>
                  <button
                    type="button"
                    onClick={() => setPickingMethod(false)}
                    className="text-slate-400 hover:text-slate-700"
                  >
                    Cancel
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {QUICK_PAY_OPTIONS.map(({ id, label, icon: Icon }) => (
                    <Button
                      key={id}
                      variant="outline"
                      size="sm"
                      loading={busy}
                      onClick={() => handleQuickPay(id)}
                      className="h-10 text-xs font-semibold border-brand-200 bg-brand-50/60 hover:bg-brand-100 text-brand-800"
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {label}
                    </Button>
                  ))}
                </div>
              </div>
            ) : (
              <Button
                variant="primary"
                size="md"
                fullWidth
                loading={busy}
                onClick={() => setPickingMethod(true)}
              >
                <CheckCircle2 className="h-4 w-4" />
                Mark Paid
              </Button>
            )
          )}

          <div className="grid grid-cols-2 sm:flex sm:items-center gap-1.5">
            {!isCancelled && isPaid && (
              <Button
                variant="secondary"
                size="sm"
                disabled={busy}
                onClick={() => onOpenPayment(order)}
                className="sm:flex-1"
              >
                <CreditCard className="h-3.5 w-3.5" />
                Payment
              </Button>
            )}
            <Button
              variant="secondary"
              size="sm"
              disabled={busy}
              onClick={() => onViewDetails(order)}
              className={!isPaid ? 'flex-1' : ''}
              aria-label={`View details for token ${order.token_number}`}
            >
              <Eye className="h-3.5 w-3.5" />
              <span>Details / Return</span>
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={busy}
              onClick={() => onPrint(order)}
              aria-label={`Print bill for token ${order.token_number}`}
            >
              <Printer className="h-3.5 w-3.5" />
              <span className="sm:hidden">Print</span>
            </Button>
            {canCancel && (
              <Button
                variant="secondary"
                size="sm"
                disabled={busy}
                onClick={() => onCancel(order)}
                aria-label={`Cancel token ${order.token_number}`}
                className="text-rose-600 border-rose-200 hover:bg-rose-50"
              >
                <XCircle className="h-3.5 w-3.5" />
                <span className="sm:hidden">Cancel</span>
              </Button>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
