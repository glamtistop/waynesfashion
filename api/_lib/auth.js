/* Server-side admin authentication: password(s) from environment variables, signed HttpOnly session cookie. */
const crypto = require('crypto');
const { config } = require('./config');
const { parseCookies } = require('./http');

const COOKIE = 'dena_admin';
/* stays signed in on this device until Sign out (renewed on every use) */
const TTL_MS = 365 * 24 * 60 * 60 * 1000;

function secret() {
  const c = config();
  if (c.sessionSecret) return c.sessionSecret;
  // Fallback: derived from the admin credentials + DB URL (set SESSION_SECRET in production for independent rotation).
  return crypto.createHash('sha256').update('dena|' + c.adminUsers.map(u => u.name + ':' + u.password).join(';') + '|' + c.databaseUrl).digest('hex');
}
const b64 = s => Buffer.from(s).toString('base64url');
const sign = payload => crypto.createHmac('sha256', secret()).update(payload).digest('base64url');
function safeEq(a, b) {
  const x = crypto.createHash('sha256').update(String(a)).digest(), y = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
}

/* -> user name or null */
function checkPassword(password, name) {
  const users = config().adminUsers, want = String(name || '').trim().toLowerCase();
  let match = null;
  for (const u of users) { // check every user (constant work) — name picks the account when several share a password
    if (safeEq(password || '', u.password) && (!match || u.name.toLowerCase() === want)) match = u.name;
  }
  // shared ADMIN_PASSWORD: record the name the person typed so the activity log shows who did what
  const typed = String(name || '').replace(/[^\p{L}\p{N} .'-]/gu, '').trim().slice(0, 40);
  if (match === 'Admin' && typed) return typed;
  return match;
}

function issue(res, name, secure) {
  const payload = b64(JSON.stringify({ n: name, e: Date.now() + TTL_MS }));
  res.setHeader('Set-Cookie', `${COOKIE}=${payload}.${sign(payload)}; Path=/api; HttpOnly; SameSite=Strict; Max-Age=${TTL_MS / 1000}${secure ? '; Secure' : ''}`);
}
function clear(res, secure) {
  // clear the shared /api cookie and any older /api/trees one
  res.setHeader('Set-Cookie', ['/api', '/api/trees'].map(p => `${COOKIE}=; Path=${p}; HttpOnly; SameSite=Strict; Max-Age=0${secure ? '; Secure' : ''}`));
}

/* -> { name } or null */
function session(req) {
  if (!config().adminUsers.length) return null;
  const v = parseCookies(req)[COOKIE];
  if (!v || !v.includes('.')) return null;
  const [payload, sig] = v.split('.');
  if (!safeEq(sig, sign(payload))) return null;
  try {
    const d = JSON.parse(Buffer.from(payload, 'base64url').toString());
    if (!d.e || d.e < Date.now()) return null;
    return { name: d.n };
  } catch { return null; }
}

module.exports = { checkPassword, issue, clear, session };
