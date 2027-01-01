/* Custom UV & 3D Prints (Print Queen 3D) — pricing, catalog and inquiry bridge. No database needed. */
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('../pq.js');
const { normalize, buildQuoteRequest, pickupHours } = require('../api/_lib/pq');
const snap = require('../pq-catalog.json');
const ornament = require('./fixtures/ornament.json'); // seasonal product: only in the live catalog around Christmas
const P = id => snap.products.find(p => p.id === id) || (id === ornament.id ? ornament : undefined);

test('ornament bundle deals match printqueen3d.com (2 for $20, 4 for $38)', () => {
  const p = P('personalized-christmas-sweater-ornament'), st = { values: {}, addOns: new Set() };
  assert.equal(H.lineTotal(p, st, 1), 12.99);
  assert.equal(H.lineTotal(p, st, 2), 20);
  assert.equal(H.lineTotal(p, st, 3), 32.99);
  assert.equal(H.lineTotal(p, st, 4), 38);
  assert.equal(H.lineTotal(p, st, 8), 76);
});

test('option prices, tri-color add-on and conditional fields', () => {
  const d = P('toys-fidgets-rose-crystal-dragon');
  assert.equal(H.unitPrice(d, { values: { size: 'Large' }, colorGroups: {}, addOns: new Set() }), 25.99);
  assert.equal(H.unitPrice(d, { values: { size: 'Medium' }, colorGroups: { filament_color: 'tri_color' }, addOns: new Set() }), 24.99);
  const f = { show_when: { field: 'a', equals: ['x', 'y'] } };
  assert.equal(H.fieldVisible(f, { a: 'x' }, []), true);
  assert.equal(H.fieldVisible(f, { a: 'z' }, []), false);
});

test('NFC stand add-ons use the stand builder prices', () => {
  const p = P('nfc-connect-duo'), i = p.add_on_options.findIndex(a => a.name === 'Business card slot');
  assert.equal(H.unitPrice(p, { values: {}, addOns: new Set([i]) }), 29.99);
});

test('shipping: free standard over $150, express manufacturing and 9.25% tax', () => {
  const ship = snap.shipping;
  assert.equal(H.orderEstimate(100, ship, { method: 'ship', shipOption: 'standard' }).shipping, 8.99);
  assert.equal(H.orderEstimate(150, ship, { method: 'ship', shipOption: 'standard' }).shipping, 0);
  assert.equal(H.orderEstimate(150, ship, { method: 'ship', shipOption: 'express' }).shipping, 39.99);
  const e = H.orderEstimate(20, ship, { method: 'pickup', rush: true });
  assert.deepEqual([e.shipping, e.rush, e.tax, e.total], [0, 20, 1.85, 41.85]);
});

test('card summaries match the printqueen3d.com cards', () => {
  const rows = H.variations(P('personalized-christmas-sweater-ornament'));
  assert.deepEqual(rows[0].chips.map(c => c.text + ' ' + c.price), ['2 for $20', '4 for $38']);
  assert.equal(H.formatPrice(36.99, '36.99'), '$36.99');
  assert.equal(H.formatPrice(39.99, 'Starting at'), 'Starting at $39.99');
});

test('snapshot: every collection has real products, absolute photo URLs, contact', () => {
  assert.ok(snap.collections.length >= 5 && snap.products.length >= 20);
  assert.ok(snap.collections.every(c => c.productIds.every(id => snap.products.some(p => p.id === id))));
  assert.ok(snap.products.every(p => (p.images || []).every(u => /^https:\/\//.test(u))));
  assert.equal(snap.contact.email, 'printqueen3d@gmail.com');
  assert.ok(snap.pickup.some(l => /Los Angeles/.test(l.address)));
});

test('normalize hides unpublished products and builds pickup hours', () => {
  const c = normalize({ products: [{ id: 'a', name: 'A', published: true, images: ['/assets/x.jpg'] }, { id: 'b', name: 'B', published: false }],
    collections: [{ id: 'c', name: 'C', product_ids: ['a', 'b'] }] });
  assert.deepEqual(c.collections[0].productIds, ['a']);
  assert.equal(c.products[0].images[0], 'https://www.printqueen3d.com/assets/x.jpg');
  const day = d => ({ day: d, enabled: true, time_slots: [{ start_time: '10:00', end_time: '11:00' }, { start_time: '20:00', end_time: '21:00' }] });
  assert.equal(pickupHours({ schedule: [day('wednesday'), day('thursday'), day('friday'), day('saturday')] }), 'Wed–Sat 10am–9pm');
});

test('inquiry mapping for the Print Queen 3D admin inbox', () => {
  assert.ok(buildQuoteRequest({ name: '', email: 'x' }).errors.length);
  const { request } = buildQuoteRequest({ name: 'Jane', email: 'j@x.com', phone: '626 555 1212', productName: 'Ornament', personalization: ['Nandi'],
    details: 'Qty 1', fulfillment: 'Pickup Altadena', photoUrls: ['https://res.cloudinary.com/a.jpg', 'javascript:alert(1)'] });
  assert.match(request.project_details, /WAYNE'S FASHION WEBSITE/);
  assert.equal(request.attachment_image_url, 'https://res.cloudinary.com/a.jpg');
  assert.deepEqual(request.personalization, ['Nandi']);
});

test('inquiry endpoint forwards photos and the request', async () => {
  const calls = [];
  const fake = async (url, opt) => { calls.push(url); return { ok: true, status: 200, json: async () => ({ secure_url: 'https://res.cloudinary.com/u.jpg' }), text: async () => '{"id":"q1"}' }; };
  const handler = require('../api/pq/inquiry').handler(fake);
  let out = null; const res = { setHeader() {}, end(b) { out = JSON.parse(b); } };
  await handler({ method: 'POST', headers: { 'content-type': 'application/json' }, body: { name: 'Jane', email: 'j@x.com', phone: '6265551212', productName: 'X',
    photos: [{ name: 'a.png', data: 'data:image/png;base64,iVBORw0KGgo=' }] } }, res);
  assert.equal(res.statusCode, 200); assert.equal(out.id, 'q1');
  assert.deepEqual(calls.map(u => u.replace(/^.*\/api/, '/api')), ['/api/custom-quote-uploads', '/api/custom-quote-requests']);
});
