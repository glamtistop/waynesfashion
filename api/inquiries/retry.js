/* GET /api/inquiries/retry — Vercel Cron: re-sends inquiry notifications that failed earlier.
   Protected by CRON_SECRET (Vercel sends it as "Authorization: Bearer <CRON_SECRET>"). */
const { json } = require('../_lib/http');
const I = require('../_lib/inquiries');
const { config } = require('../_lib/config');

module.exports = async (req, res) => {
  const secret = config().cronSecret;
  if (!secret || (req.headers || {}).authorization !== 'Bearer ' + secret) return json(res, 401, { error: 'Unauthorized' });
  try { return json(res, 200, await I.retryPending({ limit: 25 })); }
  catch (e) { console.error('[inquiry] cron retry', e.message); return json(res, 500, { error: 'retry failed' }); }
};
