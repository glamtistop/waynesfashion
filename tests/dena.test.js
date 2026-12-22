/* End-to-end tests for Christmas in DENA against a real Postgres database and the real API handlers.
   Requires TEST_DATABASE_ADMIN_URL (a Postgres URL whose user can CREATE DATABASE), e.g.
     TEST_DATABASE_ADMIN_URL=postgres://postgres@localhost:5433/postgres npm test
   Email (Resend) and geocoding (Census / OpenStreetMap) are replaced by local mock servers. */
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const { spawn } = require('child_process');
const path = require('path');
const { Client } = require('pg');

const ADMIN_URL = process.env.TEST_DATABASE_ADMIN_URL;
const DB_NAME = 'dena_test_' + process.pid;
const PORT = 3200 + (process.pid % 500), MOCK_PORT = PORT + 1;
const BASE = `http://localhost:${PORT}`;
const PW = 'correct horse battery';

const sent = []; let failEmails = false;
function mockServer() {
  return http.createServer((req, res) => {
    let b = ''; req.on('data', c => { b += c; }); req.on('end', () => {
      const u = new URL(req.url, 'http://x');
      if (u.pathname === '/emails/batch') {
        if (failEmails) { res.writeHead(500); return res.end('{"message":"boom"}'); }
        sent.push(...JSON.parse(b)); res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end('{"data":[]}');
      }
      if (u.pathname === '/emails' && req.method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ object: 'list', has_more: false, data: [
          { id: 'e1', to: ['synced.ok@example.com'], last_event: 'delivered' }, { id: 'e2', to: ['still.bad@example.com'], last_event: 'bounced' }] }));
      }
      if (u.pathname === '/emails') {
        if (failEmails) { res.writeHead(500); return res.end('{"message":"boom"}'); }
        if (/bounce422@/.test(b)) { res.writeHead(422); return res.end('{"name":"validation_error","message":"Invalid `to` field. The email address needs to follow the `email@example.com` format."}'); }
        if (/sandbox403@/.test(b)) { res.writeHead(403); return res.end('{"name":"validation_error","message":"You can only send testing emails to your own email address"}'); }
        sent.push(JSON.parse(b)); res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end('{"id":"x"}');
      }
      const addr = u.searchParams.get('address') || u.searchParams.get('q') || '';
      if (/Unavailable/i.test(addr)) { res.writeHead(500); return res.end(); }
      if (u.pathname === '/census') {
        const coords = /Far Away/i.test(addr) ? { x: -118.5, y: 34.3 } : /Nowhere|Census Miss/i.test(addr) ? null : { x: -118.131, y: 34.188 };
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ result: { addressMatches: coords ? [{ coordinates: coords, matchedAddress: addr.toUpperCase() }] : [] } }));
      }
      if (u.pathname === '/osm') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify(/Census Miss/i.test(addr) ? [{ lat: '34.17', lon: '-118.15', display_name: addr }] : []));
      }
      res.writeHead(404); res.end();
    });
  });
}

let server, mock, n = 0;
const person = (o = {}) => { n++; return { firstName: 'Test', lastName: 'Person' + n.toString(26).replace(/\d/g, d => 'abcdefghij'[d]), email: `person${n}@example.com`, phone: `626555${String(1000 + n).slice(-4)}`, zip: '91001', method: 'pickup', needsStand: 'no', acknowledged: true, elapsedMs: 5000, ...o }; };
async function post(url, body, headers = {}) {
  const r = await fetch(BASE + url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-real-ip': '10.0.' + (n % 250) + '.' + (Math.random() * 250 | 0), ...headers }, body: JSON.stringify(body) });
  let j = null; const t = await r.text(); try { j = JSON.parse(t); } catch { j = t; }
  return { status: r.status, body: j, headers: r.headers };
}
const reg = (o, h) => post('/api/trees/register', person(o), h);
let cookie = '';
const admin = (action, body = {}) => post('/api/trees/admin', { action, ...body }, { cookie });
const status = async () => (await fetch(BASE + '/api/trees/status')).json();
async function sql(q, p) { const c = new Client({ connectionString: dbUrl() }); await c.connect(); try { return (await c.query(q, p)).rows; } finally { await c.end(); } }
const dbUrl = () => ADMIN_URL.replace(/\/[^/?]*(\?|$)/, '/' + DB_NAME + '$1');
const wait = ms => new Promise(r => setTimeout(r, ms));
async function emailsWhere(fn, ms = 1500) { const t = Date.now(); while (Date.now() - t < ms) { const m = sent.filter(fn); if (m.length) return m; await wait(50); } return sent.filter(fn); }

test.before(async () => {
  if (!ADMIN_URL) throw new Error('Set TEST_DATABASE_ADMIN_URL');
  const c = new Client({ connectionString: ADMIN_URL }); await c.connect();
  await c.query(`DROP DATABASE IF EXISTS ${DB_NAME}`); await c.query(`CREATE DATABASE ${DB_NAME}`); await c.end();
  mock = mockServer(); await new Promise(r => mock.listen(MOCK_PORT, r));
  server = spawn(process.execPath, [path.join(__dirname, '..', 'scripts', 'dev-server.js'), String(PORT)], {
    env: { ...process.env, DATABASE_URL: dbUrl(), ADMIN_PASSWORD: PW, SESSION_SECRET: 'test-secret', RESEND_API_KEY: 're_test',
      RESEND_API_URL: `http://localhost:${MOCK_PORT}/emails`, ADMIN_NOTIFY_EMAIL: 'owner@example.com, staff@example.com',
      CENSUS_GEOCODER_URL: `http://localhost:${MOCK_PORT}/census`, NOMINATIM_URL: `http://localhost:${MOCK_PORT}/osm`, GEOCODE_DISABLED: '', EMAIL_DNS_CHECK: 'off' },
    stdio: ['ignore', 'pipe', 'pipe'] });
  server.stderr.on('data', d => { if (process.env.DEBUG) process.stderr.write(d); });
  for (let i = 0; i < 50; i++) { try { await fetch(BASE + '/api/trees/status'); break; } catch { await wait(100); } }
});
test.after(async () => {
  server && server.kill(); mock && mock.close();
  await wait(200);
  const c = new Client({ connectionString: ADMIN_URL }); await c.connect(); await c.query(`DROP DATABASE IF EXISTS ${DB_NAME} WITH (FORCE)`); await c.end();
});

test('public status exposes only open/closed — never counts', async () => {
  const s = await status();
  assert.equal(s.open, true);
  assert.deepEqual(Object.keys(s).sort(), ['bannerEnabled', 'open', 'turnstileSiteKey']);
  assert.equal((await sql('SELECT total_inventory FROM dena_settings'))[0].total_inventory, 60, 'initial private inventory is exactly 60');
});

test('admin API requires authentication', async () => {
  assert.equal((await admin('list')).status, 401);
  assert.equal((await post('/api/trees/admin', { action: 'login', password: 'wrong' })).status, 401);
  assert.equal((await fetch(BASE + '/api/trees/admin?export=all')).status, 401);
  const forged = 'dena_admin=' + Buffer.from(JSON.stringify({ n: 'X', e: Date.now() + 1e7 })).toString('base64url') + '.AAAA';
  assert.equal((await post('/api/trees/admin', { action: 'list' }, { cookie: forged })).status, 401, 'forged cookie rejected');
  const r = await post('/api/trees/admin', { action: 'login', password: PW, name: 'Wayne' });
  assert.equal(r.status, 200);
  const sc = r.headers.get('set-cookie');
  assert.match(sc, /HttpOnly/); assert.match(sc, /SameSite=Strict/);
  assert.ok(+/Max-Age=(\d+)/.exec(sc)[1] >= 300 * 86400, 'stays signed in until sign out');
  cookie = sc.split(';')[0];
  assert.equal((await admin('me')).body.name, 'Wayne');
  const form = await fetch(BASE + '/api/trees/admin', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', cookie }, body: 'action=list' });
  assert.equal(form.status, 415, 'non-JSON (cross-site form) posts are refused');
});

test('required-field and format validation (server-side)', async () => {
  const r = await post('/api/trees/register', { method: 'delivery', elapsedMs: 5000 });
  assert.equal(r.status, 422);
  for (const f of ['firstName', 'lastName', 'email', 'phone', 'zip', 'street', 'city', 'deliveryZip', 'acknowledged']) assert.ok(r.body.errors[f], 'missing error for ' + f);
  const bad = await reg({ email: 'nope', phone: '555-1212', zip: '9100' });
  assert.equal(bad.status, 422); assert.ok(bad.body.errors.email && bad.body.errors.phone && bad.body.errors.zip);
  assert.equal((await reg({ acknowledged: false })).body.errors.acknowledged !== undefined, true);
  assert.equal((await sql('SELECT count(*)::int n FROM dena_registrations'))[0].n, 0, 'failed submissions reserve nothing');
});

test('spam protection: honeypot and too-fast submissions are rejected', async () => {
  assert.equal((await reg({ website: 'http://spam' })).status, 400);
  assert.equal((await reg({ elapsedMs: 300 })).status, 400);
  assert.equal((await sql('SELECT count(*)::int n FROM dena_registrations'))[0].n, 0);
});

test('successful pickup registration: confirmation, emails, admin notification', async () => {
  sent.length = 0;
  const r = await reg({ firstName: 'Ana', lastName: 'Rivera', email: 'Ana.Rivera@Gmail.com', phone: '(626) 555-0101' });
  assert.equal(r.status, 201);
  assert.equal(r.body.registration.status, 'Reserved');
  assert.equal(r.body.registration.method, 'pickup');
  assert.match(r.body.registration.confirmation, /^DENA-[A-Z0-9]{6}$/);
  assert.equal(r.body.emailStatus, 'sent');
  const cust = sent.find(m => m.to.includes('Ana.Rivera@gmail.com'.toLowerCase()));
  assert.ok(cust, 'customer email sent');
  assert.match(cust.subject, new RegExp(r.body.registration.confirmation));
  assert.match(cust.html, /YOUR CHRISTMAS TREE HAS BEEN RESERVED!/); assert.match(cust.html, /2308 N\. Lincoln Ave\./); assert.match(cust.html, /Get Directions/); assert.match(cust.html, /stand \+ water bowl \$15/i);
  assert.match(cust.text, /We got your reservation! We will contact you once your tree is available for pickup/);
  await new Promise(x => setTimeout(x, 300));
  assert.equal(sent.filter(m => JSON.stringify(m.to).includes('owner@example.com') || JSON.stringify(m.to).includes('printqueen3d@gmail.com')).length, 0, 'no admin/staff copies — customer only');
  assert.equal(sent.length, 1, 'exactly one email per reservation');
  assert.equal(JSON.stringify(r.body).includes('60'), false, 'response never discloses inventory');
});

test('delivery: inside 5 miles accepted; outside rejected with exact message; bad address; geocoder fallback/outage', async () => {
  sent.length = 0;
  const ok = await reg({ method: 'delivery', street: '2250 N Lake Ave', unit: 'Apt 4', city: 'Altadena', state: 'CA', deliveryZip: '91001' });
  assert.equal(ok.status, 201); assert.equal(ok.body.registration.method, 'delivery');
  const row = (await sql(`SELECT * FROM dena_registrations WHERE confirmation=$1`, [ok.body.registration.confirmation]))[0];
  assert.equal(row.fulfillment_status, 'delivery_requested'); assert.equal(row.address_verified, true); assert.ok(row.distance_miles < 5);
  const cust = sent.find(m => m.subject.includes(ok.body.registration.confirmation) && !m.to.includes('owner@example.com'));
  assert.match(cust.html, /Our delivery driver will contact you to schedule your delivery date and time/); assert.match(cust.html, /2250 N Lake Ave, Apt 4, Altadena, CA 91001/); assert.match(cust.text, /stand \+ water bowl \$15 — paid upon delivery/);

  assert.equal(row.needs_stand, false);
  assert.ok(!/Tree stand requested/.test(cust.html));

  // tree stand: must answer; "yes" needs the $10 checkbox; shows in customer + admin emails, driver data
  const noAns = await reg({ method: 'delivery', needsStand: undefined, street: '2252 N Lake Ave', city: 'Altadena', state: 'CA', deliveryZip: '91001' });
  assert.equal(noAns.status, 422); assert.ok(noAns.body.errors.needsStand);
  const noAck = await reg({ method: 'delivery', needsStand: 'yes', street: '2252 N Lake Ave', city: 'Altadena', state: 'CA', deliveryZip: '91001' });
  assert.equal(noAck.status, 422); assert.match(noAck.body.errors.standAck, /\$10/);
  sent.length = 0;
  const st = await reg({ method: 'delivery', needsStand: 'yes', standAck: true, street: '2252 N Lake Ave', city: 'Altadena', state: 'CA', deliveryZip: '91001' });
  assert.equal(st.status, 201); assert.equal(st.body.registration.needsStand, true);
  assert.equal((await sql(`SELECT needs_stand FROM dena_registrations WHERE confirmation=$1`, [st.body.registration.confirmation]))[0].needs_stand, true);
  assert.equal((await emailsWhere(m => m.to.includes('owner@example.com') && m.subject.includes(st.body.registration.confirmation), 300)).length, 0, 'no admin copy');
  const stCust = sent.find(m => m.subject.includes(st.body.registration.confirmation) && !m.to.includes('owner@example.com'));
  assert.match(stCust.html, /Tree stand requested: \$10, paid upon delivery/);
  const bw = await reg({ method: 'delivery', needsStand: 'bowl', street: '2254 N Lake Ave', city: 'Altadena', state: 'CA', deliveryZip: '91001' });
  assert.equal(bw.status, 422); assert.match(bw.body.errors.standAck, /\$15/);
  const bw2 = await reg({ method: 'delivery', needsStand: 'bowl', standAck: true, street: '2254 N Lake Ave', city: 'Altadena', state: 'CA', deliveryZip: '91001' });
  assert.equal(bw2.status, 201); assert.equal(bw2.body.registration.standBowl, true);
  const bwCust = await emailsWhere(m => m.subject.includes(bw2.body.registration.confirmation) && !m.to.includes('owner@example.com'));
  assert.match(bwCust[0].html, /stand \+ water bowl requested: \$15/);
  const pk = await reg({ method: 'pickup', needsStand: 'yes', standAck: true });
  assert.equal((await sql(`SELECT needs_stand FROM dena_registrations WHERE confirmation=$1`, [pk.body.registration.confirmation]))[0].needs_stand, false, 'pickup never has a stand charge');

  const far = await reg({ method: 'delivery', street: '1 Far Away Rd', city: 'Somewhere', state: 'CA', deliveryZip: '91001' });
  assert.equal(far.status, 422); assert.equal(far.body.code, 'OUTSIDE_AREA');
  assert.equal(far.body.error, 'We’re sorry, your address is outside our current delivery area. You may still register for pickup.');
  const none = await reg({ method: 'delivery', street: '1 Nowhere Ln', city: 'Altadena', state: 'CA', deliveryZip: '91001' });
  assert.equal(none.body.code, 'ADDRESS_NOT_FOUND');
  const fb = await reg({ method: 'delivery', street: '5 Census Miss St', city: 'Altadena', state: 'CA', deliveryZip: '91001' });
  assert.equal(fb.status, 201, 'OpenStreetMap fallback when Census has no match');
  const down = await reg({ method: 'delivery', street: '9 Unavailable Way', city: 'Altadena', state: 'CA', deliveryZip: '91001' });
  assert.equal(down.status, 201, 'geocoder outage does not block a real registrant');
  assert.equal((await sql(`SELECT address_verified FROM dena_registrations WHERE confirmation=$1`, [down.body.registration.confirmation]))[0].address_verified, false, 'flagged for admin to verify');
  assert.equal((await reg({ method: 'delivery', street: '12 Main St', city: 'Reno', state: 'NV', deliveryZip: '89501' })).body.errors.state !== undefined, true);
});

test('duplicate household prevention (email, phone, address normalization)', async () => {
  const base = await reg({ email: 'jordan.lee+trees@gmail.com', phone: '626-555-0199', method: 'delivery', street: '100 North Lincoln Avenue', unit: '#2', city: 'Altadena', state: 'CA', deliveryZip: '91001' });
  assert.equal(base.status, 201);
  const variants = [
    { email: 'JordanLee@gmail.com' },                                         // gmail dots/plus/case
    { phone: '+1 (626) 555-0199' },                                          // phone formatting
    { method: 'delivery', street: '100 N Lincoln Ave', unit: 'Apt 2', city: 'Altadena', state: 'CA', deliveryZip: '91001' } // same address
  ];
  for (const v of variants) {
    const r = await reg(v);
    assert.equal(r.status, 409, JSON.stringify(v)); assert.equal(r.body.code, 'DUPLICATE');
  }
});

test('accidental double-submit with the same idempotency key creates one reservation', async () => {
  const p = person({ idempotencyKey: 'key-double-submit-001' });
  const [a, b] = await Promise.all([post('/api/trees/register', p), post('/api/trees/register', p)]);
  const codes = [a.status, b.status].sort();
  assert.ok(codes.includes(201));
  const conf = (a.status === 201 ? a : b).body.registration.confirmation;
  const other = a.status === 201 ? b : a;
  assert.ok(other.status === 200 ? other.body.registration.confirmation === conf : other.body.code === 'DUPLICATE', 'second gets the same reservation or a duplicate notice');
  const again = await post('/api/trees/register', p);
  assert.equal(again.status, 200); assert.equal(again.body.replay, true); assert.equal(again.body.registration.confirmation, conf);
  assert.equal((await sql(`SELECT count(*)::int n FROM dena_registrations WHERE email_norm=$1`, [p.email]))[0].n, 1);
});

test('failed confirmation email does not cancel or duplicate the reservation', async () => {
  failEmails = true;
  const p = person({ idempotencyKey: 'key-email-fail-0001' });
  const r = await post('/api/trees/register', p);
  failEmails = false;
  assert.equal(r.status, 201); assert.equal(r.body.emailStatus, 'failed');
  const rows = await sql(`SELECT * FROM dena_registrations WHERE email_norm=$1`, [p.email]);
  assert.equal(rows.length, 1); assert.equal(rows[0].reservation_status, 'active'); assert.equal(rows[0].email_status, 'failed');
  const retry = await post('/api/trees/register', p);
  assert.equal(retry.body.registration.confirmation, r.body.registration.confirmation, 'retry returns the same reservation');
  sent.length = 0;
  const rs = await admin('resend', { id: rows[0].id });
  assert.equal(rs.body.emailStatus, 'sent');
  assert.equal((await sql('SELECT email_status FROM dena_registrations WHERE id=$1', [rows[0].id]))[0].email_status, 'sent');
});

test('simultaneous registrations never exceed 60; registration closes automatically; notifications fire once', async () => {
  const before = (await sql(`SELECT count(*)::int n FROM dena_registrations WHERE reservation_status='active'`))[0].n;
  sent.length = 0;
  const N = 70;
  const results = await Promise.all(Array.from({ length: N }, () => reg()));
  const ok = results.filter(r => r.status === 201).length, closed = results.filter(r => r.body && r.body.code === 'CLOSED').length;
  assert.equal(ok, 60 - before, 'exactly the remaining trees were reserved');
  assert.equal(ok + closed, N, 'everyone else was told trees are claimed');
  const act = (await sql(`SELECT count(*)::int n FROM dena_registrations WHERE reservation_status='active'`))[0].n;
  assert.equal(act, 60);
  assert.equal((await status()).open, false);
  const late = await reg();
  assert.equal(late.status, 409); assert.equal(late.body.code, 'CLOSED');
  assert.equal(sent.filter(m => JSON.stringify(m.to).includes('owner@example.com')).length, 0, 'registrations send no admin emails (customer only)');
  const confs = await sql('SELECT confirmation FROM dena_registrations');
  assert.equal(new Set(confs.map(c => c.confirmation)).size, confs.length, 'confirmation numbers are unique');
  const list = await admin('list');
  assert.equal(list.body.stats.remaining, 0); assert.equal(list.body.stats.confirmed, 60); assert.equal(list.body.settings.open, false);
});

test('cancellation restores inventory and reopens; restore is blocked when full; inventory audit', async () => {
  const list = (await admin('list')).body;
  const victim = list.registrations.find(r => r.reservation_status === 'active');
  sent.length = 0;
  const c = await admin('cancel', { id: victim.id, reason: 'duplicate household' });
  assert.equal(c.status, 200); assert.equal(c.body.remaining, 1);
  assert.equal((await status()).open, true, 'one tree back -> form reopens');
  assert.equal((await emailsWhere(m => /Reservation canceled/.test(m.subject), 300)).length, 0, 'no staff copies on cancel');
  const newcomer = await reg();
  assert.equal(newcomer.status, 201);
  assert.equal((await status()).open, false);
  const rs = await admin('restore', { id: victim.id });
  assert.equal(rs.status, 409, 'cannot restore when it would exceed inventory');
  const low = await admin('inventory', { total: 59, reason: 'test' });
  assert.equal(low.status, 409, 'inventory cannot drop below active reservations');
  assert.equal((await admin('inventory', { total: 61 })).status, 422, 'reason required');
  assert.equal((await admin('inventory', { total: 61, reason: 'one more tree donated' })).status, 200);
  assert.equal((await status()).open, true);
  const rs2 = await admin('restore', { id: victim.id });
  assert.equal(rs2.status, 200, 'restore succeeds once a tree is available');
  assert.equal((await status()).open, false, 'full again after restore');
  const after = (await admin('list')).body;
  assert.equal(after.stats.confirmed, 61); assert.equal(after.stats.remaining, 0);
  assert.ok(after.audit.some(x => x.action === 'inventory' && /60 → 61/.test(x.details) && x.actor === 'Wayne' && x.inventory_before === 0 && x.inventory_after === 1), 'inventory change audited');
  assert.ok(after.audit.some(x => x.action === 'cancel' && x.inventory_before === 0 && x.inventory_after === 1));
  assert.ok(after.audit.some(x => x.action === 'restore'));
});

test('admin edits, fulfillment statuses, contacted, delivery scheduling', async () => {
  const L = (await admin('list')).body.registrations;
  const p = L.find(r => r.method === 'pickup' && r.reservation_status === 'active');
  const d = L.find(r => r.method === 'delivery' && r.reservation_status === 'active');
  assert.equal((await admin('fulfillment', { id: p.id, status: 'delivered' })).status, 422, 'delivered is not valid for pickup');
  assert.equal((await admin('fulfillment', { id: p.id, status: 'picked_up' })).body.registration.fulfillment_status, 'picked_up');
  assert.equal((await admin('fulfillment', { id: d.id, status: 'delivery_scheduled' })).status, 422, 'needs a date/time');
  const sch = await admin('fulfillment', { id: d.id, status: 'delivery_scheduled', scheduledFor: 'Tue Dec 15, 2-4 PM' });
  assert.equal(sch.body.registration.delivery_scheduled_for, 'Tue Dec 15, 2-4 PM');
  assert.equal((await admin('fulfillment', { id: d.id, status: 'delivered' })).body.registration.fulfillment_status, 'delivered');
  assert.ok((await admin('contacted', { id: d.id, contacted: true })).body.registration.contacted_at);
  const e = await admin('update', { id: p.id, fields: { firstName: 'Edited', phone: '626 555 7777', notes: 'Prefers afternoon' } });
  assert.equal(e.body.registration.first_name, 'Edited'); assert.equal(e.body.registration.phone, '(626) 555-7777');
  const clash = await admin('update', { id: p.id, fields: { email: d.email } });
  assert.equal(clash.status, 409, 'edit cannot create a duplicate active household');
  const st = (await admin('list')).body.stats;
  assert.ok(st.completedPickups >= 1 && st.completedDeliveries >= 1);
});

test('ornament recipients: max 10, even with simultaneous selections; notification at 10', async () => {
  sent.length = 0;
  const L = (await admin('list')).body.registrations.filter(r => r.reservation_status === 'active');
  const results = await Promise.all(L.slice(0, 15).map(r => admin('ornament_select', { id: r.id, selected: true })));
  assert.equal(results.filter(r => r.status === 200).length, 10);
  assert.equal(results.filter(r => r.status === 409).length, 5);
  assert.equal((await sql(`SELECT count(*)::int n FROM dena_registrations WHERE ornament_selected`))[0].n, 10);
  assert.equal((await emailsWhere(m => /All 10 custom ornament recipients/.test(m.subject), 300)).length, 0, 'no staff copies');
  const chosen = L.slice(0, 15).filter((_, i) => results[i].status === 200)[0];
  const u = await admin('ornament_update', { id: chosen.id, status: 'personalization_received', personalization: 'The Rivera Family 2026' });
  assert.equal(u.body.registration.ornament_personalization, 'The Rivera Family 2026');
  const list = (await admin('list')).body.stats;
  assert.equal(list.ornamentsSelected, 10); assert.equal(list.ornamentLimit, 10);
});

test('check off picked up is saved without emails; undo works; renewed session cookie', async () => {
  const st0 = (await admin('list')).body.stats; await admin('inventory', { total: st0.totalInventory + 5, reason: 'test room' });
  const rr = await reg(); assert.ok(rr.body.registration, JSON.stringify(rr.body)); const r = rr.body.registration;
  const id = (await admin('list')).body.registrations.find(x => x.confirmation === r.confirmation).id;
  const res = await admin('fulfillment', { id, status: 'picked_up' });
  assert.equal(res.body.registration.fulfillment_status, 'picked_up');
  assert.match(res.headers.get('set-cookie') || '', /dena_admin=/, 'session renewed while in use');
  assert.equal(res.body.email, null);
  assert.equal((await emailsWhere(e => /Tree picked up/.test(e.subject) && e.subject.includes(r.confirmation), 300)).length, 0, 'no email on pickup');
  assert.equal((await admin('fulfillment', { id, status: 'awaiting_pickup' })).body.registration.fulfillment_status, 'awaiting_pickup');
});

test('confirmation says we will contact you; email-everyone update sends once per person', async () => {
  const st0 = (await admin('list')).body.stats; await admin('inventory', { total: st0.totalInventory + 3, reason: 'test room' });
  const r = (await reg()).body.registration;
  const conf = await emailsWhere(e => e.subject && e.subject.includes(r.confirmation) && /reserved/i.test(e.subject));
  assert.match(conf[0].text, /We got your reservation! We will contact you once your tree is available for pickup/);
  assert.match(conf[0].html, /We got your reservation!/);
  assert.ok((await admin('list')).body.registrations.find(x => x.confirmation === r.confirmation).update_sent_at, 'new confirmations count as updated');
  await sql("UPDATE dena_registrations SET update_sent_at = NULL WHERE reservation_status = 'active'");
  const active = (await admin('list')).body.stats.confirmed;
  const before = sent.length;
  const j = (await admin('send_update', {})).body;
  assert.equal(j.sent, active); assert.equal(j.failed, 0);
  const ups = sent.slice(before);
  assert.equal(ups.length, active);
  assert.ok(ups.every(e => /we.ll contact you when your Christmas tree is ready|delivery driver will contact you/i.test(e.subject) && e.to.length === 1));
  assert.ok(ups.some(e => /We got your reservation! We will contact you once your tree is available for pickup/.test(e.text)));
  assert.equal((await admin('list')).body.stats.updateNotSent, 0);
  assert.equal((await admin('send_update', {})).body.sent, 0, 'nobody emailed twice');
});

test('selected people get the "ready for pickup" email; deliveries/canceled are skipped', async () => {
  const st0 = (await admin('list')).body.stats; await admin('inventory', { total: st0.totalInventory + 3, reason: 'test room' });
  const a = (await reg()).body.registration, b2 = (await reg()).body.registration;
  const L = (await admin('list')).body.registrations;
  const ids = [a, b2].map(x => L.find(r => r.confirmation === x.confirmation).id);
  const del = L.find(r => r.method === 'delivery' && r.reservation_status === 'active');
  assert.equal((await admin('send_ready', { ids: [] })).status, 422);
  const before = sent.length;
  const j = (await admin('send_ready', { ids: del ? [...ids, del.id] : ids })).body;
  assert.equal(j.sent, 2); assert.equal(j.failed, 0); assert.equal(j.skipped, del ? 1 : 0);
  const got = sent.slice(before);
  assert.equal(got.length, 2);
  assert.ok(got.every(e => /ready for pickup/i.test(e.subject) && /2308 N\. Lincoln/.test(e.text)));
  assert.ok(got.every(e => /310-936-1893/.test(e.text) && /Reply 1 for a tree stand \(\$10\), 3 for a stand \+ water bowl \(\$15\), or 2/.test(e.text) && /estimated arrival time/.test(e.text)), 'text-back stand + arrival line');
  assert.ok(got.every(e => e.html.includes('sms:+13109361893?&amp;body=') || e.html.includes('sms:+13109361893?&body=')), 'tap-to-text buttons');
  assert.deepEqual(got.map(e => e.to[0]).sort(), [a, b2].map(x => L.find(r => r.confirmation === x.confirmation).email).sort());
  const after = (await admin('list')).body;
  assert.ok(ids.every(id => after.registrations.find(r => r.id === id).ready_sent_at));
  assert.ok(after.audit.some(x => x.action === 'ready_email' && x.details.includes(a.confirmation)));
});

test('delivery driver link: read-only data, CSV, mark delivered; bad/old links refused', async () => {
  const bad = await fetch(BASE + '/api/trees/driver?k=nope-nope-nope-nope'); assert.equal(bad.status, 403);
  const tok = (await admin('driver_link', {})).body.token; assert.ok(tok && tok.length >= 20);
  assert.equal((await admin('driver_link', {})).body.token, tok, 'same link until regenerated');
  const d = await (await fetch(BASE + '/api/trees/driver?k=' + tok)).json();
  assert.ok(d.stats.totalInventory > 0 && 'completedPickups' in d.stats && 'deliveryRequests' in d.stats);
  assert.ok(d.registrations.length > 0);
  assert.ok(d.registrations.every(r => !('email' in r) && !('notes' in r)), 'driver never sees emails or notes');
  const del = d.registrations.find(r => r.method === 'delivery' && r.status !== 'delivered');
  assert.ok(del && del.address && del.phone && del.name);
  assert.ok(d.registrations.every(r => r.method === 'delivery'), 'contact details only for delivery orders');
  assert.equal(d.customers.length, d.stats.confirmed);
  assert.ok(d.customers.filter(c => !c.deliveryId).every(c => Object.keys(c).join() === 'name,zip,confirmation,status,statusLabel' && c.statusLabel) && d.customers.some(c => c.deliveryId === del.id), 'pickups: name, ZIP, confirmation and status only');
  const before = sent.length;
  const m = await post('/api/trees/driver', { k: tok, action: 'delivered', id: del.id });
  assert.equal(m.status, 200); assert.equal(m.body.status, 'delivered');
  assert.equal((await emailsWhere(e => /Tree delivered/.test(e.subject) && e.subject.includes(del.confirmation), 300)).length, 0, 'no email on delivered');
  const pick = (await admin('list')).body.registrations.find(r => r.method === 'pickup' && r.reservation_status === 'active');
  assert.equal((await post('/api/trees/driver', { k: tok, action: 'delivered', id: pick.id })).status, 422, 'cannot touch pickups');
  assert.equal((await post('/api/trees/driver', { k: tok, action: 'cancel', id: del.id })).status, 400, 'no other actions');
  const csv = await (await fetch(BASE + '/api/trees/driver?k=' + tok + '&csv=1')).text();
  assert.match(csv.split('\r\n')[0], /^Full Name,ZIP,Confirmation #,Status,Delivery,Phone,Delivery Address,/);
  const lines = csv.trim().split('\r\n').slice(1);
  assert.ok(lines.filter(l => !l.includes(',Delivery,')).every(l => /^[^,]+,\d{5},DENA-\w{6},(Awaiting Pickup|Picked Up),{5}$/.test(l)), 'pickups: name, ZIP, confirmation and status only');
  assert.ok(lines.some(l => l.includes(del.phone) && l.includes(del.confirmation) && l.includes(del.address)), 'deliveries: full info');
  assert.ok(!/@/.test(csv), 'no emails in driver spreadsheet');
  const pv = await (await fetch(BASE + '/api/trees/driver?k=' + tok + '&preview=ready')).text();
  assert.match(pv, /READY FOR PICKUP/);
  const tok2 = (await admin('driver_link', { regenerate: true })).body.token;
  assert.notEqual(tok2, tok);
  assert.equal((await fetch(BASE + '/api/trees/driver?k=' + tok)).status, 403, 'old link stops working');
  assert.equal((await post('/api/trees/driver', { k: tok, action: 'delivered', id: del.id, undo: true })).status, 403);
});

test('move a tree to a new customer: old marked TEST, new is last, no emails, inventory unchanged', async () => {
  const L0 = (await admin('list')).body;
  const old = L0.registrations.find(r => r.reservation_status === 'active' && !r.ornament_selected && r.method === 'pickup');
  const remaining0 = L0.stats.remaining, before = sent.length, maxId = Math.max(...L0.registrations.map(r => r.id));
  const other = L0.registrations.find(r => r.reservation_status === 'active' && r.id !== old.id);
  const clash = await admin('replace', { id: old.id, fields: { firstName: 'X', lastName: 'Y', email: other.email, phone: '626 201 9999', zip: '91001' } });
  assert.equal(clash.status, 409);
  const r = await admin('replace', { id: old.id, fields: { firstName: 'Shawn', lastName: 'Johnson', email: 'shawn.j@example.com', phone: '626-201-5128', zip: '91001' } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const n = r.body.registration;
  assert.ok(n.id > maxId, 'newest registration number');
  assert.equal(n.method, 'pickup'); assert.equal(n.fulfillment_status, 'awaiting_pickup'); assert.equal(n.phone, '(626) 201-5128');
  assert.ok(n.update_sent_at, 'left out of the email-everyone update');
  await new Promise(x => setTimeout(x, 300));
  assert.equal(sent.length, before, 'no emails sent');
  const L1 = (await admin('list')).body;
  assert.equal(L1.stats.remaining, remaining0, 'same number of trees left');
  const o = L1.registrations.find(x => x.id === old.id);
  assert.equal(o.reservation_status, 'canceled'); assert.match(o.notes, /^TEST/); assert.match(o.cancel_reason, new RegExp('#' + n.id));
  assert.equal((await admin('replace', { id: old.id, fields: { firstName: 'A', lastName: 'B', email: 'a@b.co', phone: '6262019998', zip: '91001' } })).status, 409, 'canceled entry has no tree');
});

test('email checks: bad domains rejected, provider-rejected address not processed, failures show who/why, canceled-by, never-email', async () => {
  const V = require('../api/_lib/validate.js');
  const fake = map => ({ resolveMx: async d => { const v = map[d]; if (v instanceof Error) throw v; return v || []; }, resolve4: async d => { const v = map['A:' + d]; if (v instanceof Error) throw v; if (!v) throw Object.assign(new Error('x'), { code: 'ENODATA' }); return v; } });
  const nf = Object.assign(new Error('nf'), { code: 'ENOTFOUND' }), to = Object.assign(new Error('t'), { code: 'ETIMEOUT' });
  assert.equal(await V.emailDomainOk('a@gmail.com', fake({ 'gmail.com': [{ exchange: 'gmail-smtp-in.l.google.com', priority: 5 }] })), true);
  assert.equal(await V.emailDomainOk('a@gmial.com', fake({ 'gmial.com': nf, 'A:gmial.com': nf })), false, 'typo domain');
  assert.equal(await V.emailDomainOk('a@example.com', fake({ 'example.com': [{ exchange: '.', priority: 0 }] })), false, 'null MX');
  assert.equal(await V.emailDomainOk('a@slow.com', fake({ 'slow.com': to, 'A:slow.com': to })), true, 'DNS trouble never blocks');

  const L0 = (await admin('list')).body;
  const b = await reg({ email: 'bounce422@example.com' });
  assert.equal(b.status, 422); assert.match(b.body.errors.email, /can’t receive email/);
  assert.equal((await sql(`SELECT count(*)::int n FROM dena_registrations WHERE email='bounce422@example.com'`))[0].n, 0, 'order not processed');
  assert.equal((await admin('list')).body.stats.remaining, L0.stats.remaining, 'tree returned');

  const f = await reg({ email: 'sandbox403@example.com' });
  assert.equal(f.status, 201, 'a sending problem (not a bad address) keeps the reservation');
  const L1 = (await admin('list')).body, fr = L1.registrations.find(r => r.email === 'sandbox403@example.com');
  assert.equal(fr.email_status, 'failed'); assert.match(fr.email_error, /HTTP 403.*own email address/);
  assert.ok(L1.stats.emailFailures >= 1);

  const victim = L1.registrations.find(r => r.reservation_status === 'active' && r.id !== fr.id && !r.ornament_selected);
  await admin('cancel', { id: victim.id, reason: 'duplicate' });
  const cv = (await admin('list')).body.registrations.find(r => r.id === victim.id);
  assert.equal(cv.canceled_by, 'Wayne', 'shows who canceled');
  await admin('restore', { id: victim.id });

  // retry all failed: the failing address fails again with its reason; a fixed one goes out
  const fx = (await reg({ email: 'later.ok@example.com' })).body.registration;
  await sql(`UPDATE dena_registrations SET email_status='failed', email_error='HTTP 429: daily quota' WHERE confirmation=$1`, [fx.confirmation]);
  sent.length = 0;
  const rt = (await admin('retry_failed', {})).body;
  assert.ok(rt.sent >= 1); assert.ok(sent.some(m => JSON.stringify(m.to).includes('later.ok@example.com') && /reserved/i.test(m.subject)));
  const fxRow = (await sql(`SELECT email_status, email_error FROM dena_registrations WHERE confirmation=$1`, [fx.confirmation]))[0];
  assert.equal(fxRow.email_status, 'sent'); assert.equal(fxRow.email_error, null);
  assert.match((await sql(`SELECT email_error FROM dena_registrations WHERE email='sandbox403@example.com'`))[0].email_error, /403/);

  // never-email: failed count excludes them; ready / update / resend skip them
  await admin('no_email', { id: fr.id, on: true });
  const L2 = (await admin('list')).body;
  assert.equal(L2.stats.emailFailures, L1.stats.emailFailures - 1, 'not counted as failed');
  sent.length = 0;
  const rd = await admin('send_ready', { ids: [fr.id] });
  assert.equal(rd.body.sent, 0); assert.equal(sent.filter(m => JSON.stringify(m).includes('sandbox403@')).length, 0);
  assert.equal((await admin('resend', { id: fr.id })).status, 409);
  await admin('send_update', { resend: true });
  assert.equal(sent.filter(m => JSON.stringify(m).includes('sandbox403@')).length, 0, 'never in email-everyone');
});

test('selected people get the "we received your reservation" email (pickup + delivery), with 310 number and stand prices', async () => {
  const L = (await admin('list')).body.registrations.filter(r => r.reservation_status === 'active' && !r.no_email);
  const p = L.find(r => r.method === 'pickup'), d = L.find(r => r.method === 'delivery');
  const canceled = (await admin('list')).body.registrations.find(r => r.reservation_status === 'canceled');
  sent.length = 0;
  const j = (await admin('send_received', { ids: [p.id, d.id, ...(canceled ? [canceled.id] : [])] })).body;
  assert.equal(j.sent, 2); assert.equal(j.skipped, canceled ? 1 : 0);
  const pm = sent.find(m => JSON.stringify(m.to).includes(p.email)), dm = sent.find(m => JSON.stringify(m.to).includes(d.email));
  assert.match(pm.text, /We got your reservation! We will contact you once your tree is available for pickup/);
  assert.match(pm.text, /310-936-1893/); assert.match(pm.text, /Tree stand \$10, or stand \+ water bowl \$15/); assert.match(pm.text, /2308 N\. Lincoln/);
  assert.match(dm.text, /schedule your delivery/); assert.match(dm.text, /\$15 — paid upon delivery/);
  assert.equal((await admin('send_received', { ids: [] })).status, 422);
});

test('clear "failed" marks: from the email log (delivered only) and by hand', async () => {
  const st0 = (await admin('list')).body.stats; await admin('inventory', { total: st0.totalInventory + 3, reason: 'test room' });
  const a = (await reg({ email: 'synced.ok@example.com' })).body.registration, b = (await reg({ email: 'still.bad@example.com' })).body.registration;
  await sql(`UPDATE dena_registrations SET email_status='failed', email_error='HTTP 429' WHERE confirmation = ANY($1)`, [[a.confirmation, b.confirmation]]);
  const j = (await admin('email_sync', {})).body;
  assert.ok(j.cleared >= 1);
  const rows = await sql(`SELECT confirmation, email_status, email_error FROM dena_registrations WHERE confirmation = ANY($1)`, [[a.confirmation, b.confirmation]]);
  assert.equal(rows.find(r => r.confirmation === a.confirmation).email_status, 'sent');
  assert.equal(rows.find(r => r.confirmation === b.confirmation).email_status, 'failed', 'bounced stays failed');
  const bid = (await admin('list')).body.registrations.find(r => r.confirmation === b.confirmation).id;
  const ok = await admin('email_ok', { id: bid });
  assert.equal(ok.body.registration.email_status, 'sent'); assert.equal(ok.body.registration.email_error, null);
});

test('delete one test registration frees its tree', async () => {
  const r = (await reg({ firstName: 'Nandi', lastName: 'Testcase' })).body.registration;
  const before = (await admin('list')).body;
  const row = before.registrations.find(x => x.confirmation === r.confirmation);
  assert.equal((await admin('delete', { id: row.id, confirm: 'nope' })).status, 422, 'needs the confirmation #');
  const d = await admin('delete', { id: row.id, confirm: r.confirmation.toLowerCase() });
  assert.equal(d.status, 200); assert.equal(d.body.deleted, r.confirmation);
  const after = (await admin('list')).body;
  assert.ok(!after.registrations.some(x => x.confirmation === r.confirmation));
  assert.equal(after.stats.remaining, before.stats.remaining + 1);
  assert.ok(after.audit.some(a => a.action === 'delete' && a.details.includes(r.confirmation)));
});

test('CSV exports (all, delivery, ornament) are complete and formula-safe', async () => {
  const L = (await admin('list')).body.registrations;
  await admin('update', { id: L[0].id, fields: { notes: '=HYPERLINK("http://evil")' } });
  const get = async t => { const r = await fetch(BASE + '/api/trees/admin?export=' + t, { headers: { cookie } }); return { status: r.status, type: r.headers.get('content-type'), text: await r.text() }; };
  const all = await get('all'), del = await get('delivery'), orn = await get('ornament');
  assert.equal(all.status, 200); assert.match(all.type, /text\/csv/);
  assert.equal(all.text.trim().split('\r\n').length, L.length + 1);
  assert.match(all.text, /'=HYPERLINK/, 'formula injection neutralized');
  assert.match(del.text, /Street Address/); assert.ok(del.text.trim().split('\r\n').length >= 2);
  assert.equal(orn.text.trim().split('\r\n').length, 11, 'header + 10 recipients');
});

test('rate limiting per connection', async () => {
  const h = { 'x-real-ip': '203.0.113.77' };
  const codes = [];
  for (let i = 0; i < 12; i++) codes.push((await post('/api/trees/register', { elapsedMs: 5000 }, h)).status);
  assert.ok(codes.includes(429), 'later attempts are throttled');
});

test('manual close/reopen and banner toggle', async () => {
  await admin('inventory', { total: 60, reason: 'room for test' });
  assert.equal((await status()).open, true);
  await admin('setting', { key: 'registrationOpen', value: false });
  assert.equal((await status()).open, false);
  assert.equal((await reg()).body.code, 'CLOSED', 'backend refuses when closed manually');
  await admin('setting', { key: 'registrationOpen', value: true });
  assert.equal((await status()).open, true);
  await admin('setting', { key: 'bannerEnabled', value: false });
  assert.equal((await status()).bannerEnabled, false);
});

test('secure deletion + launch reset leaves 60 trees and zero registrations', async () => {
  assert.equal((await admin('purge', { confirm: 'yes' })).status, 422);
  const r = await admin('purge', { confirm: 'DELETE ALL REGISTRATIONS', launchReset: true });
  assert.equal(r.status, 200); assert.ok(r.body.deleted > 60);
  assert.equal((await sql('SELECT count(*)::int n FROM dena_registrations'))[0].n, 0);
  const s = (await sql('SELECT * FROM dena_settings'))[0];
  assert.equal(s.total_inventory, 60); assert.equal(s.registration_open, true); assert.equal(s.banner_enabled, true);
  assert.equal((await status()).open, true);
  const first = await reg();
  assert.equal(first.status, 201);
  assert.equal((await sql('SELECT id FROM dena_registrations'))[0].id, 1, 'registration numbers restart at 1');
});
