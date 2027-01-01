import { apiRequest } from './api';

export function normalizePrice(value) {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return null;
  return Number(num.toFixed(2));
}

export function isValidHttpUrl(value) {
  const trimmed = (value || '').trim();
  if (!trimmed) return true;
  if (!/^https?:\/\//i.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export async function fetchCategories() {
  return apiRequest('/api/admin/categories');
}

export async function fetchItemCategoryRefs() {
  return apiRequest('/api/admin/items?refsOnly=1');
}

export async function createCategory({ name, sortOrder = 0 }) {
  return apiRequest('/api/admin/categories', {
    method: 'POST',
    body: { name: name.trim(), sortOrder },
  });
}

export async function updateCategory({ id, name, sortOrder }) {
  return apiRequest(`/api/admin/categories/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: { name: name.trim(), sortOrder },
  });
}

export async function deleteCategory({ id }) {
  return apiRequest(`/api/admin/categories/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function fetchItems() {
  return apiRequest('/api/admin/items');
}

export async function createItem({
  categoryId = null,
  name,
  costPrice = 0,
  sellingPrice,
  inStock = true,
  icon = '🛍️',
  imageUrl = null,
}) {
  const cost =
    costPrice === '' || costPrice === null || costPrice === undefined
      ? 0
      : normalizePrice(costPrice);
  const sell = normalizePrice(sellingPrice);
  if (cost === null || sell === null) {
    throw new Error('Prices must be valid non-negative numbers.');
  }
  const cleanUrl = (imageUrl || '').trim() || null;
  if (!isValidHttpUrl(cleanUrl)) {
    throw new Error('Image URL must be a valid http:// or https:// link.');
  }

  return apiRequest('/api/admin/items', {
    method: 'POST',
    body: {
      categoryId: categoryId || null,
      name: name.trim(),
      costPrice: cost,
      sellingPrice: sell,
      inStock: Boolean(inStock),
      icon: (icon || '🛍️').trim().slice(0, 16) || '🛍️',
      imageUrl: cleanUrl,
    },
  });
}

export async function updateItem({
  id,
  categoryId = null,
  name,
  costPrice = 0,
  sellingPrice,
  inStock,
  icon = '🛍️',
  imageUrl = null,
}) {
  const cost =
    costPrice === '' || costPrice === null || costPrice === undefined
      ? 0
      : normalizePrice(costPrice);
  const sell = normalizePrice(sellingPrice);
  if (cost === null || sell === null) {
    throw new Error('Prices must be valid non-negative numbers.');
  }
  const cleanUrl = (imageUrl || '').trim() || null;
  if (!isValidHttpUrl(cleanUrl)) {
    throw new Error('Image URL must be a valid http:// or https:// link.');
  }

  return apiRequest(`/api/admin/items/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: {
      categoryId: categoryId || null,
      name: name.trim(),
      costPrice: cost,
      sellingPrice: sell,
      inStock: Boolean(inStock),
      icon: (icon || '🛍️').trim().slice(0, 16) || '🛍️',
      imageUrl: cleanUrl,
    },
  });
}

export async function toggleItemStock({ id, inStock }) {
  return apiRequest(`/api/admin/items/${encodeURIComponent(id)}/stock`, {
    method: 'PATCH',
    body: { inStock: Boolean(inStock) },
  });
}

export async function deleteItem({ id }) {
  return apiRequest(`/api/admin/items/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}
