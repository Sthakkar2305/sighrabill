import { neon } from '@neondatabase/serverless';

let cachedUrl = null;
let cachedSql = null;

export function getDatabaseUrl() {
  return (
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    ''
  ).trim();
}

export function getSql() {
  const url = getDatabaseUrl();
  if (!url) {
    const err = new Error('Database is not configured. Set DATABASE_URL in .env.local or Vercel.');
    err.statusCode = 503;
    throw err;
  }
  if (cachedSql && cachedUrl === url) {
    return cachedSql;
  }
  cachedUrl = url;
  cachedSql = neon(url);
  return cachedSql;
}

export function mapPgError(error) {
  const code = error?.code;
  const msg = error?.message || 'Database request failed.';
  if (code === '23505') {
    return { status: 409, message: 'A record with this name already exists.' };
  }
  if (code === '23503') {
    return { status: 409, message: 'Cannot delete this category while products are still assigned to it.' };
  }
  if (code === '23514' || code === '22023' || code === '22P02') {
    return { status: 400, message: msg };
  }
  if (code === '40001') {
    return { status: 409, message: msg };
  }
  if (code === '42501') {
    return { status: 403, message: msg };
  }
  if (code === 'P0002') {
    return { status: 404, message: msg };
  }
  if (code === 'P0429') {
    return { status: 429, message: msg };
  }
  if (code === 'P0001') {
    return { status: 409, message: msg };
  }
  return { status: error?.statusCode || 500, message: msg };
}
