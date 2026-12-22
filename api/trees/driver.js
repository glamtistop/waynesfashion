/* /api/trees/driver — the delivery driver's private page (link from the admin dashboard).
   GET  ?k=TOKEN                 -> stats + delivery orders + name, ZIP, confirmation #, status of pickups (read-only)
   GET  ?k=TOKEN&csv=1           -> spreadsheet: name, ZIP, confirmation #, status for pickups, full details for deliveries
   GET  ?k=TOKEN&preview=update|ready -> sample of the email customers receive
   POST {k, action:'delivered', id, undo?} -> mark a delivery as delivered (emails the admins) */
const { json, readBody, isJson, rateLimit, clientIp, ipHash } = require('../_lib/http');
const S = require('../_lib/service');
const mail = require('../_lib/email');

const SAMPLE = { first_name: 'Sample', last_name: 'Customer', confirmation: 'DENA-XXXXXX', method: 'pickup', email: '' };

module.exports = async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    if (req.method === 'GET') {
      if (!(await S.driverOk(url.searchParams.get('k')))) {
        await rateLimit('driver:' + ipHash(clientIp(req)), 30, 900).catch(() => {});
        return json(res, 403, { error: 'This delivery link is not valid. Ask the admin for the current link.' });
      }
      if (url.searchParams.get('csv')) {
        res.statusCode = 200;
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="christmas-in-dena-registrations-${new Date().toISOString().slice(0, 10)}.csv"`);
        res.setHeader('Cache-Control', 'no-store');
        return res.end(await S.driverCsv());
      }
      const pv = url.searchParams.get('preview');
      if (pv) {
        const msg = pv === 'ready' ? mail.readyForPickup(SAMPLE) : mail.reservationUpdate(SAMPLE);
        res.statusCode = 200;
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('X-Robots-Tag', 'noindex');
        return res.end(msg.html);
      }
      return json(res, 200, await S.driverData());
    }
    if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });
    if (!isJson(req)) return json(res, 415, { error: 'Unsupported request.' });
    const b = await readBody(req);
    if (!(await S.driverOk(b.k))) return json(res, 403, { error: 'This delivery link is not valid. Ask the admin for the current link.' });
    if (b.action !== 'delivered') return json(res, 400, { error: 'Unknown action.' });
    const out = await S.driverDelivered(b.id, !!b.undo);
    return json(res, 200, { ok: true, status: out.registration.fulfillment_status, email: out.email });
  } catch (e) {
    if (e.status) return json(res, e.status, { error: e.message });
    console.error('[driver]', e);
    return json(res, 500, { error: 'Something went wrong. Please try again.' });
  }
};
