/* Small HTTP helpers shared by the API routes (Vercel Node runtime). */
const crypto = require('crypto');
const { config } = require('./config');
const { query } = require('./db');

function json(res, status, body, headers = {}) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (!headers['Cache-Control']) res.setHeader('Cache-Control', 'no-store');
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  res.end(JSON.stringify(body));
}

async function readBody(req, limit = 20000) {
  if (req.body !== undefined && req.body !== null && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body;
  if (typeof req.body === 'string') return JSON.parse(req.body || '{}');
  const chunks = []; let size = 0;
  for await (const ch of req) { size += ch.length; if (size > limit) throw Object.assign(new Error('Body too large'), { status: 413 }); chunks.push(ch); }
  const s = Buffer.concat(chunks).toString('utf8');
  return s ? JSON.parse(s) : {};
}

function clientIp(req) {
  const h = req.headers || {};
  return String(h['x-real-ip'] || (h['x-forwarded-for'] || '').split(',')[0] || (req.socket && req.socket.remoteAddress) || '').trim();
}
const ipHash = ip => crypto.createHash('sha256').update(config().hashSalt + '|' + ip).digest('hex').slice(0, 32);

/* Fixed-window rate limit stored in Postgres (works across serverless instances). Returns true if allowed. */
async function rateLimit(key, max, windowSec) {
  const start = new Date(Math.floor(Date.now() / (windowSec * 1000)) * windowSec * 1000);
  const r = await query(
    `INSERT INTO dena_rate_limits (key, window_start, hits) VALUES ($1, $2, 1)
     ON CONFLICT (key, window_start) DO UPDATE SET hits = dena_rate_limits.hits + 1 RETURNING hits`, [key, start]);
  if (Math.random() < 0.02) query(`DELETE FROM dena_rate_limits WHERE window_start < now() - interval '2 days'`).catch(() => {});
  return r.rows[0].hits <= max;
}

function parseCookies(req) {
  const out = {};
  String((req.headers || {}).cookie || '').split(';').forEach(p => { const i = p.indexOf('='); if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); });
  return out;
}

function isJson(req) { return /application\/json/i.test((req.headers || {})['content-type'] || ''); }

module.exports = { json, readBody, clientIp, ipHash, rateLimit, parseCookies, isJson };
