import { createPortal } from 'react-dom';
import { formatCurrency, formatDateTime, formatToken } from '../../utils/format';
import { PAYMENT_METHOD, PAYMENT_STATUS } from '../../config/constants';

const METHOD_LABELS = {
  [PAYMENT_METHOD.CASH]: 'Cash',
  [PAYMENT_METHOD.UPI]: 'UPI / QR',
  [PAYMENT_METHOD.OTHER]: 'Other',
};

/**
 * Professional thermal/A5-ready invoice receipt.
 * Rendered into document.body via portal so `@media print` outputs ONLY the bill.
 */
export function PrintableReceipt({
  order,
  shopName,
  shopAddress,
  shopPhone,
  gstNumber,
  billFooter,
  currency = 'INR',
  timezone,
}) {
  if (!order) return null;

  const items = Array.isArray(order.order_items) ? order.order_items : [];
  const returns = Array.isArray(order.order_returns) ? order.order_returns : [];
  const discount = Number(order.discount) || 0;
  const refunded = Number(order.refunded_amount) || 0;
  const totalAmount = Number(order.total_amount) || 0;
  const netPayable = Math.max(0, Number((totalAmount - refunded).toFixed(2)));
  const totalQty = items.reduce((s, l) => s + (Number(l.quantity) || 0), 0);

  const headerName = order.bill_shop_name || shopName || 'Retail Bill';
  const headerAddress = order.bill_shop_address ?? shopAddress;
  const headerPhone = order.bill_shop_phone ?? shopPhone;
  const headerGst = order.bill_gst_number ?? gstNumber;
  const footerText =
    order.bill_footer || billFooter || 'Thank you for shopping with us!';

  return createPortal(
    <div
      id="printable-receipt"
      className="hidden print:block fixed inset-0 bg-white text-black p-4 font-sans text-[12px] leading-snug"
    >
      <div className="max-w-[340px] mx-auto border border-black/80 p-3.5">
        <div className="text-center border-b-2 border-black pb-2.5 mb-2.5">
          <div className="text-lg font-extrabold tracking-tight uppercase">
            {headerName}
          </div>
          {headerAddress && (
            <div className="text-[11px] text-black/80 mt-0.5 leading-tight">
              {headerAddress}
            </div>
          )}
          {(headerPhone || headerGst) && (
            <div className="text-[10px] text-black/80 mt-1 space-x-2">
              {headerPhone && <span>Ph: {headerPhone}</span>}
              {headerGst && <span>GSTIN: {headerGst}</span>}
            </div>
          )}
          <div className="mt-1.5 inline-block border border-black px-2 py-0.5 text-[10px] font-bold tracking-widest uppercase">
            {refunded > 0 ? 'Revised Bill / Return Memo' : 'Sales Invoice / Bill'}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1 text-[11px] border-b border-dashed border-black pb-2 mb-2">
          <div>
            <span className="text-black/70">Bill No: </span>
            <strong className="tabular-nums font-bold">
              {order.bill_number || '—'}
            </strong>
          </div>
          <div className="text-right">
            <span className="text-black/70">Token: </span>
            <strong className="tabular-nums font-bold">
              {formatToken(order.token_number)}
            </strong>
          </div>
          <div className="col-span-2 text-[10px] text-black/80">
            Date: {formatDateTime(order.created_at, timezone)}
          </div>
          {(order.customer_name || order.customer_phone) && (
            <div className="col-span-2 pt-1 border-t border-dotted border-black/50 mt-0.5">
              {order.customer_name && (
                <span>
                  Customer: <strong>{order.customer_name}</strong>
                </span>
              )}
              {order.customer_phone && (
                <span className="ml-2">Mob: {order.customer_phone}</span>
              )}
            </div>
          )}
        </div>

        <table className="w-full text-[11px] border-b border-black pb-2 mb-2">
          <thead>
            <tr className="border-b border-black text-[10px] uppercase">
              <th className="text-left py-1 font-bold">Item</th>
              <th className="text-right py-1 px-1 font-bold">Qty</th>
              <th className="text-right py-1 px-1 font-bold">Rate</th>
              <th className="text-right py-1 font-bold">Amt</th>
            </tr>
          </thead>
          <tbody>
            {items.map((line) => (
              <tr
                key={line.id || line.item_name}
                className="border-b border-dotted border-black/20 last:border-b-0"
              >
                <td className="py-1.5 pr-1 align-top font-medium">
                  {line.item_name}
                  {Number(line.returned_qty) > 0 && (
                    <div className="text-[9px] font-normal italic">
                      (Returned: {line.returned_qty})
                    </div>
                  )}
                </td>
                <td className="py-1.5 px-1 text-right align-top tabular-nums">
                  {line.quantity}
                </td>
                <td className="py-1.5 px-1 text-right align-top tabular-nums">
                  {formatCurrency(line.unit_price, currency)}
                </td>
                <td className="py-1.5 text-right align-top tabular-nums font-medium">
                  {formatCurrency(line.line_total, currency)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="space-y-1 text-[11px] border-b border-dashed border-black pb-2 mb-2">
          <div className="flex justify-between">
            <span>Total Items ({totalQty})</span>
            <span className="tabular-nums">
              {formatCurrency(order.subtotal, currency)}
            </span>
          </div>
          {discount > 0 && (
            <div className="flex justify-between">
              <span>Discount</span>
              <span className="tabular-nums">
                -{formatCurrency(discount, currency)}
              </span>
            </div>
          )}
          {refunded > 0 && (
            <>
              <div className="flex justify-between font-medium">
                <span>Original Bill Total</span>
                <span className="tabular-nums">
                  {formatCurrency(totalAmount, currency)}
                </span>
              </div>
              <div className="flex justify-between font-medium">
                <span>Less: Returned / Refund</span>
                <span className="tabular-nums">
                  -{formatCurrency(refunded, currency)}
                </span>
              </div>
            </>
          )}
          <div className="flex justify-between font-extrabold text-[14px] pt-1.5 border-t border-black">
            <span>{refunded > 0 ? 'NET TOTAL' : 'GRAND TOTAL'}</span>
            <span className="tabular-nums">
              {formatCurrency(netPayable, currency)}
            </span>
          </div>
        </div>

        {returns.length > 0 && (
          <div className="text-[10px] border-b border-dashed border-black pb-2 mb-2 space-y-0.5">
            <div className="font-bold uppercase">Returned Items</div>
            {returns.map((r) => (
              <div key={r.id} className="flex justify-between gap-2">
                <span>
                  {r.quantity}× {r.item_name}
                  {r.reason ? ` (${r.reason})` : ''}
                </span>
                <span className="tabular-nums">
                  -{formatCurrency(r.refund_amount, currency)}
                </span>
              </div>
            ))}
          </div>
        )}

        <div className="text-center text-[10px] space-y-1">
          <div>
            Payment:{' '}
            <strong>
              {order.payment_status === PAYMENT_STATUS.PAID ? 'PAID' : 'UNPAID'}
            </strong>
            {order.payment_method
              ? ` · ${METHOD_LABELS[order.payment_method] || order.payment_method}`
              : ''}
          </div>
          {order.bill_number && (
            <div className="text-[9px] text-black/75">
              Keep Bill No <strong>{order.bill_number}</strong> for any item
              return or exchange.
            </div>
          )}
          <div className="pt-1.5 font-semibold text-[11px]">{footerText}</div>
        </div>
      </div>
    </div>,
    document.body
  );
}
