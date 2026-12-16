/* Postgres connection, schema and transaction helper. Works with Neon / Vercel Postgres / Supabase / any Postgres. */
const { Pool } = require('pg');
const { config, EVENT } = require('./config');

let pool = null, ready = null;

function getPool() {
  if (pool) return pool;
  const cs = config().databaseUrl;
  if (!cs) { const e = new Error('Database is not configured (DATABASE_URL).'); e.code = 'NO_DB'; throw e; }
  const local = /localhost|127\.0\.0\.1/.test(cs);
  const opts = { connectionString: cs, max: 4, idleTimeoutMillis: 10000, connectionTimeoutMillis: 8000 };
  if (!local && !/sslmode=/.test(cs)) opts.ssl = { rejectUnauthorized: process.env.PGSSL_NO_VERIFY !== '1' };
  pool = new Pool(opts);
  pool.on('error', () => {}); // idle client errors must not crash the function
  return pool;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS dena_settings (
  id INT PRIMARY KEY CHECK (id = 1),
  total_inventory INT NOT NULL CHECK (total_inventory >= 0),
  registration_open BOOLEAN NOT NULL DEFAULT TRUE,
  banner_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  low_stock_notified BOOLEAN NOT NULL DEFAULT FALSE,
  full_notified BOOLEAN NOT NULL DEFAULT FALSE,
  ornaments_full_notified BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO dena_settings (id, total_inventory) VALUES (1, ${EVENT.initialInventory}) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS dena_registrations (
  id SERIAL PRIMARY KEY,
  confirmation TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  email TEXT NOT NULL,
  email_norm TEXT NOT NULL,
  phone TEXT NOT NULL,
  phone_norm TEXT NOT NULL,
  zip TEXT NOT NULL,
  method TEXT NOT NULL CHECK (method IN ('pickup','delivery')),
  street TEXT, unit TEXT, city TEXT, state TEXT, delivery_zip TEXT,
  address_norm TEXT,
  lat DOUBLE PRECISION, lng DOUBLE PRECISION, distance_miles DOUBLE PRECISION,
  address_verified BOOLEAN,
  geocode_source TEXT,
  reservation_status TEXT NOT NULL DEFAULT 'active' CHECK (reservation_status IN ('active','canceled')),
  fulfillment_status TEXT NOT NULL CHECK (fulfillment_status IN ('awaiting_pickup','delivery_requested','delivery_scheduled','picked_up','delivered')),
  delivery_scheduled_for TEXT,
  contacted_at TIMESTAMPTZ,
  fulfilled_at TIMESTAMPTZ,
  canceled_at TIMESTAMPTZ,
  cancel_reason TEXT,
  ornament_selected BOOLEAN NOT NULL DEFAULT FALSE,
  ornament_status TEXT NOT NULL DEFAULT 'none' CHECK (ornament_status IN ('none','selected','contacted','personalization_received','in_production','completed')),
  ornament_personalization TEXT,
  notes TEXT,
  email_status TEXT NOT NULL DEFAULT 'pending',
  update_sent_at TIMESTAMPTZ,
  idempotency_key TEXT UNIQUE,
  ip_hash TEXT
);
ALTER TABLE dena_registrations ADD COLUMN IF NOT EXISTS update_sent_at TIMESTAMPTZ;
ALTER TABLE dena_registrations ADD COLUMN IF NOT EXISTS ready_sent_at TIMESTAMPTZ;
ALTER TABLE dena_registrations ADD COLUMN IF NOT EXISTS pickup_today_sent_at TIMESTAMPTZ;
ALTER TABLE dena_registrations ADD COLUMN IF NOT EXISTS pickup_now_sent_at TIMESTAMPTZ;
ALTER TABLE dena_registrations ADD COLUMN IF NOT EXISTS pickup_tomorrow_sent_at TIMESTAMPTZ;
ALTER TABLE dena_settings ADD COLUMN IF NOT EXISTS driver_token TEXT;
ALTER TABLE dena_registrations ADD COLUMN IF NOT EXISTS needs_stand BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE dena_registrations ADD COLUMN IF NOT EXISTS stand_bowl BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE dena_registrations ADD COLUMN IF NOT EXISTS email_error TEXT;
ALTER TABLE dena_registrations ADD COLUMN IF NOT EXISTS canceled_by TEXT;
ALTER TABLE dena_registrations ADD COLUMN IF NOT EXISTS no_email BOOLEAN NOT NULL DEFAULT FALSE;
UPDATE dena_registrations SET no_email = TRUE WHERE email_status = 'not sent (added by admin)' AND NOT no_email;
CREATE UNIQUE INDEX IF NOT EXISTS dena_active_email ON dena_registrations (email_norm) WHERE reservation_status = 'active';
CREATE UNIQUE INDEX IF NOT EXISTS dena_active_phone ON dena_registrations (phone_norm) WHERE reservation_status = 'active';
CREATE UNIQUE INDEX IF NOT EXISTS dena_active_address ON dena_registrations (address_norm) WHERE reservation_status = 'active' AND address_norm IS NOT NULL;

CREATE TABLE IF NOT EXISTS dena_audit (
  id SERIAL PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  registration_id INT,
  inventory_before INT,
  inventory_after INT,
  details TEXT
);
UPDATE dena_registrations g SET canceled_by = a.actor FROM dena_audit a
  WHERE g.reservation_status = 'canceled' AND g.canceled_by IS NULL AND a.action = 'cancel' AND a.registration_id = g.id;
UPDATE dena_registrations g SET canceled_by = a.actor FROM dena_audit a
  WHERE g.reservation_status = 'canceled' AND g.canceled_by IS NULL AND a.action = 'replace' AND a.details LIKE '#' || g.id || ' %';

-- Website inquiries: availability questions, special orders, custom quotes and contact messages
CREATE TABLE IF NOT EXISTS wf_inquiries (
  id SERIAL PRIMARY KEY,
  ref TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  kind TEXT NOT NULL CHECK (kind IN ('availability','special-order','quote','general')),
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','in_progress','responded','closed','spam')),
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT,
  category TEXT, item TEXT, brand TEXT, size_color TEXT, quantity INT, needed_by TEXT, budget TEXT,
  message TEXT, customization TEXT, delivery_pref TEXT, reach_by TEXT, use_type TEXT,
  source_page TEXT, source_title TEXT, user_agent TEXT, ip_hash TEXT,
  notify_status TEXT NOT NULL DEFAULT 'pending',
  notify_attempts INT NOT NULL DEFAULT 0,
  notify_next_at TIMESTAMPTZ,
  notify_last_error TEXT,
  customer_email_status TEXT NOT NULL DEFAULT 'pending',
  admin_notes TEXT,
  idempotency_key TEXT UNIQUE
);
CREATE INDEX IF NOT EXISTS wf_inquiries_created ON wf_inquiries (created_at DESC);
CREATE TABLE IF NOT EXISTS wf_inquiry_files (
  id SERIAL PRIMARY KEY,
  inquiry_id INT NOT NULL REFERENCES wf_inquiries(id) ON DELETE CASCADE,
  filename TEXT NOT NULL, mime TEXT NOT NULL, size INT NOT NULL, data BYTEA NOT NULL
);
CREATE TABLE IF NOT EXISTS wf_email_log (
  id SERIAL PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  inquiry_id INT REFERENCES wf_inquiries(id) ON DELETE CASCADE,
  kind TEXT NOT NULL, recipients TEXT, subject TEXT, status TEXT NOT NULL, error TEXT, attempt INT
);

-- Swift Brew (coffee, latte & matcha events) — event inquiries hosted on waynesfashion.com/swift-brew
CREATE TABLE IF NOT EXISTS sb_inquiries (
  id SERIAL PRIMARY KEY,
  ref TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','contacted','quote_sent','awaiting_confirmation','booked','completed','declined')),
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  name TEXT NOT NULL, organization TEXT, email TEXT NOT NULL, phone TEXT NOT NULL,
  event_type TEXT NOT NULL, event_date DATE NOT NULL, alt_date DATE, start_time TEXT NOT NULL, end_time TEXT NOT NULL,
  location TEXT NOT NULL, guests INT NOT NULL, beverages TEXT NOT NULL, budget TEXT, setting TEXT NOT NULL,
  details TEXT, contact_method TEXT NOT NULL,
  source_page TEXT, user_agent TEXT, ip_hash TEXT,
  notify_status TEXT NOT NULL DEFAULT 'pending',
  notify_attempts INT NOT NULL DEFAULT 0,
  notify_next_at TIMESTAMPTZ,
  notify_last_error TEXT,
  customer_email_status TEXT NOT NULL DEFAULT 'pending',
  admin_notes TEXT,
  idempotency_key TEXT UNIQUE
);
CREATE INDEX IF NOT EXISTS sb_inquiries_created ON sb_inquiries (created_at DESC);
CREATE TABLE IF NOT EXISTS sb_comms (
  id SERIAL PRIMARY KEY,
  inquiry_id INT NOT NULL REFERENCES sb_inquiries(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  author TEXT, method TEXT NOT NULL, note TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sb_email_log (
  id SERIAL PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  inquiry_id INT REFERENCES sb_inquiries(id) ON DELETE CASCADE,
  kind TEXT NOT NULL, recipients TEXT, subject TEXT, status TEXT NOT NULL, error TEXT, attempt INT
);
CREATE TABLE IF NOT EXISTS sb_settings (
  id INT PRIMARY KEY CHECK (id = 1),
  extra_notify TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO sb_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS dena_rate_limits (
  key TEXT NOT NULL,
  window_start TIMESTAMPTZ NOT NULL,
  hits INT NOT NULL DEFAULT 0,
  PRIMARY KEY (key, window_start)
);

-- One-time update (Dec 15, 2026): raise the tree total to 60. Runs once; after that the total is only changed from the admin page.
ALTER TABLE dena_settings ADD COLUMN IF NOT EXISTS inventory_60_applied BOOLEAN NOT NULL DEFAULT FALSE;
WITH up AS (
  UPDATE dena_settings SET total_inventory = GREATEST(total_inventory, 60), inventory_60_applied = TRUE,
    full_notified = CASE WHEN total_inventory < 60 THEN FALSE ELSE full_notified END,
    low_stock_notified = CASE WHEN total_inventory < 60 THEN FALSE ELSE low_stock_notified END, updated_at = now()
  WHERE id = 1 AND NOT inventory_60_applied RETURNING total_inventory)
INSERT INTO dena_audit (actor, action, details) SELECT 'system', 'inventory', 'Total trees set to ' || total_inventory || ' (site update)' FROM up;
`;

async function db() {
  const p = getPool();
  if (!ready) {
    ready = (async () => {
      const c = await p.connect();
      try {
        // advisory lock so two cold starts don't race on CREATE TABLE
        await c.query('SELECT pg_advisory_lock(771225)');
        await c.query(SCHEMA);
      } finally {
        await c.query('SELECT pg_advisory_unlock(771225)').catch(() => {});
        c.release();
      }
    })().catch(e => { ready = null; throw e; });
  }
  await ready;
  return p;
}

async function tx(fn) {
  const p = await db();
  const c = await p.connect();
  try {
    await c.query('BEGIN');
    const out = await fn(c);
    await c.query('COMMIT');
    return out;
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

async function query(text, params) { const p = await db(); return p.query(text, params); }

async function close() { if (pool) { const p = pool; pool = null; ready = null; await p.end(); } }

module.exports = { db, tx, query, close };
