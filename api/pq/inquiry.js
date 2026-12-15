/* POST /api/pq/inquiry — sends a Custom UV & 3D Prints order request from Wayne's site to
   Print Queen 3D's admin inbox (printqueen3d.com Admin → Inquiries), with optional photos. */
const { buildQuoteRequest, postJson, uploadPhoto } = require('../_lib/pq');

const MAX_BODY = 9 * 1024 * 1024; // up to 3 resized photos as data URLs

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

async function readJson(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body;
  if (typeof req.body === 'string') return JSON.parse(req.body || '{}');
  const chunks = []; let size = 0;
  for await (const c of req) { size += c.length; if (size > MAX_BODY) throw Object.assign(new Error('Too large'), { status: 413 }); chunks.push(c); }
  const s = Buffer.concat(chunks).toString('utf8');
  return s ? JSON.parse(s) : {};
}

function handler(fetchImpl = fetch) {
  return async (req, res) => {
    if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return send(res, 405, { error: 'Method not allowed' }); }
    if (!/application\/json/i.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'Send JSON' });
    let body;
    try { body = await readJson(req); } catch (e) { return send(res, e.status || 400, { error: e.status === 413 ? 'Photos are too large. Please send smaller photos.' : 'Invalid request' }); }
    if (body.website) return send(res, 200, { ok: true }); // honeypot: pretend success
    const built = buildQuoteRequest(body);
    if (built.errors) return send(res, 400, { error: 'Please complete: ' + built.errors.join(', ') });
    const photos = (Array.isArray(body.photos) ? body.photos : []).slice(0, 3);
    const urls = (Array.isArray(body.photoUrls) ? body.photoUrls : []).filter(u => /^https:\/\/res\.cloudinary\.com\//.test(String(u)));
    try {
      for (const p of photos) urls.push(await uploadPhoto(p && p.data, p && p.name, fetchImpl));
    } catch (e) {
      return send(res, e.status === 400 || e.status === 413 ? e.status : 502, { error: e.status === 413 ? 'Photo must be 6 MB or smaller.' : e.status === 400 ? 'Photos must be images (JPG, PNG or WebP).' : 'We could not upload your photo. Please try again, or email it to us.' });
    }
    const again = buildQuoteRequest({ ...body, photoUrls: urls });
    try {
      const r = await postJson('/api/custom-quote-requests', again.request, fetchImpl);
      if (!r.ok) {
        console.error('[pq] inquiry rejected', r.status, r.data && r.data.detail);
        const detail = r.data && typeof r.data.detail === 'string' ? r.data.detail : null;
        return send(res, r.status >= 500 ? 502 : 400, { error: detail || 'We could not send your request. Please call or email us.' });
      }
      return send(res, 200, { ok: true, id: (r.data && r.data.id) || null, photos: urls.length });
    } catch (e) {
      console.error('[pq] inquiry failed', e.message);
      return send(res, 502, { error: 'We could not reach Print Queen 3D. Please call or email us.' });
    }
  };
}

module.exports = handler();
module.exports.handler = handler;
