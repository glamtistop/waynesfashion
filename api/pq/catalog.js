/* GET /api/pq/catalog — Print Queen 3D's live collections, products, prices, shipping and pickup for the
   "Custom UV & 3D Prints" page. Cached at the edge for 5 minutes; falls back to the bundled snapshot. */
const path = require('path');
const fs = require('fs');
const { loadLive } = require('../_lib/pq');

let memo = null; // warm-instance cache { at, data }
const TTL = 5 * 60 * 1000;

function send(res, status, body, cache) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', cache);
  res.end(JSON.stringify(body));
}

function snapshot() {
  try { return { ...JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'pq-catalog.json'), 'utf8')), source: 'snapshot' }; }
  catch { return null; }
}

module.exports = async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.setHeader('Allow', 'GET'); return send(res, 405, { error: 'Method not allowed' }, 'no-store'); }
  if (memo && Date.now() - memo.at < TTL) return send(res, 200, memo.data, 'public, max-age=120, s-maxage=600, stale-while-revalidate=86400');
  try {
    const data = await loadLive();
    memo = { at: Date.now(), data };
    return send(res, 200, data, 'public, max-age=120, s-maxage=600, stale-while-revalidate=86400');
  } catch (e) {
    console.error('[pq] live catalog failed:', e.message);
    const snap = (memo && memo.data) || snapshot();
    if (snap) return send(res, 200, snap, 'public, max-age=30, s-maxage=60');
    return send(res, 503, { error: 'Catalog temporarily unavailable' }, 'no-store');
  }
};
