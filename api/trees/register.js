/* POST /api/trees/register — public registration endpoint. All validation and inventory checks happen here, server-side. */
const { json, readBody, clientIp, ipHash, isJson } = require('../_lib/http');
const { register } = require('../_lib/service');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' }, { Allow: 'POST' });
  if (!isJson(req)) return json(res, 415, { error: 'Unsupported request.' });
  let body;
  try { body = await readBody(req); } catch (e) { return json(res, e.status || 400, { error: 'Invalid request.' }); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return json(res, 400, { error: 'Invalid request.' });
  try {
    const ip = clientIp(req);
    const out = await register(body, { ip, ipHash: ipHash(ip) });
    return json(res, out.status, out.body);
  } catch (e) {
    console.error('[dena] register error', e.code || '', e.message);
    return json(res, 503, { code: 'UNAVAILABLE', error: 'We could not complete your registration right now. Nothing was reserved — please try again in a minute, or call 626-360-9820.' });
  }
};
