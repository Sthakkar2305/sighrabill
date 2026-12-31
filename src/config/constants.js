export const ROUTES = {
  HOME: '/',
  ORDER: '/order',
  SHOP_MENU: '/s/:shopSlug',
  shopMenu: (slug) => `/s/${encodeURIComponent(slug)}`,
  TRACK: '/track/:orderId',
  trackOrder: (orderId) => `/track/${encodeURIComponent(orderId)}`,
  OFFLINE: '/offline',
  ADMIN: {
    ROOT: '/admin',
    LOGIN: '/admin/login',
    ORDERS: '/admin/orders',
    BILLING: '/admin/billing',
    PRODUCTS: '/admin/products',
    CATEGORIES: '/admin/categories',
    ANALYTICS: '/admin/analytics',
    QR: '/admin/qr',
    SETTINGS: '/admin/settings',
    SUPER: '/admin/super',
  },
};

export const ORDER_STATUS = {
  PENDING: 'PENDING',
  PREPARING: 'PREPARING',
  READY: 'READY',
  COMPLETED: 'COMPLETED',
  CANCELLED: 'CANCELLED',
};

export const ORDER_STATUS_META = {
  [ORDER_STATUS.PENDING]: {
    label: 'Pending',
    customerMessage: 'Order received. Waiting for confirmation.',
    tone: 'pending',
  },
  [ORDER_STATUS.PREPARING]: {
    label: 'Preparing',
    customerMessage: 'Your order is being prepared.',
    tone: 'preparing',
  },
  [ORDER_STATUS.READY]: {
    label: 'Ready',
    customerMessage: 'Ready for pickup at the counter.',
    tone: 'ready',
  },
  [ORDER_STATUS.COMPLETED]: {
    label: 'Completed',
    customerMessage: 'Order completed. Thank you!',
    tone: 'completed',
  },
  [ORDER_STATUS.CANCELLED]: {
    label: 'Cancelled',
    customerMessage: 'This order was cancelled. Please contact the counter.',
    tone: 'cancelled',
  },
};

export const PAYMENT_STATUS = {
  UNPAID: 'UNPAID',
  PAID: 'PAID',
};

export const PAYMENT_METHOD = {
  CASH: 'CASH',
  UPI: 'UPI',
  OTHER: 'OTHER',
};

export const ORDER_SOURCE = {
  QR: 'QR',
  COUNTER: 'COUNTER',
};

export const TOKEN_START_NUMBER = 101;
export const ARCHIVE_AFTER_DAYS = 30;
export const MAX_ITEM_QUANTITY = 99;
export const ORDERS_PAGE_SIZE = 25;

export const DATE_FILTERS = [
  { id: 'today', label: 'Today' },
  { id: 'yesterday', label: 'Yesterday' },
  { id: 'week', label: 'This Week' },
  { id: 'month', label: 'This Month' },
  { id: 'custom', label: 'Custom' },
  { id: 'all', label: 'All Time' },
];
