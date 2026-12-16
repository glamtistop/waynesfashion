/* /api/trees/admin — authenticated administrator API.
   POST {action, ...}  (JSON only; SameSite=Strict session cookie)
   GET  ?export=all|delivery|ornament  -> CSV download */
const { json, readBody, clientIp, ipHash, isJson, rateLimit } = require('../_lib/http');
const auth = require('../_lib/auth');
const S = require('../_lib/service');
const { config } = require('../_lib/config');

const secureReq = req => !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(String((req.headers || {}).host || ''));

module.exports = async (req, res) => {
  try {
    if (!config().adminUsers.length) return json(res, 503, { error: 'Admin access is not configured. Set ADMIN_PASSWORD (or ADMIN_USERS) in the hosting environment.' });

    if (req.method === 'GET') {
      const who = auth.session(req);
      if (!who) return json(res, 401, { error: 'Please sign in.' });
      const url = new URL(req.url, 'http://x'), type = url.searchParams.get('export');
      const pv = url.searchParams.get('preview');
      if (pv) { // sample of a pickup notice, filled with a made-up customer
        const mail = require('../_lib/email');
        if (!mail.PICKUP_NOTICE[pv]) return json(res, 400, { error: 'Unknown preview.' });
        const m = mail.pickupNotice({ first_name: 'Jane', last_name: 'Sample', confirmation: 'DENA-SAMPLE', method: 'pickup' }, pv);
        res.statusCode = 200; res.setHeader('Content-Type', 'text/html; charset=utf-8'); res.setHeader('Cache-Control', 'no-store');
        return res.end(`<p style="font:14px Arial;padding:8px 12px;background:#ffd;margin:0"><b>Subject:</b> ${m.subject.replace(/[<>&]/g, '')}</p>` + m.html);
      }
      if (!['all', 'delivery', 'ornament'].includes(type)) return json(res, 400, { error: 'Unknown export.' });
      const csv = await S.exportCsv(type);
      const name = { all: 'christmas-in-dena-registrations', delivery: 'christmas-in-dena-delivery-list', ornament: 'christmas-in-dena-ornament-recipients' }[type];
      res.statusCode = 200;
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${name}-${new Date().toISOString().slice(0, 10)}.csv"`);
      res.setHeader('Cache-Control', 'no-store');
      return res.end(csv);
    }
    if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });
    if (!isJson(req)) return json(res, 415, { error: 'Unsupported request.' });
    const b = await readBody(req);
    const a = b.action;

    if (a === 'login') {
      const ok = await rateLimit('login:' + ipHash(clientIp(req)), 8, 900);
      if (!ok) return json(res, 429, { error: 'Too many sign-in attempts. Please wait 15 minutes.' });
      const name = auth.checkPassword(b.password, b.name);
      if (!name) return json(res, 401, { error: 'Incorrect password.' });
      auth.issue(res, name, secureReq(req));
      return json(res, 200, { ok: true, name });
    }
    if (a === 'logout') { auth.clear(res, secureReq(req)); return json(res, 200, { ok: true }); }

    const who = auth.session(req);
    if (!who) return json(res, 401, { error: 'Your session has ended. Please sign in again.' });
    auth.issue(res, who.name, secureReq(req)); // keep the session fresh while it's being used
    const actor = who.name, id = b.id;
    let out;
    switch (a) {
      case 'me': out = { ok: true, name: actor }; break;
      case 'list': out = await S.adminList(); break;
      case 'send_received': out = await S.adminSendReceived(b.ids, actor); break;
      case 'email_ok': out = await S.adminEmailOk(id, actor); break;
      case 'email_sync': out = await S.adminSyncEmails(actor); break;
      case 'retry_failed': out = await S.adminRetryFailed(actor); break;
      case 'no_email': out = await S.adminNoEmail(id, !!b.on, actor); break;
      case 'replace': out = await S.adminReplace(id, b.fields || {}, actor); break;
      case 'update': out = await S.adminUpdate(id, b.fields || {}, actor); break;
      case 'fulfillment': out = await S.adminSetFulfillment(id, b.status, actor, b.scheduledFor); break;
      case 'contacted': out = await S.adminContacted(id, !!b.contacted, actor); break;
      case 'cancel': out = await S.adminCancel(id, b.reason, actor); break;
      case 'restore': out = await S.adminRestore(id, actor); break;
      case 'inventory': out = await S.adminSetInventory(b.total, b.reason, actor); break;
      case 'setting': out = await S.adminSetting(b.key, b.value, actor); break;
      case 'ornament_select': out = await S.adminOrnamentSelect(id, !!b.selected, actor); break;
      case 'ornament_update': out = await S.adminOrnamentUpdate(id, b.status, b.personalization, actor); break;
      case 'resend': out = await S.adminResend(id, actor); break;
      case 'driver_link': out = { ok: true, token: await S.driverToken(!!b.regenerate) }; break;
      case 'send_pickup': out = await S.adminSendPickupNotice(b.ids, b.kind, actor); break;
      case 'send_ready': out = await S.adminSendReady(b.ids, actor); break;
      case 'send_update': out = await S.adminSendUpdate(!!b.resend, actor); break;
      case 'delete': out = await S.adminDelete(id, b.confirm, actor); break;
      case 'purge': out = await S.adminPurge(b.confirm, { launchReset: !!b.launchReset }, actor); break;
      default: return json(res, 400, { error: 'Unknown action.' });
    }
    return json(res, 200, out);
  } catch (e) {
    if (e.status) return json(res, e.status, { error: e.message });
    if (e.code === 'NO_DB') return json(res, 503, { error: 'The database is not connected yet. In Vercel: Storage → create a Neon database → connect it to this project → redeploy.' });
    console.error('[dena] admin error', e.code || '', e.message);
    if (/^(ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ETIMEDOUT|28P01|28000|3D000)$/.test(String(e.code)) || /certificate|timeout/i.test(e.message))
      return json(res, 503, { error: 'Can’t connect to the database (' + e.code + '). Check the database connection in Vercel, then redeploy.' });
    return json(res, 500, { error: 'Something went wrong. Please try again.' });
  }
};
