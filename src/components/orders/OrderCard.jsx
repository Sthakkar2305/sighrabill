import {
  Phone,
  Printer,
  Eye,
  XCircle,
  CheckCircle2,
  ChefHat,
  BellRing,
  CreditCard,
  Clock,
} from 'lucide-react';
import { Card, CardContent, Badge, Button } from '../ui';
import {
  ORDER_STATUS,
  ORDER_STATUS_META,
  PAYMENT_METHOD,
  PAYMENT_STATUS,
} from '../../config/constants';
import { formatCurrency, formatTime, formatToken } from '../../utils/format';

const PAYMENT_LABEL = {
  [PAYMENT_METHOD.CASH]: 'Cash',
  [PAYMENT_METHOD.UPI]: 'UPI/QR',
  [PAYMENT_METHOD.OTHER]: 'Other',
};

const NEXT_ACTION = {
  [ORDER_STATUS.PENDING]: {
    status: ORDER_STATUS.PREPARING,
    label: 'Accept & Prepare',
    icon: ChefHat,
  },
  [ORDER_STATUS.PREPARING]: {
    status: ORDER_STATUS.READY,
    label: 'Mark Ready',
    icon: BellRing,
  },
  [ORDER_STATUS.READY]: {
    status: ORDER_STATUS.COMPLETED,
    label: 'Mark Completed',
    icon: CheckCircle2,
  },
};

export function OrderCard({
  order,
  currency = 'INR',
  timezone,
  busy = false,
  onAdvance,
  onCancel,
  onViewDetails,
  onOpenPayment,
  onPrint,
}) {
  const statusMeta =
    ORDER_STATUS_META[order.order_status] || ORDER_STATUS_META.PENDING;
  const nextAction = NEXT_ACTION[order.order_status];
  const NextIcon = nextAction?.icon;
  const items = Array.isArray(order.order_items) ? order.order_items : [];
  const canCancel =
    order.order_status === ORDER_STATUS.PENDING ||
    order.order_status === ORDER_STATUS.PREPARING ||
    order.order_status === ORDER_STATUS.READY;
  const isPaid = order.payment_status === PAYMENT_STATUS.PAID;

  return (
    <Card className="flex flex-col h-full">
      <CardContent className="p-4 flex flex-col flex-1">
        {/* Top Row: Token, Bill No, Source, Status */}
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
            <Badge tone={statusMeta.tone} dot>
              {statusMeta.label}
            </Badge>
            <Badge tone={isPaid ? 'paid' : 'unpaid'}>
              {isPaid
                ? `Paid${order.payment_method ? ` · ${PAYMENT_LABEL[order.payment_method] || order.payment_method}` : ''}`
                : 'Unpaid'}
            </Badge>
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
              Math.max(0, Number(order.total_amount) - (Number(order.refunded_amount) || 0)),
              currency
            )}
          </span>
        </div>

        {/* Actions */}
        <div className="mt-3 pt-3 border-t border-slate-100 space-y-2">
          {nextAction && (
            <Button
              variant="primary"
              size="md"
              fullWidth
              loading={busy}
              onClick={() => onAdvance(order, nextAction.status)}
            >
              {NextIcon && <NextIcon className="h-4 w-4" />}
              {nextAction.label}
            </Button>
          )}

          <div className="grid grid-cols-2 sm:flex sm:items-center gap-1.5">
            {order.order_status !== ORDER_STATUS.CANCELLED && (
              <Button
                variant={isPaid ? 'secondary' : 'outline'}
                size="sm"
                disabled={busy}
                onClick={() => onOpenPayment(order)}
                className="sm:flex-1"
              >
                <CreditCard className="h-3.5 w-3.5" />
                {isPaid ? 'Payment' : 'Mark Paid'}
              </Button>
            )}
            <Button
              variant="secondary"
              size="sm"
              disabled={busy}
              onClick={() => onViewDetails(order)}
              aria-label={`View details for token ${order.token_number}`}
            >
              <Eye className="h-3.5 w-3.5" />
              <span className="sm:hidden">Details</span>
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
