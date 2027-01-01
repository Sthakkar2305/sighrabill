/**
 * One-command Neon PostgreSQL bootstrap script.
 *
 * Usage (after setting DATABASE_URL in .env.local):
 *   node neon/setup.mjs
 *
 * Optional: create/reset the owner admin account in the same step:
 *   $env:ADMIN_EMAIL="you@example.com"; $env:ADMIN_PASSWORD="StrongPassword123!"; node neon/setup.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { neon } from '@neondatabase/serverless';
import { hashSecret } from '../api/_lib/security.js';

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), '.env.local');
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = val;
  }
}

/**
 * Splits a SQL file into individual statements while respecting single-quoted
 * strings, `--` line comments, and `$$...$$` dollar-quoted PL/pgSQL blocks.
 */
function splitSqlStatements(sqlText) {
  const statements = [];
  let current = '';
  let inSingle = false;
  let inDollar = false;
  let inLineComment = false;

  for (let i = 0; i < sqlText.length; i += 1) {
    const ch = sqlText[i];
    const next = sqlText[i + 1];

    if (inLineComment) {
      if (ch === '\n') {
        inLineComment = false;
        current += ch;
      }
      continue;
    }

    if (!inSingle && !inDollar && ch === '-' && next === '-') {
      inLineComment = true;
      i += 1;
      continue;
    }

    if (!inSingle && ch === '$' && next === '$') {
      inDollar = !inDollar;
      current += '$$';
      i += 1;
      continue;
    }

    if (!inDollar && ch === "'") {
      current += ch;
      if (inSingle && next === "'") {
        current += next;
        i += 1;
      } else {
        inSingle = !inSingle;
      }
      continue;
    }

    if (!inSingle && !inDollar && ch === ';') {
      const trimmed = current.trim();
      if (trimmed) statements.push(trimmed);
      current = '';
      continue;
    }

    current += ch;
  }

  const tail = current.trim();
  if (tail) statements.push(tail);
  return statements;
}

loadEnvLocal();

const databaseUrl = (process.env.DATABASE_URL || process.env.POSTGRES_URL || '').trim();
if (!databaseUrl) {
  console.error('ERROR: DATABASE_URL is not set in .env.local or environment.');
  process.exit(1);
}

const sql = neon(databaseUrl);

async function runSqlFile(relPath) {
  const content = fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
  const statements = splitSqlStatements(content);
  console.log(`Applying ${relPath} (${statements.length} statements)...`);
  for (const stmt of statements) {
    await sql.query(stmt);
  }
}

async function upsertShopUser(shopId, email, password, role) {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !password) return;
  if (password.length < 8) {
    throw new Error(`Password for ${cleanEmail} must be at least 8 characters.`);
  }
  const passwordHash = hashSecret(password);
  const existing = await sql`
    SELECT id FROM public.users WHERE lower(btrim(email)) = ${cleanEmail} LIMIT 1
  `;
  let userId;
  if (existing[0]) {
    userId = existing[0].id;
    await sql`
      UPDATE public.users SET password_hash = ${passwordHash} WHERE id = ${userId}::UUID
    `;
  } else {
    const [created] = await sql`
      INSERT INTO public.users (email, password_hash)
      VALUES (${cleanEmail}, ${passwordHash})
      RETURNING id
    `;
    userId = created.id;
  }

  await sql`
    INSERT INTO public.shop_members (shop_id, user_id, role)
    VALUES (${shopId}::UUID, ${userId}::UUID, ${role})
    ON CONFLICT (shop_id, user_id) DO UPDATE SET role = ${role}
  `;
  console.log(`Account ready [${role}]: ${cleanEmail}`);
}

async function main() {
  await runSqlFile('neon/schema.sql');
  await runSqlFile('neon/migrations/002_super_admin_licensing.sql');
  await runSqlFile('neon/migrations/003_professional_bills_and_returns.sql');
  await runSqlFile('neon/migrations/004_upi_id.sql');
  await runSqlFile('neon/seed.sql');

  const shopSlug = (process.env.VITE_SHOP_SLUG || 'default').trim();
  const [shop] = await sql`SELECT id FROM public.shops WHERE slug = ${shopSlug} LIMIT 1`;
  if (!shop) throw new Error(`Shop slug "${shopSlug}" not found.`);

  const superEmail = process.env.SUPER_ADMIN_EMAIL || '';
  const superPassword = process.env.SUPER_ADMIN_PASSWORD || '';
  if (superEmail && superPassword) {
    await upsertShopUser(shop.id, superEmail, superPassword, 'super_admin');
  }

  const adminEmail = process.env.ADMIN_EMAIL || '';
  const adminPassword = process.env.ADMIN_PASSWORD || '';
  if (adminEmail && adminPassword) {
    await upsertShopUser(shop.id, adminEmail, adminPassword, 'admin');
  }

  if ((!superEmail || !superPassword) && (!adminEmail || !adminPassword)) {
    console.log('No account env vars provided (set SUPER_ADMIN_EMAIL/PASSWORD or ADMIN_EMAIL/PASSWORD).');
  }

  console.log('Neon PostgreSQL setup completed successfully!');
}

main().catch((err) => {
  console.error('Setup failed:', err.message);
  process.exit(1);
});
