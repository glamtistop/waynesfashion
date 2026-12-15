/* End-to-end tests for Swift Brew event inquiries (waynesfashion.com/swift-brew), against a real Postgres database and the real handlers.
   Resend is replaced by a local mock.   TEST_DATABASE_ADMIN_URL=postgres://postgres@localhost:5432/postgres npm test */
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const { spawn } = require('child_process');
const path = require('path');
const { Client } = require('pg');

const ADMIN_URL = process.env.TEST_DATABASE_ADMIN_URL;
const DB_NAME = 'sb_test_' + process.pid;
const PORT = 4400 + (process.pid % 500), MOCK_PORT = PORT + 1;
const BASE = `http://localhost:${PORT}`;
const dbUrl = () => ADMIN_URL.replace(/\/[^/?]*(\?|$)/, '/' + DB_NAME + '$1');
const wait = ms => new Promise(r => setTimeout(r, ms));
const future = days => new Date(Date.now() + days * 864e5).toISOString().slice(0, 10);

const sent = []; let failEmails = false;
let server, mock;
async function post(body, ip) {
  const r = await fetch(BASE + '/api/swift-brew/submit', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-real-ip': ip || '10.7.' + (Math.random() * 250 | 0) + '.' + (Math.random() * 250 | 0) }, body: JSON.stringify(body) });
  return { status: r.status, body: await r.json() };
}
async function sql(q, p) { const c = new Client({ connectionString: dbUrl() }); await c.connect(); try { return (await c.query(q, p)).rows; } finally { await c.end(); } }
let n = 0;
const inquiry = (o = {}) => ({ name: 'Jordan Rivera', organization: 'Rivera Events', email: `guest${++n}@example.com`, phone: '(626) 555-0142', eventType: 'Birthday party',
  eventDate: future(30), altDate: future(37), startTime: '13:00', endTime: '16:30', location: 'Farnsworth Park, Altadena', guests: 60, budget: '$600',
  beverages: ['Coffee', 'Matcha'], setting: 'Outdoor', details: 'Iced drinks preferred.', contactMethod: 'Text message', sourcePage: '/swift-brew', elapsedMs: 9000, ...o });

test.before(async () => {
  if (!ADMIN_URL) throw new Error('Set TEST_DATABASE_ADMIN_URL');
  const c = new Client({ connectionString: ADMIN_URL }); await c.connect();
  await c.query(`DROP DATABASE IF EXISTS ${DB_NAME}`); await c.query(`CREATE DATABASE ${DB_NAME}`); await c.end();
  mock = http.createServer((req, res) => { let b = ''; req.on('data', d => { b += d; }); req.on('end', () => {
    if (failEmails) { res.writeHead(500); return res.end('{"message":"down"}'); }
    sent.push(JSON.parse(b)); res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('{"id":"m"}'); }); });
  await new Promise(r => mock.listen(MOCK_PORT, r));
  server = spawn(process.execPath, [path.join(__dirname, '..', 'scripts', 'dev-server.js'), String(PORT)], {
    env: { ...process.env, DATABASE_URL: dbUrl(), ADMIN_PASSWORD: 'x', SESSION_SECRET: 's', RESEND_API_KEY: 're_test', CRON_SECRET: 'cron-test', SWIFTBREW_NOTIFY_EMAIL: '',
      RESEND_API_URL: `http://localhost:${MOCK_PORT}/emails` }, stdio: ['ignore', 'pipe', 'pipe'] });
  server.stderr.on('data', d => { if (process.env.DEBUG) process.stderr.write(d); });
  for (let i = 0; i < 50; i++) { try { await fetch(BASE + '/'); break; } catch { await wait(100); } }
});
test.after(async () => {
  server && server.kill(); mock && mock.close(); await wait(200);
  const c = new Client({ connectionString: ADMIN_URL }); await c.connect(); await c.query(`DROP DATABASE IF EXISTS ${DB_NAME} WITH (FORCE)`); await c.end();
});

test('landing page is served with its SEO title, one H1 and the inquiry form', async () => {
  const r = await fetch(BASE + '/swift-brew/');
  assert.equal(r.status, 200);
  const h = await r.text();
  assert.match(h, /<title>Swift Brew \| Coffee, Latte &amp; Matcha Events in Los Angeles<\/title>/);
  assert.equal((h.match(/<h1[\s>]/g) || []).length, 1);
  assert.match(h, /id="sbForm"/); assert.match(h, /tel:\+16265370765/);
  assert.match(h, /instagram\.com\/swiftbrewco/); assert.match(h, /tiktok\.com\/@swiftbrewco/);
  assert.match(h, /rel="canonical" href="https:\/\/waynesfashion\.com\/swift-brew"/);
  JSON.parse(h.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]); // valid structured data
});

test('a valid inquiry is saved and emailed to nelsonnile@gmail.com and to the customer', async () => {
  sent.length = 0;
  const b = inquiry();
  const r = await post(b);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.match(r.body.ref, /^SB-\d{6}-[0-9A-F]{5}$/);
  const [row] = await sql('SELECT * FROM sb_inquiries WHERE ref = $1', [r.body.ref]);
  assert.equal(row.name, 'Jordan Rivera'); assert.equal(row.guests, 60); assert.equal(row.beverages, 'Coffee, Matcha'); assert.equal(row.setting, 'Outdoor');
  assert.equal(row.contact_method, 'Text message'); assert.equal(row.status, 'new'); assert.equal(row.notify_status, 'sent'); assert.equal(row.customer_email_status, 'sent');
  const team = sent.find(m => m.to.includes('nelsonnile@gmail.com'));
  assert.ok(team, 'team alert goes to nelsonnile@gmail.com');
  assert.equal(team.reply_to, b.email); assert.match(team.subject, new RegExp(r.body.ref)); assert.match(team.html, /Farnsworth Park/);
  const cust = sent.find(m => m.to.includes(b.email));
  assert.ok(cust && cust.subject.includes(r.body.ref));
  assert.match(cust.html, /does not constitute a confirmed reservation/); assert.match(cust.html, /Birthday party/);
  assert.equal(cust.reply_to, 'nelsonnile@gmail.com');
});

test('validation rejects missing and invalid fields', async () => {
  const cases = [[{ name: '' }, /full name/], [{ email: 'nope' }, /email/], [{ phone: '123' }, /phone/], [{ eventType: 'Rave' }, /event type/],
    [{ eventDate: '2020-01-01' }, /not in the past/], [{ startTime: '' }, /start time/], [{ endTime: '13:00' }, /end time different/], [{ location: '' }, /location/],
    [{ guests: 0 }, /number of guests/], [{ beverages: [] }, /beverage/], [{ setting: '' }, /indoor or outdoor/], [{ contactMethod: 'Pigeon' }, /contact method/]];
  for (const [o, re] of cases) { const r = await post(inquiry(o)); assert.equal(r.status, 400, JSON.stringify(o)); assert.match(r.body.error, re); }
  assert.equal((await post(inquiry({ organization: '', altDate: '', budget: '', details: '' }))).status, 200, 'optional fields may be blank');
});

test('spam protection: honeypot, too-fast submissions and rate limit', async () => {
  const before = (await sql('SELECT count(*)::int c FROM sb_inquiries'))[0].c;
  const hp = await post(inquiry({ website: 'http://spam.example' }));
  assert.equal(hp.status, 200); // bots get a fake success…
  assert.equal((await sql('SELECT count(*)::int c FROM sb_inquiries'))[0].c, before, '…but nothing is saved');
  assert.equal((await post(inquiry({ elapsedMs: 500 }))).status, 400);
  const ip = '10.200.1.1'; const codes = [];
  for (let i = 0; i < 8; i++) codes.push((await post(inquiry(), ip)).status);
  assert.ok(codes.includes(429), 'per-connection rate limit kicks in');
});

test('duplicate submissions return the original reference and are stored once', async () => {
  const b = inquiry({ idempotencyKey: 'dup-key-1' });
  const [a, c] = await Promise.all([post(b), post(b)]);
  assert.equal(a.body.ref, c.body.ref);
  const again = await post({ ...b, idempotencyKey: 'dup-key-2' }); // same person/event/date resent within 30 minutes
  assert.equal(again.body.ref, a.body.ref); assert.equal(again.body.duplicate, true);
  assert.equal((await sql('SELECT count(*)::int c FROM sb_inquiries WHERE email = $1', [b.email]))[0].c, 1);
});

test('an email outage never loses an inquiry: failure is logged and the cron retry delivers it', async () => {
  failEmails = true; sent.length = 0;
  const r = await post(inquiry());
  failEmails = false;
  assert.equal(r.status, 200);
  const [row] = await sql('SELECT * FROM sb_inquiries WHERE ref = $1', [r.body.ref]);
  assert.equal(row.notify_status, 'failed'); assert.ok(row.notify_next_at); assert.equal(row.customer_email_status, 'failed');
  const log = await sql('SELECT status, error FROM sb_email_log WHERE inquiry_id = $1', [row.id]);
  assert.ok(log.length >= 2 && log.every(l => l.status === 'failed' && l.error), 'failures logged with the error');
  await sql('UPDATE sb_inquiries SET notify_next_at = now() - interval \'1 minute\' WHERE id = $1', [row.id]);
  const cron = await (await fetch(BASE + '/api/inquiries/retry', { headers: { authorization: 'Bearer cron-test' } })).json();
  assert.ok(cron.swiftBrew.sent >= 1, JSON.stringify(cron));
  assert.equal((await sql('SELECT notify_status FROM sb_inquiries WHERE id = $1', [row.id]))[0].notify_status, 'sent');
  assert.ok(sent.some(m => m.to.includes('nelsonnile@gmail.com')));
});
