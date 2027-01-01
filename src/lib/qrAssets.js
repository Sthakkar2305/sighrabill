import { apiRequest } from './api';
import { isValidHttpUrl } from './catalog';

export async function savePaymentQrConfig({ url, upiId }) {
  const payload = {};
  if (url !== undefined) {
    const cleanUrl = (url || '').trim() || null;
    if (!isValidHttpUrl(cleanUrl)) {
      throw new Error('Payment QR URL must start with http:// or https://');
    }
    payload.payment_qr_url = cleanUrl;
  }
  if (upiId !== undefined) {
    const cleanUpi = (upiId || '').trim() || null;
    if (cleanUpi && !/^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9.-]{2,32}$/.test(cleanUpi)) {
      throw new Error('Enter a valid UPI ID (e.g. shopname@okicici).');
    }
    payload.upi_id = cleanUpi;
  }
  return apiRequest('/api/admin/payment-qr', {
    method: 'POST',
    body: payload,
  });
}

export async function savePaymentQrUrl({ url }) {
  const data = await savePaymentQrConfig({ url });
  return data?.payment_qr_url ?? ((url || '').trim() || null);
}
