/* GET /api/inquiries/retry — Vercel Cron: re-sends inquiry notifications that failed earlier
   (Wayne's Fashion inquiries and Swift Brew event inquiries).
   Protected by CRON_SECRET (Vercel sends it as "Authorization: Bearer <CRON_SECRET>"). */
const { json } = require('../_lib/http');
const I = require('../_lib/inquiries');
const SB = require('../_lib/swiftbrew');
const { config } = require('../_lib/config');

module.exports = async (req, res) => {
  const secret = config().cronSecret;
  if (!secret || (req.headers || {}).authorization !== 'Bearer ' + secret) return json(res, 401, { error: 'Unauthorized' });
  try {
    const out = await I.retryPending({ limit: 25 });
    out.swiftBrew = await SB.retryPending({ limit: 25 }).catch(e => ({ error: e.message }));
    return json(res, 200, out);
  }
  catch (e) { console.error('[inquiry] cron retry', e.message); return json(res, 500, { error: 'retry failed' }); }
};
