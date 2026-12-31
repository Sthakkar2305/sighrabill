import { env } from '../config/env';

const currencyFormatters = new Map();

function getCurrencyFormatter(currency) {
  const code = currency || env.defaultCurrency;
  if (!currencyFormatters.has(code)) {
    currencyFormatters.set(
      code,
      new Intl.NumberFormat(code === 'INR' ? 'en-IN' : 'en-US', {
        style: 'currency',
        currency: code,
        minimumFractionDigits: 0,
        maximumFractionDigits: 2,
      })
    );
  }
  return currencyFormatters.get(code);
}

export function formatCurrency(amount, currency = env.defaultCurrency) {
  const numeric = Number(amount);
  const safe = Number.isFinite(numeric) ? numeric : 0;
  return getCurrencyFormatter(currency).format(safe);
}

export function formatToken(tokenNumber) {
  if (tokenNumber === null || tokenNumber === undefined || tokenNumber === '') {
    return '#---';
  }
  return `#${tokenNumber}`;
}

export function formatDateTime(value, timezone = env.defaultTimezone) {
  if (!value) return '—';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: timezone,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function formatTime(value, timezone = env.defaultTimezone) {
  if (!value) return '—';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function calculateProfit(sellingPrice, costPrice) {
  const sell = Number(sellingPrice) || 0;
  const cost = Number(costPrice) || 0;
  return Number((sell - cost).toFixed(2));
}

export function calculateMarginPercent(sellingPrice, costPrice) {
  const sell = Number(sellingPrice) || 0;
  if (sell <= 0) return 0;
  const profit = calculateProfit(sell, costPrice);
  return Number(((profit / sell) * 100).toFixed(1));
}
