/* /api/inquiries/admin — signed-in administrators (same login as the Christmas in DENA dashboard).
   POST {action: login|logout|me|list|get|update|retry|emails}
   GET  ?file=<id> (artwork download)  |  ?export=csv */
const { json, readBody, clientIp, ipHash, isJson, rateLimit } = require('../_lib/http');
const auth = require('../_lib/auth');
const I = require('../_lib/inquiries');
const { config } = require('../_lib/config');

const secureReq = req => !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(String((req.headers || {}).host || ''));

module.exports = async (req, res) => {
  try {
    if (!config().adminUsers.length) return json(res, 503, { error: 'Admin access is not configured. Set ADMIN_PASSWORD (or ADMIN_USERS) in Vercel.' });
    if (req.method === 'GET') {
      if (!auth.session(req)) return json(res, 401, { error: 'Please sign in.' });
      const u = new URL(req.url, 'http://x');
      if (u.searchParams.get('file')) {
        const f = await I.file(+u.searchParams.get('file') || 0);
        res.statusCode = 200;
        res.setHeader('Content-Type', f.mime);
        res.setHeader('Content-Disposition', `${u.searchParams.get('dl') ? 'attachment' : 'inline'}; filename="${f.filename.replace(/"/g, '')}"`);
        res.setHeader('Cache-Control', 'private, no-store');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox");
        return res.end(f.data);
      }
      if (u.searchParams.get('export') === 'csv') {
        res.statusCode = 200;
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="waynes-fashion-inquiries-${new Date().toISOString().slice(0, 10)}.csv"`);
        res.setHeader('Cache-Control', 'no-store');
        return res.end(await I.exportCsv());
      }
      return json(res, 400, { error: 'Unknown request.' });
    }
    if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });
    if (!isJson(req)) return json(res, 415, { error: 'Unsupported request.' });
    const b = await readBody(req);
    if (b.action === 'login') {
      if (!(await rateLimit('login:' + ipHash(clientIp(req)), 8, 900))) return json(res, 429, { error: 'Too many sign-in attempts. Please wait 15 minutes.' });
      const name = auth.checkPassword(b.password, b.name);
      if (!name) return json(res, 401, { error: 'Incorrect password.' });
      auth.issue(res, name, secureReq(req));
      return json(res, 200, { ok: true, name });
    }
    if (b.action === 'logout') { auth.clear(res, secureReq(req)); return json(res, 200, { ok: true }); }
    const who = auth.session(req);
    if (!who) return json(res, 401, { error: 'Your session has ended. Please sign in again.' });
    switch (b.action) {
      case 'me': return json(res, 200, { ok: true, name: who.name });
      case 'list': {
        await I.retryPending({ limit: 3 }).catch(() => {}); // opportunistic retry of due notifications
        return json(res, 200, await I.list(b));
      }
      case 'get': return json(res, 200, await I.get(+b.id || 0));
      case 'update': return json(res, 200, await I.update(+b.id || 0, b.fields || {}));
      case 'retry': return json(res, 200, await I.retryPending({ force: true, id: b.id ? +b.id : null }));
      case 'emails': return json(res, 200, await I.emailLog());
      default: return json(res, 400, { error: 'Unknown action.' });
    }
  } catch (e) {
    if (e.status) return json(res, e.status, { error: e.message });
    if (e.code === 'NO_DB') return json(res, 503, { error: 'The database is not connected. In Vercel: Storage → connect the Neon database → redeploy.' });
    console.error('[inquiry] admin error', e.code || '', e.message);
    return json(res, 500, { error: 'Something went wrong. Please try again.' });
  }
};
