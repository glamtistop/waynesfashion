/* POST /api/inquiries/submit — public. Saves an inquiry (availability, special order, quote or message),
   then emails the store and the customer. JSON body, optional artwork as data URLs (max 3 files, 3 MB each). */
const { json, readBody, clientIp, ipHash, isJson, rateLimit } = require('../_lib/http');
const I = require('../_lib/inquiries');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' }, { Allow: 'POST' });
  if (!isJson(req)) return json(res, 415, { error: 'Unsupported request.' });
  let b;
  try { b = await readBody(req, 5 * 1024 * 1024); } catch (e) { return json(res, e.status || 400, { error: e.status === 413 ? 'Your files are too large. Please attach smaller files (3 MB max each).' : 'Invalid request.' }); }
  if (b.website) return json(res, 200, { ok: true, ref: I.newRef() }); // honeypot — bots get a fake success
  if (typeof b.elapsedMs === 'number' && b.elapsedMs < 2500) return json(res, 400, { error: 'Please take a moment to check your request, then send it again.' });
  try {
    const ip = ipHash(clientIp(req));
    if (!(await rateLimit('inq:' + ip, 8, 600))) return json(res, 429, { error: 'Too many requests from this connection. Please wait a few minutes or call 626-360-9820.' });
    const out = await I.create(b, { ipHash: ip, userAgent: (req.headers || {})['user-agent'] });
    if (out.errors) return json(res, 400, { error: 'Please add ' + out.errors.join(', ') + '.' });
    return json(res, 200, { ok: true, ref: out.ref, duplicate: !!out.duplicate, emailed: !!out.customerEmailed });
  } catch (e) {
    console.error('[inquiry] submit error', e.code || '', e.message);
    // 503 + fallback tells the browser to send the request by email instead, so it is never lost
    return json(res, 503, { error: 'Our request system is busy.', fallback: true });
  }
};
