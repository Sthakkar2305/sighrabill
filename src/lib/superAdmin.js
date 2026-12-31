import { apiRequest } from './api';

export async function fetchSuperOverview() {
  return apiRequest('/api/admin/super/overview');
}

export async function fetchSuperUsers() {
  return apiRequest('/api/admin/super/users');
}

export async function createSuperUser({ email, password, role, shopId }) {
  return apiRequest('/api/admin/super/users', {
    method: 'POST',
    body: {
      email: email.trim(),
      password,
      role,
      shop_id: shopId,
    },
  });
}

export async function updateSuperUser({ id, email, password, role, shopId }) {
  const body = { role, shop_id: shopId };
  if (email !== undefined) body.email = email.trim();
  if (password) body.password = password;
  return apiRequest(`/api/admin/super/users/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body,
  });
}

export async function deleteSuperUser(id) {
  return apiRequest(`/api/admin/super/users/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function revokeSuperUserSessions(id) {
  return apiRequest(
    `/api/admin/super/users/${encodeURIComponent(id)}/revoke-sessions`,
    { method: 'POST' }
  );
}

export async function createSuperShop(payload) {
  return apiRequest('/api/admin/super/shops', {
    method: 'POST',
    body: payload,
  });
}

export async function updateSuperShop(id, payload) {
  return apiRequest(`/api/admin/super/shops/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: payload,
  });
}

export async function deleteSuperShop(id) {
  return apiRequest(`/api/admin/super/shops/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}
