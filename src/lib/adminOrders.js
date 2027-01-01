import { ORDERS_PAGE_SIZE } from '../config/constants';
import { apiRequest } from './api';

export async function fetchOrdersPage({
  statusFilter = 'UNPAID',
  search = '',
  page = 0,
  pageSize = ORDERS_PAGE_SIZE,
}) {
  const qs = new URLSearchParams({
    status: statusFilter,
    page: String(page),
    pageSize: String(pageSize),
  });
  const trimmed = (search || '').trim();
  if (trimmed) qs.set('q', trimmed);
  return apiRequest(`/api/admin/orders?${qs.toString()}`);
}

export async function transitionOrderStatus({
  orderId,
  expectedStatus,
  newStatus,
}) {
  try {
    return await apiRequest(
      `/api/admin/orders/${encodeURIComponent(orderId)}/status`,
      {
        method: 'PATCH',
        body: { expectedStatus, newStatus },
      }
    );
  } catch (error) {
    const msg = error?.message || '';
    const conflict = error?.status === 409 || msg.includes('ORDER_CONFLICT');
    const wrapped = new Error(
      msg.replace(/^ORDER_CONFLICT:\s*/i, '') || 'Could not update order status.'
    );
    wrapped.conflict = conflict;
    throw wrapped;
  }
}

export async function saveOrderPayment({
  orderId,
  paymentStatus,
  paymentMethod = null,
}) {
  return apiRequest(
    `/api/admin/orders/${encodeURIComponent(orderId)}/payment`,
    {
      method: 'PATCH',
      body: { paymentStatus, paymentMethod },
    }
  );
}

export async function processItemReturn({
  orderId,
  orderItemId,
  quantity,
  reason = null,
}) {
  return apiRequest(
    `/api/admin/orders/${encodeURIComponent(orderId)}/returns`,
    {
      method: 'POST',
      body: {
        orderItemId,
        quantity: Number(quantity),
        reason: reason?.trim() || null,
      },
    }
  );
}
