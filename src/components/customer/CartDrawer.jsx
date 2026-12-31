import { useEffect, useState } from 'react';
import {
  Minus,
  Plus,
  Trash2,
  ArrowLeft,
  ShoppingBag,
  AlertTriangle,
  WifiOff,
} from 'lucide-react';
import { Modal, Button, Input, Label, Badge } from '../ui';
import {
  useCartStore,
  selectActiveCartItems,
  selectCartSummary,
} from '../../store/useCartStore';
import { formatCurrency } from '../../utils/format';
import { MAX_ITEM_QUANTITY } from '../../config/constants';

export function CartDrawer({
  open,
  onClose,
  currency = 'INR',
  shopOpen = true,
  isOnline = true,
  submitting = false,
  onPlaceOrder,
}) {
  const items = useCartStore(selectActiveCartItems);
  const customerName = useCartStore((s) => s.customerName);
  const customerPhone = useCartStore((s) => s.customerPhone);
  const incrementItem = useCartStore((s) => s.incrementItem);
  const decrementItem = useCartStore((s) => s.decrementItem);
  const removeItem = useCartStore((s) => s.removeItem);
  const clearCart = useCartStore((s) => s.clearCart);
  const setCustomerDetails = useCartStore((s) => s.setCustomerDetails);

  const [step, setStep] = useState('cart');
  const [phoneError, setPhoneError] = useState('');

  useEffect(() => {
    if (!open) return;
    setStep('cart');
    setPhoneError('');
  }, [open]);

  const { count, subtotal, hasUnavailable } = selectCartSummary(items);
  const canProceed =
    items.length > 0 && !hasUnavailable && shopOpen && isOnline && !submitting;

  const handleCheckoutSubmit = async (event) => {
    event.preventDefault();
    const cleanedPhone = customerPhone.trim();
    if (cleanedPhone && !/^[+]?[\d\s()-]{7,20}$/.test(cleanedPhone)) {
      setPhoneError('Enter a valid phone number.');
      return;
    }
    setPhoneError('');
    await onPlaceOrder?.({
      customerName: customerName.trim() || null,
      customerPhone: cleanedPhone || null,
    });
  };

  return (
    <Modal
      open={open}
      onClose={() => !submitting && onClose()}
      title={step === 'cart' ? `Cart (${count})` : 'Confirm Order'}
      footer={
        step === 'cart' ? (
          <div className="w-full flex items-center justify-between gap-2">
            <Button variant="secondary" size="md" onClick={onClose}>
              Add More
            </Button>
            <Button
              variant="primary"
              size="md"
              className="flex-1 sm:flex-none"
              disabled={items.length === 0 || hasUnavailable || !shopOpen}
              onClick={() => setStep('checkout')}
            >
              Buy · {formatCurrency(subtotal, currency)}
            </Button>
          </div>
        ) : (
          <div className="w-full flex items-center justify-between gap-2">
            <Button
              variant="secondary"
              size="md"
              disabled={submitting}
              onClick={() => setStep('cart')}
            >
              <ArrowLeft className="h-4 w-4" />
              Back
            </Button>
            <Button
              type="submit"
              form="customer-checkout-form"
              variant="primary"
              size="md"
              className="flex-1 sm:flex-none"
              loading={submitting}
              disabled={!canProceed}
            >
              Place Order · {formatCurrency(subtotal, currency)}
            </Button>
          </div>
        )
      }
    >
      {items.length === 0 ? (
        <div className="py-10 text-center">
          <div className="h-12 w-12 rounded-xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-2.5">
            <ShoppingBag className="h-6 w-6" />
          </div>
          <p className="text-sm font-medium text-slate-700">Cart is empty</p>
        </div>
      ) : step === 'cart' ? (
        <div className="space-y-3">
          {!shopOpen && (
            <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 flex items-center gap-2 text-xs text-amber-900">
              <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0" />
              <span>Currently closed.</span>
            </div>
          )}

          {hasUnavailable && (
            <div className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 flex items-center gap-2 text-xs text-rose-800">
              <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" />
              <span>Remove sold-out items to continue.</span>
            </div>
          )}

          <ul className="divide-y divide-slate-100">
            {items.map((entry) => {
              const lineTotal = (Number(entry.unitPrice) || 0) * entry.quantity;
              const unavailable = entry.available === false;
              return (
                <li key={entry.itemId} className="py-2.5 flex items-center gap-3">
                  <div
                    className="h-10 w-10 rounded-lg bg-slate-100 flex items-center justify-center text-lg shrink-0"
                    aria-hidden="true"
                  >
                    {entry.icon || '🍽️'}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium text-slate-900 truncate">
                      {entry.name}
                    </div>
                    <div className="flex items-center gap-2 mt-0.5">
                      <span className="text-xs text-slate-500 tabular-nums">
                        {formatCurrency(entry.unitPrice, currency)}
                      </span>
                      {unavailable && <Badge tone="danger">Sold Out</Badge>}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white overflow-hidden">
                      <button
                        type="button"
                        onClick={() => decrementItem(entry.itemId)}
                        aria-label={`Decrease ${entry.name}`}
                        className="h-9 w-9 inline-flex items-center justify-center text-slate-700 hover:bg-slate-100"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="min-w-[24px] text-center text-sm font-semibold tabular-nums">
                        {entry.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => incrementItem(entry.itemId)}
                        disabled={unavailable || entry.quantity >= MAX_ITEM_QUANTITY}
                        aria-label={`Increase ${entry.name}`}
                        className="h-9 w-9 inline-flex items-center justify-center text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeItem(entry.itemId)}
                      aria-label={`Remove ${entry.name}`}
                      className="h-9 w-8 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>

          <div className="pt-3 border-t border-slate-200 flex items-center justify-between">
            <button
              type="button"
              onClick={clearCart}
              className="text-xs text-slate-500 hover:text-rose-600"
            >
              Clear
            </button>
            <div className="text-base font-bold text-slate-900 tabular-nums">
              {formatCurrency(subtotal, currency)}
            </div>
          </div>
        </div>
      ) : (
        <form
          id="customer-checkout-form"
          onSubmit={handleCheckoutSubmit}
          className="space-y-4"
        >
          {!isOnline && (
            <div
              role="alert"
              className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 flex items-center gap-2 text-xs text-amber-900"
            >
              <WifiOff className="h-4 w-4 text-amber-700 shrink-0" />
              <span>Internet connection required to place order.</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label htmlFor="cust-name" className="text-xs mb-1">
                Name (optional)
              </Label>
              <Input
                id="cust-name"
                placeholder="Your name"
                maxLength={100}
                value={customerName}
                onChange={(e) => setCustomerDetails({ name: e.target.value })}
                disabled={submitting}
              />
            </div>

            <div>
              <Label htmlFor="cust-phone" className="text-xs mb-1">
                Phone (optional)
              </Label>
              <Input
                id="cust-phone"
                type="tel"
                inputMode="tel"
                placeholder="Mobile number"
                maxLength={20}
                value={customerPhone}
                onChange={(e) => {
                  setCustomerDetails({ phone: e.target.value });
                  setPhoneError('');
                }}
                error={phoneError}
                disabled={submitting}
              />
            </div>
          </div>

          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 px-3 py-1 text-sm">
            {items.map((entry) => (
              <li
                key={entry.itemId}
                className="py-2 flex items-center justify-between gap-2"
              >
                <span className="text-slate-700 truncate">
                  {entry.quantity}× {entry.name}
                </span>
                <span className="tabular-nums font-medium text-slate-900 shrink-0">
                  {formatCurrency(
                    (Number(entry.unitPrice) || 0) * entry.quantity,
                    currency
                  )}
                </span>
              </li>
            ))}
            <li className="py-2.5 flex items-center justify-between font-bold text-slate-900 text-base">
              <span>Total</span>
              <span className="tabular-nums">
                {formatCurrency(subtotal, currency)}
              </span>
            </li>
          </ul>

          <p className="text-xs text-slate-500 text-center">
            Pay via UPI QR or Cash at the counter.
          </p>
        </form>
      )}
    </Modal>
  );
}
