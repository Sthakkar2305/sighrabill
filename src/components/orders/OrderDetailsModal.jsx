import { useEffect, useState } from 'react';
import {
  Printer,
  Phone,
  Banknote,
  Smartphone,
  Wallet,
  RotateCcw,
} from 'lucide-react';
import { Modal, Badge, Button, Input, Label } from '../ui';
import {
  ORDER_STATUS,
  ORDER_STATUS_META,
  PAYMENT_METHOD,
  PAYMENT_STATUS,
} from '../../config/constants';
import {
  formatCurrency,
  formatDateTime,
  formatToken,
} from '../../utils/format';
import { cn } from '../../utils/cn';

const PAYMENT_OPTIONS = [
  { id: PAYMENT_METHOD.CASH, label: 'Cash', icon: Banknote },
  { id: PAYMENT_METHOD.UPI, label: 'UPI / QR', icon: Smartphone },
  { id: PAYMENT_METHOD.OTHER, label: 'Other', icon: Wallet },
];

const RETURN_REASONS = ['Damaged', 'Wrong item', 'Exchange', 'Changed mind'];

export function OrderDetailsModal({
  order,
  open,
  onClose,
  currency = 'INR',
  timezone,
  isAdmin = false,
  busy = false,
  initialFocusPayment = false,
  onRecordPayment,
  onProcessReturn,
  onPrint,
}) {
  const [selectedMethod, setSelectedMethod] = useState(PAYMENT_METHOD.CASH);
  const [returningLine, setReturningLine] = useState(null);
  const [returnQty, setReturnQty] = useState(1);
  const [returnReason, setReturnReason] = useState('');
  const [returnBusy, setReturnBusy] = useState(false);

  useEffect(() => {
    if (!order || !open) return;
    setSelectedMethod(order.payment_method || PAYMENT_METHOD.CASH);
    setReturningLine(null);
    setReturnQty(1);
    setReturnReason('');
  }, [order, open, initialFocusPayment]);

  if (!order) return null;

  const statusMeta =
    ORDER_STATUS_META[order.order_status] || ORDER_STATUS_META.PENDING;
  const items = Array.isArray(order.order_items) ? order.order_items : [];
  const returns = Array.isArray(order.order_returns) ? order.order_returns : [];
  const isPaid = order.payment_status === PAYMENT_STATUS.PAID;
  const isCancelled = order.order_status === ORDER_STATUS.CANCELLED;
  const discount = Number(order.discount) || 0;
  const subtotal = Number(order.subtotal) || 0;
  const totalAmount = Number(order.total_amount) || 0;
  const refundedAmount = Number(order.refunded_amount) || 0;
  const netTotal = Math.max(0, Number((totalAmount - refundedAmount).toFixed(2)));

  const ratio = subtotal > 0 && discount > 0 ? totalAmount / subtotal : 1;
  const remainingForLine = returningLine
    ? Math.max(0, Number(returningLine.quantity) - (Number(returningLine.returned_qty) || 0))
    : 0;
  const estimatedRefund = returningLine
    ? Math.min(
        Math.max(0, Number((totalAmount - refundedAmount).toFixed(2))),
        Number((Number(returningLine.unit_price) * returnQty * ratio).toFixed(2))
      )
    : 0;

  const handleConfirmReturn = async (event) => {
    event.preventDefault();
    if (!returningLine || !onProcessReturn || returnBusy) return;
    setReturnBusy(true);
    try {
      await onProcessReturn({
        order,
        orderItemId: returningLine.id,
        quantity: returnQty,
        reason: returnReason.trim() || null,
      });
      setReturningLine(null);
      setReturnQty(1);
      setReturnReason('');
    } finally {
      setReturnBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => !busy && !returnBusy && onClose()}
      title={
        order.bill_number
          ? `Bill ${order.bill_number} · ${formatToken(order.token_number)}`
          : `Order ${formatToken(order.token_number)}`
      }
      description={`${order.bill_shop_name ? `${order.bill_shop_name} · ` : ''}${order.source === 'COUNTER' ? 'Counter Bill' : 'QR Order'} · ${formatDateTime(order.created_at, timezone)}`}
      footer={
        <div className="w-full flex items-center justify-between gap-2">
          <Button variant="secondary" size="sm" onClick={() => onPrint?.(order)}>
            <Printer className="h-4 w-4" />
            Print Bill
          </Button>
          <Button variant="secondary" size="sm" onClick={onClose}>
            Close
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="flex items-center gap-2 flex-wrap">
          <Badge tone={statusMeta.tone} dot>
            {statusMeta.label}
          </Badge>
          <Badge tone={isPaid ? 'paid' : 'unpaid'}>
            {isPaid
              ? `Paid${order.payment_method ? ` (${order.payment_method})` : ''}`
              : 'Unpaid'}
          </Badge>
          {refundedAmount > 0 && (
            <Badge tone="danger">
              Refunded: {formatCurrency(refundedAmount, currency)}
            </Badge>
          )}
        </div>

        {(order.customer_name || order.customer_phone) && (
          <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 text-sm space-y-1">
            {order.customer_name && (
              <div>
                <span className="text-slate-500">Customer: </span>
                <span className="font-medium text-slate-900">
                  {order.customer_name}
                </span>
              </div>
            )}
            {order.customer_phone && (
              <div className="flex items-center gap-1.5 tabular-nums">
                <Phone className="h-3.5 w-3.5 text-slate-400" />
                <a
                  href={`tel:${order.customer_phone}`}
                  className="text-brand-700 hover:underline font-medium"
                >
                  {order.customer_phone}
                </a>
              </div>
            )}
          </div>
        )}

        {/* Itemized Snapshots with Customer Return Button */}
        <div className="border border-slate-200 rounded-xl overflow-hidden">
          <table className="w-full text-sm border-collapse">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
              <tr>
                <th className="py-2 px-3 text-left font-medium">Item</th>
                <th className="py-2 px-2 text-right font-medium">Qty</th>
                <th className="py-2 px-3 text-right font-medium">Total</th>
                {isAdmin && !isCancelled && onProcessReturn && (
                  <th className="py-2 px-2 text-right font-medium">Return</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((line) => {
                const retQty = Number(line.returned_qty) || 0;
                const canReturn = line.id && retQty < Number(line.quantity);
                return (
                  <tr key={line.id || line.item_name}>
                    <td className="py-2.5 px-3 text-slate-900 font-medium">
                      {line.item_name}
                      <div className="text-[11px] font-normal text-slate-500 tabular-nums">
                        {formatCurrency(line.unit_price, currency)} each
                        {retQty > 0 && (
                          <span className="ml-1.5 text-rose-600 font-medium">
                            · Returned: {retQty}
                          </span>
                        )}
                      </div>
                      {isAdmin && (
                        <div className="text-[10px] font-normal text-slate-400 tabular-nums">
                          Cost {formatCurrency(line.unit_cost, currency)} · Profit{' '}
                          {formatCurrency(line.line_profit, currency)}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-2 text-right tabular-nums text-slate-700 align-top">
                      {line.quantity}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums font-medium text-slate-900 align-top">
                      {formatCurrency(line.line_total, currency)}
                    </td>
                    {isAdmin && !isCancelled && onProcessReturn && (
                      <td className="py-2 px-2 text-right align-top">
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={!canReturn || busy || returnBusy}
                          onClick={() => {
                            setReturningLine(line);
                            setReturnQty(1);
                            setReturnReason('');
                          }}
                          className="h-8 px-2 text-xs"
                        >
                          <RotateCcw className="h-3 w-3" />
                          {canReturn ? 'Return' : 'Done'}
                        </Button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Inline Item Return Form */}
        {returningLine && (
          <form
            onSubmit={handleConfirmReturn}
            className="rounded-xl border border-rose-200 bg-rose-50/60 p-3.5 space-y-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-rose-800">
                  Return Item: {returningLine.item_name}
                </h3>
                <p className="text-[11px] text-rose-700 mt-0.5 tabular-nums">
                  Up to {remainingForLine} unit(s) returnable. Refund adjusts sales &amp; profit automatically.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReturningLine(null)}
                className="text-xs text-slate-500 hover:text-slate-800"
              >
                Cancel
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <Label htmlFor="ret-qty" className="text-xs mb-1">
                  Return Qty
                </Label>
                <Input
                  id="ret-qty"
                  type="number"
                  min="1"
                  max={remainingForLine}
                  value={returnQty}
                  onChange={(e) => {
                    const n = Math.trunc(Number(e.target.value) || 1);
                    setReturnQty(Math.min(remainingForLine, Math.max(1, n)));
                  }}
                  disabled={returnBusy}
                  className="h-9 tabular-nums"
                />
              </div>
              <div className="sm:col-span-2">
                <Label htmlFor="ret-reason" className="text-xs mb-1">
                  Reason (optional)
                </Label>
                <Input
                  id="ret-reason"
                  placeholder="e.g. Damaged / Exchange"
                  maxLength={200}
                  value={returnReason}
                  onChange={(e) => setReturnReason(e.target.value)}
                  disabled={returnBusy}
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {RETURN_REASONS.map((reason) => (
                <button
                  key={reason}
                  type="button"
                  onClick={() => setReturnReason(reason)}
                  className="px-2 py-0.5 rounded-full text-[11px] border border-rose-200 bg-white text-rose-800 hover:bg-rose-100"
                >
                  {reason}
                </button>
              ))}
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <div className="text-xs text-slate-700">
                Refund Amount:{' '}
                <strong className="text-sm text-rose-700 tabular-nums">
                  {formatCurrency(estimatedRefund, currency)}
                </strong>
              </div>
              <Button type="submit" variant="danger" size="sm" loading={returnBusy}>
                Confirm Return
              </Button>
            </div>
          </form>
        )}

        {/* Return Audit Log */}
        {returns.length > 0 && (
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-1.5 text-xs">
            <div className="font-semibold text-slate-700 uppercase tracking-wide text-[11px]">
              Return History
            </div>
            {returns.map((r) => (
              <div key={r.id} className="flex items-start justify-between gap-2 py-1 border-t border-slate-200/70 first:border-t-0">
                <div>
                  <span className="font-medium text-slate-900">
                    {r.quantity}× {r.item_name}
                  </span>
                  {r.reason && <span className="text-slate-500"> · {r.reason}</span>}
                  <div className="text-[10px] text-slate-400">
                    {formatDateTime(r.created_at, timezone)}
                  </div>
                </div>
                <span className="font-semibold text-rose-700 tabular-nums shrink-0">
                  -{formatCurrency(r.refund_amount, currency)}
                </span>
              </div>
            ))}
          </div>
        )}

        {/* Financial Summary */}
        <div className="space-y-1.5 text-sm border-t border-slate-100 pt-3">
          <div className="flex justify-between text-slate-600">
            <span>Subtotal</span>
            <span className="tabular-nums">
              {formatCurrency(subtotal, currency)}
            </span>
          </div>
          {discount > 0 && (
            <div className="flex justify-between text-slate-600">
              <span>Discount</span>
              <span className="tabular-nums">
                -{formatCurrency(discount, currency)}
              </span>
            </div>
          )}
          {refundedAmount > 0 && (
            <div className="flex justify-between text-rose-700 font-medium">
              <span>Returned / Refunded</span>
              <span className="tabular-nums">
                -{formatCurrency(refundedAmount, currency)}
              </span>
            </div>
          )}
          <div className="flex justify-between text-base font-semibold text-slate-900 pt-1">
            <span>{refundedAmount > 0 ? 'Net Total' : 'Total'}</span>
            <span className="tabular-nums">
              {formatCurrency(netTotal, currency)}
            </span>
          </div>
          {isAdmin && (
            <div className="flex justify-between text-xs text-slate-500 pt-1.5 border-t border-slate-100">
              <span>
                Cost: <span className="tabular-nums">{formatCurrency(order.total_cost, currency)}</span>
              </span>
              <span className="font-medium text-emerald-700">
                Original Profit:{' '}
                <span className="tabular-nums">
                  {formatCurrency(order.total_profit, currency)}
                </span>
              </span>
            </div>
          )}
        </div>

        {/* Payment Confirmation */}
        {!isCancelled && (
          <div className="rounded-xl border border-slate-200 p-3.5 bg-slate-50/60 space-y-3">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-700">
                Payment Confirmation
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Confirm only after receiving Cash or UPI/QR payment.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {PAYMENT_OPTIONS.map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  disabled={busy}
                  onClick={() => setSelectedMethod(id)}
                  className={cn(
                    'flex flex-col items-center justify-center gap-1 rounded-lg border h-14 text-xs font-medium transition-colors',
                    selectedMethod === id
                      ? 'bg-brand-50 border-brand-400 text-brand-800'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  )}
                >
                  <Icon className="h-4 w-4" />
                  {label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                variant="primary"
                size="sm"
                className="flex-1"
                loading={busy}
                onClick={() =>
                  onRecordPayment(order, PAYMENT_STATUS.PAID, selectedMethod)
                }
              >
                {isPaid ? 'Update Paid Method' : 'Mark as Paid'}
              </Button>
              {isPaid && isAdmin && (
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={busy}
                  onClick={() =>
                    onRecordPayment(order, PAYMENT_STATUS.UNPAID, null)
                  }
                >
                  Revert to Unpaid
                </Button>
              )}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
