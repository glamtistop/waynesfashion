/* POST /api/swift-brew/submit — public. Saves a Swift Brew event inquiry, then emails the team and the customer.
   Spam protection: hidden honeypot field, minimum fill time, link limit and per-connection rate limits. */
const { json, readBody, clientIp, ipHash, isJson, rateLimit } = require('../_lib/http');
const SB = require('../_lib/swiftbrew');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' }, { Allow: 'POST' });
  if (!isJson(req)) return json(res, 415, { error: 'Unsupported request.' });
  let b;
  try { b = await readBody(req, 30000); } catch (e) { return json(res, e.status || 400, { error: 'Invalid request.' }); }
  if (b.website || b.company_url) return json(res, 200, { ok: true, ref: SB.newRef() }); // honeypot — bots get a fake success
  if (typeof b.elapsedMs !== 'number' || b.elapsedMs < 3000) return json(res, 400, { error: 'Please take a moment to review your details, then send again.' });
  try {
    const ip = ipHash(clientIp(req));
    if (!(await rateLimit('sb:' + ip, 6, 600))) return json(res, 429, { error: 'Too many requests from this connection. Please wait a few minutes or call (626) 537-0765.' });
    const out = await SB.create(b, { ipHash: ip, userAgent: (req.headers || {})['user-agent'] });
    if (out.errors) return json(res, 400, { error: 'Please add ' + out.errors.join(', ') + '.', fields: out.errors });
    return json(res, 200, { ok: true, ref: out.ref, duplicate: !!out.duplicate, emailed: !!out.customerEmailed });
  } catch (e) {
    console.error('[swift-brew] submit error', e.code || '', e.message);
    return json(res, 503, { error: 'Our inquiry system is temporarily unavailable. Please call or text (626) 537-0765 and we will take your details by phone.' });
  }
};
