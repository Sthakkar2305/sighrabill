import { apiRequest } from './api';
import { isValidHttpUrl } from './catalog';

export async function savePaymentQrUrl({ url }) {
  const cleanUrl = (url || '').trim() || null;
  if (!isValidHttpUrl(cleanUrl)) {
    throw new Error('Payment QR URL must start with http:// or https://');
  }
  const data = await apiRequest('/api/admin/payment-qr', {
    method: 'POST',
    body: { payment_qr_url: cleanUrl },
  });
  return data?.payment_qr_url ?? cleanUrl;
}
