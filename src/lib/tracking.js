import { apiRequest } from './api';

export async function fetchPublicOrderTracking(orderId) {
  try {
    return await apiRequest(
      `/api/public/track?orderId=${encodeURIComponent(orderId)}`
    );
  } catch (err) {
    if (err.status === 404) return null;
    throw err;
  }
}
