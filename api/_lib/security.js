import crypto from 'node:crypto';

export const SESSION_COOKIE_NAME = 'kite_session';
export const SESSION_MAX_AGE_SEC = 60 * 60 * 24 * 30; // 30 days

export function hashSecret(plain) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(plain), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifySecret(plain, stored) {
  if (!stored || typeof stored !== 'string' || !stored.includes(':')) {
    return false;
  }
  const [salt, expectedHex] = stored.split(':');
  if (!salt || !expectedHex) return false;
  const actualBuf = crypto.scryptSync(String(plain), salt, 64);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

export function generateSessionToken() {
  return crypto.randomBytes(32).toString('base64url');
}

export function hashSessionToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

export function extractClientHash(req, shopId) {
  const raw =
    req.headers?.['cf-connecting-ip'] ||
    req.headers?.['x-vercel-forwarded-for'] ||
    req.headers?.['x-forwarded-for'] ||
    req.headers?.['x-real-ip'] ||
    'unknown';
  const ip = String(raw).split(',')[0].trim() || 'unknown';
  return crypto
    .createHash('sha256')
    .update(`${shopId}:${ip}`)
    .digest('hex');
}

export function parseCookies(headerValue) {
  const map = {};
  if (!headerValue) return map;
  for (const part of String(headerValue).split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      map[key] = decodeURIComponent(val);
    } catch {
      map[key] = val;
    }
  }
  return map;
}

function isSecureRequest(req) {
  const proto = req.headers?.['x-forwarded-proto'];
  if (proto) return String(proto).includes('https');
  return process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);
}

export function buildSessionCookie(rawToken, req) {
  const secure = isSecureRequest(req) ? '; Secure' : '';
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_MAX_AGE_SEC}${secure}`;
}

export function buildClearSessionCookie(req) {
  const secure = isSecureRequest(req) ? '; Secure' : '';
  return `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
}

export function isSameOrigin(req) {
  const origin = req.headers?.origin;
  if (!origin) return true; // Non-CORS / same-origin CLI or navigation
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const reqHost = String(
      req.headers?.['x-forwarded-host'] || req.headers?.host || ''
    ).toLowerCase();
    return Boolean(reqHost) && originHost === reqHost;
  } catch {
    return false;
  }
}

export function isValidUuid(value) {
  return (
    typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
  );
}

export function isValidHttpUrl(value) {
  const trimmed = String(value || '').trim();
  if (!trimmed) return true;
  if (!/^https?:\/\//i.test(trimmed)) return false;
  try {
    const u = new URL(trimmed);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}
