import { apiRequest } from './api';
import { downloadCsv } from '../utils/csv';
import { calculateMarginPercent } from '../utils/format';

export async function fetchShopAnalytics({ startDate = null, endDate = null }) {
  const qs = new URLSearchParams();
  if (startDate) qs.set('startDate', startDate);
  if (endDate) qs.set('endDate', endDate);
  const query = qs.toString() ? `?${qs.toString()}` : '';
  return apiRequest(`/api/admin/analytics${query}`);
}

export async function fetchExportOrders({
  startDate = null,
  endDate = null,
  onlyArchived = false,
}) {
  const qs = new URLSearchParams();
  if (startDate) qs.set('startDate', startDate);
  if (endDate) qs.set('endDate', endDate);
  if (onlyArchived) qs.set('onlyArchived', '1');
  const query = qs.toString() ? `?${qs.toString()}` : '';
  return apiRequest(`/api/admin/exports/orders${query}`);
}

export function exportCompleteSalesCsv(orders, label = 'all') {
  const headers = [
    'Date', 'Token', 'Source', 'Product', 'Quantity',
    'Selling Price', 'Cost Price', 'Revenue', 'Profit',
    'Payment Status', 'Payment Method', 'Order Status',
  ];
  const rows = [];
  for (const order of orders) {
    const items = Array.isArray(order.order_items) ? order.order_items : [];
    for (const line of items) {
      rows.push([
        order.token_date, `#${order.token_number}`, order.source,
        line.item_name, Number(line.quantity), Number(line.unit_price),
        Number(line.unit_cost), Number(line.line_total), Number(line.line_profit),
        order.payment_status, order.payment_method || '', order.order_status,
      ]);
    }
  }
  downloadCsv(`complete-sales-${label}.csv`, headers, rows);
  return rows.length;
}

export function exportIndividualOrdersCsv(orders, label = 'all') {
  const headers = [
    'Date', 'Token', 'Order ID', 'Source', 'Customer Name',
    'Subtotal', 'Discount', 'Total Revenue', 'Total Cost', 'Net Profit',
    'Payment Status', 'Payment Method', 'Order Status',
  ];
  const rows = orders.map((order) => [
    order.token_date, `#${order.token_number}`, order.id, order.source,
    order.customer_name || '', Number(order.subtotal), Number(order.discount),
    Number(order.total_amount), Number(order.total_cost), Number(order.total_profit),
    order.payment_status, order.payment_method || '', order.order_status,
  ]);
  downloadCsv(`orders-report-${label}.csv`, headers, rows);
  return rows.length;
}

export function exportProductSalesCsv(orders, label = 'all') {
  const map = new Map();
  for (const order of orders) {
    if (order.order_status === 'CANCELLED') continue;
    const items = Array.isArray(order.order_items) ? order.order_items : [];
    for (const line of items) {
      const prev = map.get(line.item_name) || {
        name: line.item_name, qty: 0, revenue: 0, cost: 0, profit: 0,
      };
      prev.qty += Number(line.quantity) || 0;
      prev.revenue += Number(line.line_total) || 0;
      prev.cost += (Number(line.unit_cost) || 0) * (Number(line.quantity) || 0);
      prev.profit += Number(line.line_profit) || 0;
      map.set(line.item_name, prev);
    }
  }

  const headers = ['Product', 'Quantity Sold', 'Revenue', 'Total Cost', 'Profit', 'Margin %'];
  const rows = Array.from(map.values())
    .sort((a, b) => b.qty - a.qty || b.revenue - a.revenue)
    .map((entry) => [
      entry.name, entry.qty,
      Number(entry.revenue.toFixed(2)),
      Number(entry.cost.toFixed(2)),
      Number(entry.profit.toFixed(2)),
      calculateMarginPercent(entry.revenue, entry.cost),
    ]);

  downloadCsv(`product-sales-${label}.csv`, headers, rows);
  return rows.length;
}

export function exportPaymentCollectionCsv(orders, label = 'all') {
  const headers = [
    'Date', 'Token', 'Payment Status', 'Payment Method',
    'Amount', 'Order Status', 'Source',
  ];
  const rows = orders.map((order) => [
    order.token_date, `#${order.token_number}`, order.payment_status,
    order.payment_method || '', Number(order.total_amount),
    order.order_status, order.source,
  ]);
  downloadCsv(`payment-collection-${label}.csv`, headers, rows);
  return rows.length;
}

export async function fetchArchiveSummary(_shopId, olderThanDays = 30) {
  return apiRequest(`/api/admin/archive?days=${encodeURIComponent(olderThanDays)}`);
}

export async function runArchiveOldOrders(_shopId, olderThanDays = 30) {
  return apiRequest('/api/admin/archive', {
    method: 'POST',
    body: { days: olderThanDays },
  });
}

export async function runPurgeArchivedOrders(_shopId, confirmation) {
  return apiRequest('/api/admin/archive/purge', {
    method: 'POST',
    body: { confirmation },
  });
}
