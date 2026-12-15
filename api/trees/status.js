/* GET /api/trees/status — public. Returns only whether registration is open (never inventory or counts). */
const { json } = require('../_lib/http');
const { publicStatus } = require('../_lib/service');
const { config } = require('../_lib/config');

module.exports = async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: 'Method not allowed' }, { Allow: 'GET' });
  try {
    const s = await publicStatus();
    return json(res, 200, { open: s.open, bannerEnabled: s.bannerEnabled, turnstileSiteKey: config().turnstileSiteKey || null },
      { 'Cache-Control': 'public, max-age=0, s-maxage=5, stale-while-revalidate=10' });
  } catch (e) {
    console.error('[dena] status error', e.code || '', e.message);
    // reason is safe to show (no secrets) and tells the site owner what to fix
    const reason = e.code === 'NO_DB' ? 'database_not_configured'
      : /password authentication|28P01|28000/.test(e.code + ' ' + e.message) ? 'database_login_failed'
      : /ENOTFOUND|EAI_AGAIN|ECONNREFUSED|timeout|ETIMEDOUT/i.test(e.code + ' ' + e.message) ? 'database_unreachable'
      : /certificate|SSL|self.signed|TLS/i.test(e.code + ' ' + e.message) ? 'database_ssl_error'
      : 'database_error';
    return json(res, 503, { open: null, reason, code: String(e.code || '').slice(0, 40) || undefined, error: 'Registration status is temporarily unavailable.' });
  }
};
