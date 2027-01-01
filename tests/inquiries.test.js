/* End-to-end tests for website inquiries (availability, special orders, quotes, messages) and the inquiries dashboard API,
   against a real Postgres database and the real handlers. Resend is replaced by a local mock.
     TEST_DATABASE_ADMIN_URL=postgres://postgres@localhost:5433/postgres npm test */
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const { spawn } = require('child_process');
const path = require('path');
const { Client } = require('pg');

const ADMIN_URL = process.env.TEST_DATABASE_ADMIN_URL;
const DB_NAME = 'inq_test_' + process.pid;
const PORT = 3800 + (process.pid % 500), MOCK_PORT = PORT + 1;
const BASE = `http://localhost:${PORT}`;
const PW = 'inquiry test password';
const dbUrl = () => ADMIN_URL.replace(/\/[^/?]*(\?|$)/, '/' + DB_NAME + '$1');
const wait = ms => new Promise(r => setTimeout(r, ms));
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

const sent = []; let failEmails = false;
let server, mock, cookie = '';
async function post(url, body, headers = {}) {
  const r = await fetch(BASE + url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-real-ip': '10.9.' + (Math.random() * 250 | 0) + '.' + (Math.random() * 250 | 0), ...headers }, body: JSON.stringify(body) });
  const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
  return { status: r.status, body: j, headers: r.headers };
}
const admin = (action, b = {}) => post('/api/inquiries/admin', { action, ...b }, { cookie });
async function sql(q, p) { const c = new Client({ connectionString: dbUrl() }); await c.connect(); try { return (await c.query(q, p)).rows; } finally { await c.end(); } }
const inquiry = (o = {}) => ({ kind: 'availability', category: "Men's Clothing", item: 'Black heavyweight tee', sizeColor: 'XL black', quantity: 2, name: 'Test Customer', email: 'customer@example.com',
  phone: '626-555-0101', message: 'Do you have these?', sourcePage: '/mens-clothing/', sourceTitle: "Men's Clothing", elapsedMs: 5000, ...o });

test.before(async () => {
  if (!ADMIN_URL) throw new Error('Set TEST_DATABASE_ADMIN_URL');
  const c = new Client({ connectionString: ADMIN_URL }); await c.connect();
  await c.query(`DROP DATABASE IF EXISTS ${DB_NAME}`); await c.query(`CREATE DATABASE ${DB_NAME}`); await c.end();
  mock = http.createServer((req, res) => { let b = ''; req.on('data', d => { b += d; }); req.on('end', () => {
    if (failEmails) { res.writeHead(500); return res.end('{"message":"down"}'); }
    sent.push(JSON.parse(b)); res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('{"id":"m"}'); }); });
  await new Promise(r => mock.listen(MOCK_PORT, r));
  server = spawn(process.execPath, [path.join(__dirname, '..', 'scripts', 'dev-server.js'), String(PORT)], {
    env: { ...process.env, DATABASE_URL: dbUrl(), ADMIN_PASSWORD: PW, SESSION_SECRET: 'inq-secret', RESEND_API_KEY: 're_test', CRON_SECRET: 'cron-test',
      RESEND_API_URL: `http://localhost:${MOCK_PORT}/emails`, INQUIRY_NOTIFY_EMAIL: '', QUOTE_NOTIFY_EMAIL: 'printqueen3d@gmail.com' },
    stdio: ['ignore', 'pipe', 'pipe'] });
  server.stderr.on('data', d => { if (process.env.DEBUG) process.stderr.write(d); });
  for (let i = 0; i < 50; i++) { try { await fetch(BASE + '/'); break; } catch { await wait(100); } }
});
test.after(async () => {
  server && server.kill(); mock && mock.close(); await wait(200);
  const c = new Client({ connectionString: ADMIN_URL }); await c.connect(); await c.query(`DROP DATABASE IF EXISTS ${DB_NAME} WITH (FORCE)`); await c.end();
});

test('availability inquiry is saved, linked to its page, and emailed to the store and the customer', async () => {
  sent.length = 0;
  const r = await post('/api/inquiries/submit', inquiry());
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.match(r.body.ref, /^WF-\d{6}-[0-9A-F]{5}$/);
  const [row] = await sql('SELECT * FROM wf_inquiries WHERE ref = $1', [r.body.ref]);
  assert.equal(row.category, "Men's Clothing"); assert.equal(row.source_page, '/mens-clothing/'); assert.equal(row.quantity, 2);
  assert.equal(row.notify_status, 'sent'); assert.equal(row.customer_email_status, 'sent'); assert.equal(row.is_read, false);
  const store = sent.find(m => m.to.includes('nelsonfashionfactory@gmail.com'));
  assert.ok(store, 'store alert goes to nelsonfashionfactory@gmail.com');
  assert.ok(!store.to.includes('printqueen3d@gmail.com'), 'clothing inquiries do not go to Print Queen');
  assert.equal(store.reply_to, 'customer@example.com', 'store can reply straight to the customer');
  assert.match(store.subject, new RegExp(r.body.ref));
  const cust = sent.find(m => m.to.includes('customer@example.com'));
  assert.ok(cust && cust.subject.includes(r.body.ref), 'customer confirmation carries the reference number');
});

test('printing quote with artwork: file stored, attached, and copied to Print Queen 3D', async () => {
  sent.length = 0;
  const r = await post('/api/inquiries/submit', inquiry({ kind: 'quote', category: 'Screen Printing', item: '24 shirts with logo', customization: 'Front 2 colors', files: [{ name: 'logo.png', data: PNG }] }));
  assert.equal(r.status, 200);
  const [row] = await sql('SELECT i.id, count(f.id)::int n FROM wf_inquiries i LEFT JOIN wf_inquiry_files f ON f.inquiry_id = i.id WHERE ref = $1 GROUP BY i.id', [r.body.ref]);
  assert.equal(row.n, 1);
  const store = sent.find(m => m.to.includes('nelsonfashionfactory@gmail.com'));
  assert.ok(store.to.includes('printqueen3d@gmail.com'));
  assert.equal(store.attachments.length, 1); assert.equal(store.attachments[0].filename, 'logo.png');
});

test('validation, honeypot, bad files and duplicate submissions', async () => {
  const bad = await post('/api/inquiries/submit', inquiry({ name: '', email: 'nope', item: '' }));
  assert.equal(bad.status, 400); assert.match(bad.body.error, /name/); assert.match(bad.body.error, /email/);
  const exe = await post('/api/inquiries/submit', inquiry({ files: [{ name: 'x.exe', data: 'data:application/x-msdownload;base64,AAAA' }] }));
  assert.equal(exe.status, 400);
  const before = (await sql('SELECT count(*)::int n FROM wf_inquiries'))[0].n;
  const bot = await post('/api/inquiries/submit', inquiry({ website: 'http://spam' }));
  assert.equal(bot.status, 200);
  const fast = await post('/api/inquiries/submit', inquiry({ elapsedMs: 300 }));
  assert.equal(fast.status, 400);
  assert.equal((await sql('SELECT count(*)::int n FROM wf_inquiries'))[0].n, before, 'bots and invalid requests store nothing');
  const a = await post('/api/inquiries/submit', inquiry({ idempotencyKey: 'same-key-1' }));
  const b = await post('/api/inquiries/submit', inquiry({ idempotencyKey: 'same-key-1' }));
  assert.equal(a.body.ref, b.body.ref); assert.equal(b.body.duplicate, true);
  const g = await post('/api/inquiries/submit', { kind: 'general', name: 'Msg', email: 'm@example.com', message: 'Are you open Sunday?', elapsedMs: 4000 });
  assert.equal(g.status, 200, 'general messages need no item or phone');
});

test('email outage never loses an inquiry; retry delivers it later', async () => {
  failEmails = true;
  const r = await post('/api/inquiries/submit', inquiry({ kind: 'special-order', item: 'Size 13 crew socks' }));
  failEmails = false;
  assert.equal(r.status, 200, 'customer still gets a reference number');
  const [row] = await sql('SELECT id, notify_status, notify_attempts, notify_next_at FROM wf_inquiries WHERE ref = $1', [r.body.ref]);
  assert.equal(row.notify_status, 'failed'); assert.equal(row.notify_attempts, 1); assert.ok(row.notify_next_at, 'retry scheduled');
  assert.ok((await sql(`SELECT count(*)::int n FROM wf_email_log WHERE inquiry_id = $1 AND status = 'failed'`, [row.id]))[0].n >= 1, 'failure logged');
  assert.equal((await fetch(BASE + '/api/inquiries/retry')).status, 401, 'cron endpoint needs the secret');
  await sql('UPDATE wf_inquiries SET notify_next_at = now() - interval \'1 minute\' WHERE id = $1', [row.id]);
  const cron = await (await fetch(BASE + '/api/inquiries/retry', { headers: { authorization: 'Bearer cron-test' } })).json();
  assert.ok(cron.sent >= 1);
  assert.equal((await sql('SELECT notify_status FROM wf_inquiries WHERE id = $1', [row.id]))[0].notify_status, 'sent');
});

test('dashboard: auth, list, search, filters, unread counts, update, files, email history, CSV', async () => {
  assert.equal((await admin('list')).status, 401);
  assert.equal((await fetch(BASE + '/api/inquiries/admin?export=csv')).status, 401);
  const lg = await post('/api/inquiries/admin', { action: 'login', password: PW, name: 'Wayne' });
  assert.equal(lg.status, 200);
  assert.match(lg.headers.get('set-cookie'), /Path=\/api;/);
  cookie = lg.headers.get('set-cookie').split(';')[0];
  assert.equal((await post('/api/trees/admin', { action: 'me' }, { cookie })).body.name, 'Wayne', 'one login works for both dashboards');
  const l = await admin('list');
  assert.equal(l.status, 200); assert.ok(l.body.stats.unread >= 4); assert.ok(l.body.rows.length >= 4);
  const q = await admin('list', { q: 'Size 13' }); assert.equal(q.body.rows.length, 1);
  const quotes = await admin('list', { kind: 'quote' }); assert.ok(quotes.body.rows.every(r => r.kind === 'quote'));
  const id = quotes.body.rows[0].id;
  const d = await admin('get', { id });
  assert.equal(d.body.files.length, 1); assert.ok(d.body.emails.length >= 1); assert.equal(d.body.ip_hash, undefined);
  const f = await fetch(BASE + '/api/inquiries/admin?file=' + d.body.files[0].id, { headers: { cookie } });
  assert.equal(f.status, 200); assert.equal(f.headers.get('content-type'), 'image/png');
  assert.equal((await admin('update', { id, fields: { status: 'responded', is_read: true, admin_notes: 'Quoted $12/shirt' } })).status, 200);
  assert.equal((await admin('update', { id, fields: { status: 'bogus' } })).status, 400);
  const after = await admin('get', { id }); assert.equal(after.body.status, 'responded'); assert.equal(after.body.admin_notes, 'Quoted $12/shirt');
  const em = await admin('emails'); assert.ok(em.body.rows.length >= 4);
  const csv = await (await fetch(BASE + '/api/inquiries/admin?export=csv', { headers: { cookie } })).text();
  assert.match(csv.split('\n')[0], /^ref,created_at,kind/); assert.match(csv, /Size 13 crew socks/);
});

test('every department page is pre-rendered with full content, metadata and structured data', async () => {
  const D = require('../data.json');
  const { pages } = require('../seo.js');
  for (const p of pages(D).filter(x => x.kind === 'category')) {
    const html = await (await fetch(BASE + p.path)).text();
    const c = D.categories.find(x => x.id === p.cat);
    assert.match(html, new RegExp(`<title>[^<]+</title>`));
    assert.ok(html.includes(`<link rel="canonical" href="https://waynesfashion.com${p.path}">`), 'canonical ' + p.path);
    assert.ok(html.includes('"@type":"BreadcrumbList"'), 'breadcrumbs ' + p.path);
    assert.ok(html.includes('class="dept-lead"'), 'description is in the HTML for ' + p.path);
    const words = html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;
    assert.ok(words > 250, `${p.path} has ${words} words`);
    if (p.path !== '/custom-uv-3d-prints/') assert.ok(!/"price"\s*:/.test(html), 'no invented prices in structured data');
    else assert.ok(html.includes('"@type":"Product"'), 'online store lists real products with their catalog prices');
    assert.ok(html.includes('Request a Special Order'), 'special-order option on ' + p.path);
    if (c.mode === 'quote') assert.ok(html.includes('Request a Quote'));
  }
  const titles = pages(D).filter(p => !p.noindex).map(p => p.title);
  assert.equal(new Set(titles).size, titles.length, 'every page title is unique');
  const r = await fetch(BASE + '/mens-apparel', { redirect: 'manual' });
  assert.equal(r.status, 308); assert.equal(r.headers.get('location'), '/mens-clothing/');
});

test('tree lot closed (trees.enabled = false): trees are off the site, Seasonal stays open, old links go to Seasonal', async () => {
  const D = require('../data.json');
  if (D.trees.enabled) return; // in season
  const get = async p => (await fetch(BASE + p)).text();
  for (const p of ['/', '/shop/', '/seasonal/', '/request-an-item/', '/contact/', '/sitemap.xml']) assert.ok(!/christmas-trees|Christmas Tree/i.test(await get(p)), 'no tree links or text on ' + p);
  assert.match(await get('/seasonal/'), /Ask About Seasonal Items/);
  for (const p of ['/christmas-trees/', '/christmas-trees/order/', '/christmas-trees/prices/']) assert.match(await get(p), /http-equiv="refresh" content="0; url=\/seasonal\/"/);
});

test('Christmas in DENA page is retired: /trees (flyer QR code) goes to Seasonal Items', async () => {
  for (const p of ['/trees', '/trees/', '/TREES', '/Trees/']) {
    const r = await fetch(BASE + p, { redirect: 'manual' });
    assert.equal(r.status, 307, p); assert.equal(r.headers.get('location'), '/seasonal/');
  }
  assert.ok(!/waynesfashion\.com\/trees</.test(await (await fetch(BASE + '/sitemap.xml')).text()));
});
