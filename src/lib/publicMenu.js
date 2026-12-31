import { apiRequest } from './api';

export async function fetchPublicMenu(shopSlug) {
  const cleanSlug = String(shopSlug || '').trim().toLowerCase();
  if (!cleanSlug) {
    const err = new Error('Store QR link is required.');
    err.status = 400;
    throw err;
  }
  return apiRequest(`/api/public/menu?slug=${encodeURIComponent(cleanSlug)}`);
}
