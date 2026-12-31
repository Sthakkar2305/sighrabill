import { apiRequest } from './api';

export function mapOrderError(error) {
  const msg = error?.message || '';
  if (error?.status === 429) {
    return { message: msg || 'Too many orders placed recently. Please wait.', refreshMenu: false };
  }
  if (msg.includes('SHOP_CLOSED')) {
    return { message: 'Currently closed.', refreshMenu: true };
  }
  if (msg.includes('ITEM_UNAVAILABLE') || msg.includes('ITEM_MISSING')) {
    return {
      message: msg.replace(/^(ITEM_UNAVAILABLE|ITEM_MISSING):\s*/i, ''),
      refreshMenu: true,
    };
  }
  return {
    message: msg || 'Could not place order. Please try again.',
    refreshMenu: false,
  };
}

export async function placePublicOrder({
  shopSlug,
  items,
  idempotencyKey,
  customerName = null,
  customerPhone = null,
}) {
  const cleanSlug = String(shopSlug || '').trim().toLowerCase();
  if (!cleanSlug) {
    const err = new Error('Store QR link is required.');
    err.refreshMenu = false;
    throw err;
  }
  try {
    return await apiRequest('/api/public/orders', {
      method: 'POST',
      body: {
        shopSlug: cleanSlug,
        items: items.map((entry) => ({
          item_id: entry.itemId,
          quantity: entry.quantity,
        })),
        idempotencyKey,
        customerName: customerName || null,
        customerPhone: customerPhone || null,
      },
    });
  } catch (error) {
    const mapped = mapOrderError(error);
    const wrapped = new Error(mapped.message);
    wrapped.refreshMenu = mapped.refreshMenu;
    throw wrapped;
  }
}

export async function placeCounterOrder({
  items,
  idempotencyKey,
  customerName = null,
  customerPhone = null,
  discount = 0,
  paymentMethod = null,
  paymentStatus = 'UNPAID',
  markCompleted = false,
  billShopName = null,
  billShopAddress = null,
  billShopPhone = null,
  billGstNumber = null,
  saveHeaderAsDefault = false,
}) {
  try {
    return await apiRequest('/api/admin/orders', {
      method: 'POST',
      body: {
        items: items.map((entry) => ({
          item_id: entry.itemId,
          quantity: entry.quantity,
        })),
        idempotencyKey,
        customerName: customerName || null,
        customerPhone: customerPhone || null,
        discount: Number(discount) || 0,
        paymentMethod: paymentStatus === 'PAID' ? paymentMethod : null,
        paymentStatus,
        markCompleted: Boolean(markCompleted),
        billShopName: billShopName || null,
        billShopAddress: billShopAddress || null,
        billShopPhone: billShopPhone || null,
        billGstNumber: billGstNumber || null,
        saveHeaderAsDefault: Boolean(saveHeaderAsDefault),
      },
    });
  } catch (error) {
    const mapped = mapOrderError(error);
    const wrapped = new Error(mapped.message);
    wrapped.refreshMenu = mapped.refreshMenu;
    throw wrapped;
  }
}

const RECEIPT_PREFIX = 'kitepos_order_receipt_';

export function saveOrderReceipt(receipt) {
  if (!receipt?.order_id) return;
  try {
    window.sessionStorage.setItem(
      `${RECEIPT_PREFIX}${receipt.order_id}`,
      JSON.stringify(receipt)
    );
  } catch {
    // Ignore storage errors
  }
}

export function readOrderReceipt(orderId) {
  if (!orderId) return null;
  try {
    const raw = window.sessionStorage.getItem(`${RECEIPT_PREFIX}${orderId}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}
