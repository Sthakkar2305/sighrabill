import { env } from '../config/env';
import { apiRequest } from './api';

export async function fetchPublicMenu(shopSlug = env.shopSlug) {
  return apiRequest(`/api/public/menu?slug=${encodeURIComponent(shopSlug)}`);
}
