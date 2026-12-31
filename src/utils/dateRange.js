import { env } from '../config/env';

/**
 * Formats a Date as YYYY-MM-DD in the given IANA timezone (e.g. Asia/Kolkata).
 */
export function getLocalDateString(date = new Date(), timezone = env.defaultTimezone) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const y = parts.find((p) => p.type === 'year')?.value;
  const m = parts.find((p) => p.type === 'month')?.value;
  const d = parts.find((p) => p.type === 'day')?.value;
  return `${y}-${m}-${d}`;
}

function addDaysToIsoDate(isoDate, deltaDays) {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

/**
 * Resolves a preset date filter into inclusive `{ startDate, endDate }` ISO dates
 * aligned with `orders.token_date` in the shop timezone.
 */
export function resolveDateFilter(
  filterId,
  { timezone = env.defaultTimezone, customStart = '', customEnd = '' } = {}
) {
  const today = getLocalDateString(new Date(), timezone);

  switch (filterId) {
    case 'today':
      return { startDate: today, endDate: today };
    case 'yesterday': {
      const yesterday = addDaysToIsoDate(today, -1);
      return { startDate: yesterday, endDate: yesterday };
    }
    case 'week': {
      const [y, m, d] = today.split('-').map(Number);
      const dayOfWeek = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0=Sun..6=Sat
      const diffFromMonday = (dayOfWeek + 6) % 7;
      return { startDate: addDaysToIsoDate(today, -diffFromMonday), endDate: today };
    }
    case 'month':
      return { startDate: `${today.slice(0, 7)}-01`, endDate: today };
    case 'custom':
      return {
        startDate: customStart || null,
        endDate: customEnd || null,
      };
    case 'all':
    default:
      return { startDate: null, endDate: null };
  }
}
