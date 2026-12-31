/**
 * Tiny zero-dependency fetch wrapper for our Vercel/Vite serverless API (`/api/*`).
 * Uses HttpOnly session cookies — DATABASE_URL never touches the browser.
 */
export async function apiRequest(path, { method = 'GET', body } = {}) {
  const headers = {};
  const init = {
    method,
    credentials: 'include',
    headers,
  };

  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }

  let response;
  try {
    response = await fetch(path, init);
  } catch {
    const err = new Error('Network error. Check your internet connection.');
    err.status = 0;
    throw err;
  }

  let data = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    data = await response.json().catch(() => null);
  }

  if (!response.ok) {
    const err = new Error(data?.error || `Request failed (${response.status})`);
    err.status = response.status;
    err.data = data;
    throw err;
  }

  return data;
}
