export const env = {
  shopSlug: (import.meta.env.VITE_SHOP_SLUG || 'default').trim(),
  appName: (import.meta.env.VITE_APP_NAME || 'Order Menu').trim(),
  defaultCurrency: (import.meta.env.VITE_DEFAULT_CURRENCY || 'INR').trim(),
  defaultTimezone: (import.meta.env.VITE_DEFAULT_TIMEZONE || 'Asia/Kolkata').trim(),
};
