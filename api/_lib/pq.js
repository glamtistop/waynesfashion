/* Print Queen 3D (printqueen3d.com) catalog + inquiry bridge for the "Custom UV & 3D Prints" page.
   The page mirrors Print Queen 3D's live collections, prices, options, shipping and pickup.
   Customer order requests are forwarded to Print Queen 3D's own admin inbox (Admin → Inquiries). */
const PQ_BASE = (process.env.PQ_API_BASE || 'https://www.printqueen3d.com').replace(/\/+$/, '');

/* Print Queen 3D contact details shown on Wayne's site. */
const PQ_CONTACT = {
  name: 'Print Queen 3D',
  phone: process.env.PQ_PHONE || '310-936-1893',
  email: process.env.PQ_EMAIL || 'printqueen3d@gmail.com',
  website: 'https://www.printqueen3d.com',
  instagram: '@printqueen3d'
};

const PRODUCT_KEYS = ['id', 'name', 'subtitle', 'description', 'long_description', 'price', 'price_prefix', 'compare_at_price',
  'compare_at_price_prefix', 'category', 'images', 'image_alt', 'badge', 'badge_color', 'sale_badge_enabled', 'available_colors',
  'material_details', 'platform_options', 'add_on_options', 'bundle_options', 'customization_fields', 'quantity_pricing',
  'bundle_group', 'bundle_group_label', 'personalization', 'promo_banner', 'product_page_note', 'product_page_section_title',
  'product_page_section_text', 'collection_ids', 'is_custom', 'stock', 'production_days_min', 'production_days_max',
  'available_for_pickup', 'pickup_only', 'tags', 'seo_description'];

/* "/assets/…" paths on printqueen3d.com become absolute so Wayne's site can show the same photos. */
function absolutize(v) {
  if (typeof v === 'string') return /^\/(assets|static|images)\//.test(v) ? PQ_BASE + v : v;
  if (Array.isArray(v)) return v.map(absolutize);
  if (v && typeof v === 'object') { const o = {}; for (const [k, x] of Object.entries(v)) o[k] = absolutize(x); return o; }
  return v;
}

const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const DAY_ABBR = { monday: 'Mon', tuesday: 'Tue', wednesday: 'Wed', thursday: 'Thu', friday: 'Fri', saturday: 'Sat', sunday: 'Sun' };
const clock = t => { const [h, m] = String(t || '').split(':').map(Number); if (!isFinite(h)) return ''; const ap = h >= 12 ? 'pm' : 'am', hh = h % 12 || 12; return hh + (m ? ':' + String(m).padStart(2, '0') : '') + ap; };
/* Turns a pickup schedule into "Wed–Sat 10am–9pm" style text. */
function pickupHours(loc) {
  if (loc.hours_display) return loc.hours_display;
  const on = (loc.schedule || []).filter(d => d.enabled && (d.time_slots || []).length);
  if (!on.length) return '';
  const groups = [];
  for (const d of on) {
    const slots = d.time_slots, span = clock(slots[0].start_time) + '–' + clock(slots[slots.length - 1].end_time);
    const last = groups[groups.length - 1];
    if (last && last.span === span && DAYS.indexOf(d.day) === DAYS.indexOf(last.to) + 1) last.to = d.day;
    else groups.push({ from: d.day, to: d.day, span });
  }
  return groups.map(g => (g.from === g.to ? DAY_ABBR[g.from] : DAY_ABBR[g.from] + '–' + DAY_ABBR[g.to]) + ' ' + g.span).join(' • ');
}

function sectionContent(siteConfig, id) {
  const s = ((siteConfig && siteConfig.homepage_sections) || []).find(x => x && x.id === id);
  return (s && s.enabled !== false && s.content) || {};
}

/* Builds the trimmed catalog the page needs from Print Queen 3D's public API responses. */
function normalize({ products, collections, siteConfig, pickup, shipping, promotions }) {
  const published = (Array.isArray(products) ? products : []).filter(p => p && p.published !== false && p.id && p.name);
  const byId = new Map(published.map(p => [p.id, p]));
  const cols = (Array.isArray(collections) ? collections : []).filter(c => c && c.id && c.name).map(c => {
    const ids = [];
    (c.product_ids || []).forEach(id => { if (byId.has(id) && !ids.includes(id)) ids.push(id); });
    published.forEach(p => { if ((p.collection_ids || []).includes(c.id) && !ids.includes(p.id)) ids.push(p.id); });
    return absolutize({ id: c.id, name: c.name, description: c.description || '', image: c.image_url || c.cover_image_url || '', imageAlt: c.image_alt || '', productIds: ids });
  });
  const hero = sectionContent(siteConfig, 'hero'), marquee = sectionContent(siteConfig, 'marquee'), why = sectionContent(siteConfig, 'why_choose_us');
  const faq = sectionContent(siteConfig, 'faq'), materials = sectionContent(siteConfig, 'materials_page'), ship = sectionContent(siteConfig, 'shipping_policy_page');
  const design = sectionContent(siteConfig, 'design_cta');
  const settings = (siteConfig && siteConfig.settings) || {}, ci = settings.contact_info || {};
  const sh = shipping || {};
  return {
    source: 'live', updatedAt: new Date().toISOString(), base: PQ_BASE,
    contact: { ...PQ_CONTACT, phone: process.env.PQ_PHONE || PQ_CONTACT.phone, email: ci.email || PQ_CONTACT.email },
    hero: absolutize({ badge: hero.badge_label || '', headline: hero.headline || '', subheadline: hero.subheadline || '', chips: hero.highlight_chips || [],
      image: ((settings.hero_images || {}).desktop_images || [])[0] || '', mobileImage: (settings.hero_images || {}).mobile_image || '' }),
    marquee: (marquee.marquee_messages || []).map(s => String(s).trim()).filter(Boolean),
    why: { headline: why.headline || '', description: why.description || '', cards: why.info_cards || [] },
    design: { headline: design.headline || '', description: design.description || '', steps: design.step_titles || [] },
    collections: cols,
    products: published.map(p => { const o = {}; PRODUCT_KEYS.forEach(k => { if (p[k] !== undefined && p[k] !== null && p[k] !== '') o[k] = p[k]; }); return absolutize(o); }),
    shipping: {
      options: (sh.shipping_options || []).filter(o => o.enabled !== false).sort((a, b) => (a.order || 0) - (b.order || 0) || (a.price || 0) - (b.price || 0))
        .map(o => ({ id: o.id, name: o.name, description: o.description || '', price: Number(o.price || 0) })),
      freeOptionId: sh.free_shipping_option_id || null,
      freeEnabled: sh.free_shipping_enabled !== false,
      freeThreshold: Number(sh.free_shipping_threshold ?? 150),
      rushEnabled: sh.rush_order_enabled !== false,
      rushPrice: Number(sh.rush_order_price ?? 25),
      rushLabel: sh.rush_order_label || 'Rush Order',
      rushDescription: sh.rush_order_description || '',
      rushDays: [sh.rush_order_days_min, sh.rush_order_days_max].filter(v => v != null),
      pickupNote: sh.pickup_confirmation_note || '',
      taxRate: 0.0925,
      policy: ship.description || ''
    },
    pickup: (Array.isArray(pickup) ? pickup : []).filter(l => l && l.enabled !== false).sort((a, b) => (a.order || 0) - (b.order || 0)).map(l => ({
      id: l.id, name: l.name, address: [l.address, [l.city, [l.state, l.zip_code].filter(Boolean).join(' ')].filter(Boolean).join(', ')].filter(Boolean).join(', '),
      city: l.city || '', phone: l.phone || '', hours: pickupHours(l), notes: l.notes || ''
    })),
    faq: { headline: faq.headline || 'Frequently Asked Questions', subheadline: faq.subheadline || '', items: faq.faq_items || [] },
    materials: absolutize({ badge: materials.badge_label || '', headline: materials.headline || '', description: materials.description || '',
      cardsHeading: materials.cards_heading || '', cards: materials.info_cards || [], faqHeading: materials.faq_heading || '', faq: materials.faq_items || [] }),
    promotions: (promotions && Array.isArray(promotions.promotions) ? promotions.promotions : Array.isArray(promotions) ? promotions : [])
  };
}

async function fetchJson(path, timeoutMs = 8000, fetchImpl = fetch) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetchImpl(PQ_BASE + path, { signal: ctl.signal, headers: { Accept: 'application/json', 'User-Agent': 'waynesfashion.com catalog' } });
    if (!r.ok) throw Object.assign(new Error('Print Queen 3D ' + path + ' → HTTP ' + r.status), { status: r.status });
    return await r.json();
  } finally { clearTimeout(t); }
}

/* Products and collections are required; the rest falls back to empty if one call fails. */
async function loadLive(fetchImpl = fetch) {
  const opt = p => fetchJson(p, 8000, fetchImpl).catch(e => { console.warn('[pq]', e.message); return null; });
  const [products, collections, siteConfig, pickup, shipping, promotions] = await Promise.all([
    fetchJson('/api/products?published=true', 9000, fetchImpl), fetchJson('/api/collections', 9000, fetchImpl),
    opt('/api/site-config'), opt('/api/pickup-locations'), opt('/api/shipping-settings'), opt('/api/promotions/active')]);
  if (!Array.isArray(products) || !products.length) throw new Error('Print Queen 3D returned no products');
  return normalize({ products, collections, siteConfig, pickup, shipping, promotions });
}

/* ---------- Order requests → Print Queen 3D admin inbox ---------- */
const clip = (v, n) => String(v == null ? '' : v).replace(/\s+$/, '').slice(0, n);
const oneLine = (v, n) => clip(String(v == null ? '' : v).replace(/[\r\n]+/g, ' ').trim(), n);

/* Validates the browser's request and maps it to Print Queen 3D's /api/custom-quote-requests fields. */
function buildQuoteRequest(b) {
  const errors = [];
  const full_name = oneLine(b.name, 120), email = oneLine(b.email, 200), phone = oneLine(b.phone, 40);
  if (!full_name) errors.push('name');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push('valid email');
  if (!phone || phone.replace(/\D/g, '').length < 7) errors.push('phone');
  const product = oneLine(b.productName, 200);
  const details = clip(b.details, 6000);
  if (!product && details.trim().length < 5) errors.push('what you would like');
  if (errors.length) return { errors };
  const lines = ["🛍️ ORDER REQUEST FROM WAYNE'S FASHION WEBSITE (waynesfashion.com — Custom UV & 3D Prints page)"];
  if (b.reference) lines.push('Reference: ' + oneLine(b.reference, 40));
  if (details) lines.push('', details);
  if (b.fulfillment) lines.push('', 'Fulfillment: ' + oneLine(b.fulfillment, 300));
  if (b.address) lines.push('Ship to: ' + oneLine(b.address, 300));
  if (b.estimate) lines.push('Estimated total shown on site: ' + oneLine(b.estimate, 300));
  if (b.notes) lines.push('', 'Customer notes: ' + clip(b.notes, 1500));
  if (b.contactBy) lines.push('Best way to reach: ' + oneLine(b.contactBy, 40));
  const names = (Array.isArray(b.personalization) ? b.personalization : []).map(n => oneLine(n, 80)).filter(Boolean).slice(0, 100);
  const links = (Array.isArray(b.links) ? b.links : []).map(n => oneLine(n, 500)).filter(Boolean).slice(0, 10);
  const photos = (Array.isArray(b.photoUrls) ? b.photoUrls : []).map(u => oneLine(u, 600)).filter(u => /^https:\/\//.test(u)).slice(0, 6);
  if (photos.length > 1) lines.push('', 'Uploaded photos:', ...photos);
  return {
    request: {
      full_name, email, phone,
      use_type: oneLine(b.useType, 40) || null,
      product_id: oneLine(b.productId, 120) || null,
      product_name: product || null,
      creation_type: "Wayne's Fashion website order request",
      personalization: names,
      quantity_needed: oneLine(b.quantity, 20) || null,
      preferred_colors: oneLine(b.colors, 300) || null,
      size_needed: oneLine(b.size, 120) || null,
      need_by_date: oneLine(b.needBy, 40) || null,
      budget_range: oneLine(b.budget, 80) || null,
      nfc_link: links[0] || null, nfc_links: links,
      project_details: clip(lines.join('\n'), 9000),
      delivery_method: oneLine(b.fulfillment, 200) || null,
      delivery_fee: Number.isFinite(+b.deliveryFee) ? +b.deliveryFee : null,
      attachment_image_url: photos[0] || null,
      production_preference: oneLine(b.production, 40) || null,
      shipping_zip: oneLine(b.zip, 10) || null,
      occasion: oneLine(b.occasion, 120) || null,
      hp_field: oneLine(b.website, 200) || null
    }
  };
}

async function postJson(path, body, fetchImpl = fetch, timeoutMs = 15000) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetchImpl(PQ_BASE + path, { method: 'POST', signal: ctl.signal, headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body) });
    const text = await r.text(); let data = null; try { data = JSON.parse(text); } catch { /* not json */ }
    return { ok: r.ok, status: r.status, data };
  } finally { clearTimeout(t); }
}

/* Uploads one photo (data URL) through Print Queen 3D's public quote-upload endpoint; returns its https URL. */
async function uploadPhoto(dataUrl, fileName, fetchImpl = fetch) {
  const m = /^data:(image\/(?:jpeg|png|webp|gif|heic|heif));base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!m) throw Object.assign(new Error('Photo must be an image'), { status: 400 });
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > 6 * 1024 * 1024) throw Object.assign(new Error('Photo must be 6 MB or smaller'), { status: 413 });
  const fd = new FormData();
  fd.append('file', new Blob([buf], { type: m[1] }), oneLine(fileName, 80).replace(/[^\w.\- ]/g, '') || 'photo.jpg');
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 20000);
  try {
    const r = await fetchImpl(PQ_BASE + '/api/custom-quote-uploads', { method: 'POST', body: fd, signal: ctl.signal });
    const data = await r.json().catch(() => null);
    const url = data && (data.secure_url || data.url);
    if (!r.ok || !url) throw Object.assign(new Error('Photo upload failed'), { status: 502 });
    return url;
  } finally { clearTimeout(t); }
}

module.exports = { PQ_BASE, PQ_CONTACT, normalize, loadLive, pickupHours, absolutize, buildQuoteRequest, postJson, uploadPhoto };
