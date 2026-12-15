/* Custom UV & 3D Prints — Print Queen 3D's collections on Wayne's Fashion.
   Products, prices, options, discounts, shipping and pickup come live from printqueen3d.com (via /api/pq/catalog),
   so they always match Print Queen 3D. Order requests go to Print Queen 3D's admin inbox (via /api/pq/inquiry).
   Used by app.js on /custom-uv-3d-prints/ and on the Christmas tree order page. */
(function (root) {
'use strict';

/* ---------- pricing helpers (same rules as printqueen3d.com) ---------- */
const toCents = v => Math.round(Number(v || 0) * 100);
const PAGE = '/custom-uv-3d-prints/';
const TRI_COLOR_PRICE = 5;
const RIBBON_OPTIONS = ['White', 'Red', 'Green', 'Gold', 'Silver', 'Black', 'Pink'];
const TRI_COMPANIONS = ['White', 'Black', 'Gold', 'Silver'];
const COLORS = ['Crimson Red', 'Ruby Red', 'Coral Pink', 'Blush Pink', 'Rose Gold', 'Lavender', 'Royal Purple', 'Deep Purple', 'Sky Blue', 'Ocean Blue', 'Navy Blue', 'Teal', 'Mint Green', 'Emerald Green', 'Forest Green', 'Sage Green', 'Sunshine Yellow', 'Mustard Yellow', 'Lemon Yellow', 'Peach', 'Burnt Orange', 'Tangerine', 'Chocolate Brown', 'Mocha', 'Cream', 'Ivory', 'Pure White', 'Pearl White', 'Silver', 'Charcoal', 'Jet Black', 'Midnight Black'];
/* The NFC stand builder on printqueen3d.com charges these for its extras. */
const STAND_ADDON_PRICES = { 'business card slot': 10, 'square reader holder': 15, 'glitter finish': 5, 'matching nfc keychain': 10 };

const optValue = o => (typeof o === 'string' ? o : (o && (o.value || o.label || o.name)) || '');
const optLabel = o => (typeof o === 'string' ? o : (o && (o.label || o.name || o.value)) || '');
const shortLabel = t => String(t || '').replace(/\s*\([^)]*\)\s*$/, '').trim();
const fieldName = f => shortLabel(String((f && f.label) || '').replace(/\s*\(optional\)\s*/i, ''));
const isStand = p => /nfc/i.test((p.category || '') + ' ' + p.name) && /stand|hub/i.test(p.name);
const isPersonalized = p => !!(p && p.personalization && p.personalization.enabled);

function cleanTiers(tiers) {
  const best = new Map();
  (Array.isArray(tiers) ? tiers : []).forEach(t => {
    const q = parseInt(t && t.quantity, 10), c = toCents(t && t.total);
    if (q >= 1 && q <= 100 && c > 0) best.set(q, Math.min(c, best.get(q) ?? c));
  });
  return [...best.entries()].sort((a, b) => a[0] - b[0]);
}
/* Cheapest way to buy `qty` from the bundle deals (e.g. 2 for $20, 4 for $38); single pieces at the unit price. */
function bestTotalCents(tiers, qty, unitCents) {
  const opts = new Map(cleanTiers(tiers));
  if (unitCents > 0) opts.set(1, Math.min(unitCents, opts.get(1) ?? unitCents));
  if (qty <= 0 || !opts.size) return Math.max(0, qty) * unitCents;
  const cost = [0, ...Array(qty).fill(Infinity)];
  for (let n = 1; n <= qty; n++) opts.forEach((c, size) => { if (size <= n && cost[n - size] + c < cost[n]) cost[n] = cost[n - size] + c; });
  return isFinite(cost[qty]) ? cost[qty] : qty * unitCents;
}
function formatPrice(price, prefix) {
  const label = /^[\s$\d.,]*$/.test(String(prefix || '')) ? '' : prefix;
  return (label ? label + ' ' : '') + '$' + Number(price || 0).toFixed(2);
}
const money = v => '$' + Number(v || 0).toFixed(2);
const moneyShort = v => { const n = Number(v || 0); return '$' + (Number.isInteger(n) ? n : n.toFixed(2)); };

/* A field with show_when only appears when another field has that value (and its controller is visible). */
function fieldVisible(field, values, fields, depth = 0) {
  const rule = field && field.show_when;
  if (!rule || !rule.field) return true;
  const ctl = (fields || []).find(f => f.id === rule.field);
  if (ctl && depth < 5 && !fieldVisible(ctl, values, fields, depth + 1)) return false;
  const cur = values[rule.field] ?? (ctl && ctl.default);
  if (Object.prototype.hasOwnProperty.call(rule, 'not_equals')) return Array.isArray(rule.not_equals) ? !rule.not_equals.includes(cur) : cur !== rule.not_equals;
  return Array.isArray(rule.equals) ? rule.equals.includes(cur) : cur === rule.equals;
}
function fieldAdjustment(field, value, values) {
  if (value === undefined || value === null || value === '' || value === false) return 0;
  const rule = field && field.price_adjustments_by;
  if (rule && rule.field && rule.prices) {
    const table = rule.prices[values[rule.field]];
    if (table && Object.prototype.hasOwnProperty.call(table, String(value))) return Number(table[String(value)] || 0);
  }
  return Number((field && field.price_adjustments && field.price_adjustments[String(value)]) || 0);
}
/* Price of one item with the chosen options. state = { values, colorGroups, addOns:Set, bundle } */
function unitPrice(p, state) {
  const fields = p.customization_fields || [], values = state.values || {};
  if (state.bundle != null && p.bundle_options && p.bundle_options[state.bundle]) return Math.round((Number(p.bundle_options[state.bundle].price || 0) + addOnTotal(p, state)) * 100) / 100;
  let total = Number(p.price || 0);
  fields.forEach(f => { if (fieldVisible(f, values, fields)) total += fieldAdjustment(f, values[f.id] ?? f.default, values); });
  if (triField(p, state)) total += TRI_COLOR_PRICE;
  return Math.round((total + addOnTotal(p, state)) * 100) / 100;
}
function triField(p, state) {
  const fields = p.customization_fields || [];
  return fields.find(f => f.type === 'filament_color' && fieldVisible(f, state.values || {}, fields) && (state.colorGroups || {})[f.id] === 'tri_color') || null;
}
function addOnPrice(p, a) {
  const k = String(a.name || '').toLowerCase();
  return isStand(p) && STAND_ADDON_PRICES[k] != null ? STAND_ADDON_PRICES[k] : Number(a.price || 0);
}
function addOnTotal(p, state) {
  return (p.add_on_options || []).reduce((t, a, i) => t + (state.addOns && state.addOns.has(i) ? addOnPrice(p, a) : 0), 0);
}
/* Total for the quantity, using the product's bundle deals when it has them. */
function lineTotal(p, state, qty) {
  const unit = unitPrice(p, state);
  if (cleanTiers(p.quantity_pricing).length) return bestTotalCents(p.quantity_pricing, qty, toCents(unit)) / 100;
  return Math.round(unit * qty * 100) / 100;
}
/* Shipping, Express Manufacturing and 9.25% tax — the same as checkout on printqueen3d.com. */
function orderEstimate(subtotal, ship, f) {
  let shipping = 0;
  if (f.method === 'ship') {
    const o = (ship.options || []).find(x => x.id === f.shipOption) || (ship.options || [])[0];
    shipping = o ? (ship.freeEnabled && o.id === ship.freeOptionId && subtotal >= ship.freeThreshold ? 0 : Number(o.price)) : 0;
  }
  const rush = f.rush && ship.rushEnabled ? Number(ship.rushPrice || 0) : 0;
  const tax = Math.round(subtotal * (ship.taxRate ?? 0.0925) * 100) / 100;
  return { subtotal, shipping, rush, tax, total: Math.round((subtotal + shipping + rush + tax) * 100) / 100 };
}

/* What a product card shows under the description (same as the printqueen3d.com cards). */
function variations(p) {
  const rows = [], base = Number(p.price || 0);
  if (isPersonalized(p)) {
    let bestEach = base;
    const deals = cleanTiers(p.quantity_pricing).filter(([q]) => q > 1).filter(([q, c]) => { const each = c / 100 / q; if (each < bestEach - 0.001) { bestEach = each; return true; } return false; }).slice(0, 3);
    if (deals.length) rows.push({ label: 'Deals', chips: deals.map(([q, c]) => ({ text: q + ' for', price: moneyShort(c / 100) })) });
    const noun = (p.personalization.item_noun || 'item');
    rows.push({ label: 'Personalize', text: 'Your name on every ' + noun.toLowerCase() });
    if (/ornament/i.test(noun + ' ' + p.name)) rows.push({ label: 'Ribbon', text: 'White ribbon included · other colors free' });
    return rows;
  }
  const fields = (p.customization_fields || []).filter(f => !f.show_when && !f.admin_only), addOns = []; let colorFields = 0;
  fields.forEach(f => {
    const options = Array.isArray(f.options) ? f.options : [], prices = f.price_adjustments || {};
    if (f.type === 'filament_color') { colorFields++; return; }
    if (f.type === 'checkbox') { const x = Number(prices.true || prices.yes || 0); if (x > 0) addOns.push({ text: shortLabel(fieldName(f).replace(/^Add\s+/i, '')), price: '+' + moneyShort(x) }); return; }
    if (f.type === 'file' && f.required) { rows.push({ label: fieldName(f), text: 'Upload your own' }); return; }
    if (f.type === 'text' && f.required && Number(f.max_length) > 0) { rows.push({ label: fieldName(f), text: 'Up to ' + Number(f.max_length) + ' characters' }); return; }
    if (f.type === 'select' && /ribbon/i.test(fieldName(f))) { rows.push({ label: 'Ribbon', text: 'White ribbon included · other colors free' }); return; }
    if (f.type !== 'select' || options.length < 2) return;
    const images = options.map(o => (typeof o === 'object' ? o && o.image : null)).filter(Boolean);
    if (images.length >= 2) { rows.push({ label: fieldName(f).replace(/^Choose Your\s+/i, '') || 'Designs', count: options.length, images: images.slice(0, 5) }); return; }
    if (options.some(o => Number(prices[optValue(o)] || 0) !== 0)) rows.push({ label: fieldName(f), chips: options.map(o => ({ text: shortLabel(optLabel(o)), price: moneyShort(base + Number(prices[optValue(o)] || 0)) })) });
    else if (options.length <= 4) rows.push({ label: fieldName(f), chips: options.map(o => ({ text: shortLabel(optLabel(o)) })) });
    else rows.push({ label: fieldName(f), text: options.length + ' choices' });
  });
  (p.add_on_options || []).forEach(a => { if (!a || !a.name) return; const x = Number(a.price || 0); addOns.push({ text: a.name, price: x > 0 ? '+' + moneyShort(x) : (a.label || 'Included') }); });
  if (addOns.length) rows.push({ label: 'Add-ons', chips: addOns.slice(0, 5) });
  const plats = (p.platform_options || []).filter(Boolean);
  if (plats.length) rows.push({ label: 'Connects to', text: plats.length > 4 ? plats.slice(0, 4).join(', ') + ' + ' + (plats.length - 4) + ' more' : plats.join(', ') });
  if (colorFields) rows.push({ label: 'Colors', text: colorFields > 1 ? 'Pick up to ' + colorFields + ' colors' : 'Pick your color' });
  const rank = r => (r.images ? 0 : r.chips && r.chips.some(c => c.price) ? 1 : 2);
  return rows.map((row, i) => ({ row, i })).sort((a, b) => rank(a.row) - rank(b.row) || a.i - b.i).map(x => x.row).slice(0, 4);
}

const helpers = { cleanTiers, bestTotalCents, formatPrice, fieldVisible, fieldAdjustment, unitPrice, lineTotal, orderEstimate, variations, isStand, addOnPrice };
if (typeof document === 'undefined') { if (typeof module !== 'undefined' && module.exports) module.exports = helpers; return; }

/* ---------- browser UI ---------- */
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const telHref = p => 'tel:' + String(p).replace(/[^\d+]/g, '');
/* Live prices from printqueen3d.com; if that takes more than 2.5s, show the saved copy so the page never hangs. */
let catalogP = null;
function catalog() {
  if (catalogP) return catalogP;
  const json = r => { if (!r.ok) throw new Error(r.status); return r.json(); };
  const live = fetch('/api/pq/catalog').then(json);
  const saved = () => fetch('/pq-catalog.json').then(json);
  const slow = new Promise(res => setTimeout(res, 2500)).then(saved);
  catalogP = Promise.any([live, slow]).catch(() => saved()).catch(e => { catalogP = null; throw e; });
  return catalogP;
}
/* start loading right away on pages that need it (in parallel with the rest of the site) */
if (/^\/(custom-uv-3d-prints|christmas-trees\/order)/.test(location.pathname)) catalog().catch(() => {});

/* Photos from printqueen3d.com: small WebP copies first, original as fallback. */
function img(url, alt, cls, eager) {
  if (!url) return `<span class="pq-noimg">🖨️</span>`;
  let src = url, srcset = '';
  if (/^https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\//.test(url) && !/\/upload\/[a-z]_/.test(url)) src = url.replace('/upload/', '/upload/f_auto,q_auto,c_limit,w_700/');
  else if (/printqueen3d\.com\/assets\/.+\.(jpe?g|png)$/i.test(url)) { src = url + '.w480.webp'; srcset = `${url}.w480.webp 480w, ${url}.w828.webp 828w`; }
  return `<img${cls ? ` class="${cls}"` : ''} src="${esc(src)}"${srcset ? ` srcset="${esc(srcset)}" sizes="(max-width:600px) 92vw, 400px"` : ''} data-orig="${esc(url)}" alt="${esc(alt || '')}" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async" onerror="this.onerror=null;this.removeAttribute('srcset');this.src=this.dataset.orig">`;
}
/* Tiny, safe markdown for product write-ups (## headings, bullet lists, **bold**). */
function md(text) {
  const inline = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  const out = []; let list = false;
  String(text || '').split('\n').forEach(line => {
    const t = line.trim();
    if (/^[-*] /.test(t)) { if (!list) { out.push('<ul>'); list = true; } out.push('<li>' + inline(t.slice(2)) + '</li>'); return; }
    if (list) { out.push('</ul>'); list = false; }
    if (!t) return;
    const h = /^(#{2,4})\s+(.*)$/.exec(t);
    out.push(h ? `<h${h[1].length + 1}>${inline(h[2])}</h${h[1].length + 1}>` : '<p>' + inline(t) + '</p>');
  });
  if (list) out.push('</ul>');
  return out.join('');
}
const productUrl = id => PAGE + '?product=' + encodeURIComponent(id);
const pqProductUrl = (C, id) => C.base + '/products/' + encodeURIComponent(id);

function priceHtml(p) {
  const cmp = Number(p.compare_at_price || 0), cur = Number(p.price || 0);
  return `<div class="pq-price">${cmp > cur ? `<s>${esc(formatPrice(cmp, p.compare_at_price_prefix))}</s> ` : ''}<b>${esc(formatPrice(cur, p.price_prefix))}</b></div>`;
}
function badgeHtml(p) {
  if (!p.badge) return '';
  return `<span class="pq-badge" style="background:${/^#[0-9a-f]{3,8}$/i.test(p.badge_color || '') ? p.badge_color : '#d32f2f'}">${esc(p.badge)}</span>`;
}
function variationsHtml(p) {
  return variations(p).map(r => `<div class="pq-var"><span class="pq-var-l">${esc(r.label)}</span><span class="pq-var-v">${
    r.images ? r.images.map(u => img(u, '', 'pq-var-img')).join('') + `<small>${r.count} to choose from</small>`
    : r.chips ? r.chips.map(c => `<span class="pq-chip">${esc(c.text)}${c.price ? ` <b>${esc(c.price)}</b>` : ''}</span>`).join('') : esc(r.text)}</span></div>`).join('');
}
function card(p) {
  return `<article class="pq-card">
    <a class="pq-card-img" href="${productUrl(p.id)}" aria-label="${esc(p.name)}">${img((p.images || [])[0], p.image_alt || p.name)}${badgeHtml(p)}</a>
    <div class="pq-card-body">
      ${p.category ? `<p class="pq-cat">${esc(p.category)}</p>` : ''}
      <h3><a href="${productUrl(p.id)}">${esc(p.name)}</a></h3>
      ${p.subtitle ? `<p class="pq-sub">${esc(p.subtitle)}</p>` : ''}
      ${p.description ? `<p class="pq-desc">${esc(p.description)}</p>` : ''}
      ${p.is_custom !== false ? '<p class="pq-personal">Personalize with names, logos, colors, photos, QR codes, NFC links, or custom text.</p>' : ''}
      <div class="pq-vars">${variationsHtml(p)}</div>
      ${priceHtml(p)}
      <a class="btn pq-go" href="${productUrl(p.id)}">Customize Now</a>
      <p class="pq-made">${p.is_custom !== false ? 'Made to order' : 'Ready to order'}</p>
    </div></article>`;
}
function contactLine(C, D) {
  return `<p class="pq-contactline">📞 Call or text <a href="${telHref(C.contact.phone)}">${esc(C.contact.phone)}</a> &nbsp;•&nbsp; ✉️ <a href="mailto:${esc(C.contact.email)}">${esc(C.contact.email)}</a></p>`;
}
/* Pickup spots: Wayne's Fashion in Altadena plus Print Queen 3D's Los Angeles location(s). */
function pickups(C, D) {
  const s = (D && D.site) || {};
  return [{ id: 'altadena', name: "Wayne's Fashion — Altadena", address: s.address || '2308 N Lincoln Ave, Altadena, CA 91001', hours: s.hours || '' },
    ...(C.pickup || []).map(l => ({ id: l.id, name: (l.name || 'Print Queen 3D') + ' — ' + (l.city || 'Los Angeles'), address: l.address, hours: l.hours }))];
}
function marquee(C) {
  if (!C.marquee || !C.marquee.length) return '';
  const row = C.marquee.map(m => `<span>${esc(m)}</span><i>✦</i>`).join('');
  return `<div class="pq-marquee" aria-label="${esc(C.marquee.join('. '))}"><div class="pq-marquee-in" aria-hidden="true">${row}${row}</div></div>`;
}

/* ---------- page: /custom-uv-3d-prints/ ---------- */
function store(app, D) {
  const q = new URLSearchParams(location.search);
  app.innerHTML = `<div class="pq"><div class="pq-loading card">Loading Custom UV &amp; 3D Prints…</div></div>`;
  catalog().then(C => {
    if (!location.pathname.startsWith(PAGE.slice(0, -1))) return; // user navigated away
    const p = q.get('product') && C.products.find(x => x.id === q.get('product'));
    if (p) return productPage(app, D, C, p);
    listPage(app, D, C, q.get('collection') || '', q.get('q') || '');
  }).catch(() => {
    app.innerHTML = `<div class="pq"><div class="card warn">Our custom print catalog didn't load. Please refresh, or call or text <a href="tel:3109361893">310-936-1893</a> / email <a href="mailto:printqueen3d@gmail.com">printqueen3d@gmail.com</a>.</div></div>`;
  });
}

function listPage(app, D, C, colId, search) {
  const H = C.hero || {}, S = C.shipping || {}, pk = pickups(C, D);
  const promos = (C.promotions || []).filter(x => x && (x.title || x.name || x.code));
  app.innerHTML = `<div class="pq">
  ${marquee(C)}
  <section class="pq-hero"${H.image ? ` style="--pq-hero:url('${esc(H.image)}')"` : ''}>
    <p class="xm-kicker">${esc(H.badge || 'Custom 3D Creation Studio')} • by Print Queen 3D</p>
    <h1>${esc(H.headline || 'Custom UV & 3D Prints')}</h1>
    <p class="pq-lead">${esc(H.subheadline || '')}</p>
    ${(H.chips || []).length ? `<ul class="pq-chips">${H.chips.map(c => `<li>${esc(c)}</li>`).join('')}</ul>` : ''}
    <div class="pq-cta"><a class="btn" href="#pq-products">Shop Now</a><a class="btn gold" href="#pq-request">Start My Custom Project</a></div>
    <p class="pq-perks">Made in LA · ${S.freeEnabled ? `Free U.S. shipping ${moneyShort(S.freeThreshold)}+ · ` : ''}Free pickup in Altadena &amp; Los Angeles</p>
    ${contactLine(C, D)}
  </section>
  ${promos.map(x => `<div class="pq-promo">🎉 ${esc(x.title || x.name || '')}${x.code ? ` — use code <b>${esc(x.code)}</b>` : ''}${x.description ? ` · ${esc(x.description)}` : ''}</div>`).join('')}

  <section class="pq-sec" id="pq-collections">
    <h2>All Collections</h2><p class="pq-intro">Find personalized gifts, business products and custom creations.</p>
    <div class="pq-cols">${C.collections.map(c => `<a class="pq-col${c.id === colId ? ' on' : ''}" href="${PAGE}?collection=${encodeURIComponent(c.id)}" data-col="${esc(c.id)}">
      <div class="pq-col-img">${img(c.image, c.imageAlt || c.name)}</div><h3>${esc(c.name)}</h3><p>${esc(c.description)}</p></a>`).join('')}</div>
  </section>

  <section class="pq-sec" id="pq-products">
    <div id="pqHead"></div>
    <div class="pq-filters">
      <label for="pqCol">Category</label><select id="pqCol"><option value="">All collections</option>${C.collections.map(c => `<option value="${esc(c.id)}" ${c.id === colId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>
      <label for="pqSearch">Search</label><input id="pqSearch" type="search" placeholder="Search products" value="${esc(search)}" autocomplete="off">
    </div>
    <div id="pqGrid" class="pq-grid"></div>
  </section>

  ${C.why && C.why.cards && C.why.cards.length ? `<section class="pq-sec"><h2>${esc(C.why.headline)}</h2><p class="pq-intro">${esc(C.why.description)}</p>
    <div class="pq-why">${C.why.cards.map(w => `<div class="pq-box"><h3>${esc(w.title)}</h3><p>${esc(w.text)}</p></div>`).join('')}</div></section>` : ''}

  <section class="pq-sec" id="pq-shipping">
    <h2>Pickup &amp; Shipping</h2>
    <div class="pq-why">
      ${pk.map(l => `<div class="pq-box"><h3>📍 Free Pickup — ${esc(l.name.split(' — ')[1] || l.name)}</h3><p><b>${esc(l.name.split(' — ')[0])}</b><br>${esc(l.address)}</p>${l.hours ? `<p class="note">Pickup hours: ${esc(l.hours)}</p>` : ''}</div>`).join('')}
      <div class="pq-box"><h3>🚚 Ship to Me (U.S.)</h3><ul class="pq-list">${(S.options || []).map(o => `<li>${esc(o.name)} — ${money(o.price)} <span class="note">${esc(o.description)}</span></li>`).join('')}</ul>
        ${S.freeEnabled ? `<p><b>Free ${esc(((S.options || []).find(o => o.id === S.freeOptionId) || {}).name || 'standard shipping')} on orders ${money(S.freeThreshold)}+</b></p>` : ''}</div>
      ${S.rushEnabled ? `<div class="pq-box"><h3>⚡ ${esc(S.rushLabel)}</h3><p>${esc(S.rushDescription)} +${money(S.rushPrice)}${S.rushDays && S.rushDays.length === 2 ? ` · made in ${S.rushDays[0]}–${S.rushDays[1]} days` : ''}.</p><p class="note">Production typically takes 3–5 days after design approval. Shipping time is separate from production time.</p></div>` : ''}
    </div>
    <p class="note">You'll receive an email when your order is ready for pickup — please wait for it before you come by.</p>
    ${S.policy ? `<details class="pq-policy"><summary>Shipping Policy</summary><div class="prose">${md(S.policy)}</div></details>` : ''}
  </section>

  ${C.materials && C.materials.cards && C.materials.cards.length ? `<section class="pq-sec" id="pq-materials">
    ${C.materials.badge ? `<p class="xm-kicker">${esc(C.materials.badge)}</p>` : ''}<h2>${esc(C.materials.headline)}</h2><p class="pq-intro">${esc(C.materials.description)}</p>
    ${C.materials.cardsHeading ? `<h3 class="pq-h3">${esc(C.materials.cardsHeading)}</h3>` : ''}
    <div class="pq-why">${C.materials.cards.map(w => `<div class="pq-box"><h3>${esc(w.title)}</h3><p>${esc(w.text)}</p></div>`).join('')}</div>
    ${(C.materials.faq || []).length ? `<h3 class="pq-h3">${esc(C.materials.faqHeading || 'Special Effects & Finishes')}</h3><div class="xm-faq">${C.materials.faq.map(f => `<details><summary>${esc(f.question)}</summary><p>${esc(f.answer)}</p></details>`).join('')}</div>` : ''}
  </section>` : ''}

  ${C.faq && C.faq.items && C.faq.items.length ? `<section class="pq-sec"><h2>${esc(C.faq.headline)}</h2><p class="pq-intro">${esc(C.faq.subheadline)}</p>
    <div class="xm-faq">${C.faq.items.map(f => `<details><summary>${esc(f.question)}</summary><p>${esc(f.answer)}</p></details>`).join('')}
    <details><summary>Where can I pick up?</summary><p>${pk.map(l => esc(l.name + ': ' + l.address + (l.hours ? ' (' + l.hours + ')' : ''))).join('<br>')}</p></details></div></section>` : ''}

  <section class="pq-sec" id="pq-request">
    <h2>${esc((C.design && C.design.headline) || 'Have an idea? We’ll bring it to life.')}</h2>
    <p class="pq-intro">${esc((C.design && C.design.description) || '')}</p>
    ${C.design && C.design.steps && C.design.steps.length ? `<ol class="xm-steps">${C.design.steps.map((s, i) => `<li><b>${i + 1}</b><h3>${esc(s)}</h3></li>`).join('')}</ol>` : ''}
    ${customForm(C, D)}
  </section>
  <div class="card pq-contact"><h3>Questions? Contact Print Queen 3D</h3>${contactLine(C, D)}<p><a href="${esc(C.contact.website)}" target="_blank" rel="noopener">printqueen3d.com</a> · Instagram ${esc(C.contact.instagram)}</p></div>
  </div>`;

  const draw = () => {
    const cid = $('#pqCol').value, term = $('#pqSearch').value.trim().toLowerCase();
    const col = C.collections.find(c => c.id === cid);
    let list = col ? col.productIds.map(id => C.products.find(p => p.id === id)).filter(Boolean) : C.products;
    if (term) list = list.filter(p => [p.name, p.subtitle, p.description, p.category, ...(p.tags || [])].join(' ').toLowerCase().includes(term));
    $('#pqHead').innerHTML = col ? `<h2>${esc(col.name)}</h2><p class="pq-intro">${esc(col.description)}</p>` : `<h2>New Arrivals &amp; Ready-to-Order Items</h2><p class="pq-intro">Shop finished products and custom-ready designs.</p>`;
    $('#pqGrid').innerHTML = list.length ? list.map(card).join('')
      : `<div class="card note">${col && !col.productIds.length ? 'Tell us your idea and we’ll design it with you.' : 'No products match your search.'} <a class="btn small" href="#pq-request">Start My Custom Project</a></div>`;
    document.querySelectorAll('.pq-col').forEach(a => a.classList.toggle('on', a.dataset.col === cid));
    const u = new URL(location.href); cid ? u.searchParams.set('collection', cid) : u.searchParams.delete('collection'); term ? u.searchParams.set('q', term) : u.searchParams.delete('q');
    history.replaceState(null, '', u.pathname + u.search);
  };
  $('#pqCol').onchange = draw; $('#pqSearch').oninput = draw;
  app.querySelectorAll('[data-col]').forEach(a => a.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); $('#pqCol').value = a.dataset.col; draw(); $('#pq-products').scrollIntoView({ behavior: 'smooth' }); }));
  bindHashLinks(app);
  draw();
  bindCustomForm(app, C, D);
  if (colId || search) setTimeout(() => $('#pq-products').scrollIntoView(), 60);
}
/* In-page "#section" links scroll instead of re-routing the single-page site. */
function bindHashLinks(el) {
  el.querySelectorAll('a[href^="#"]').forEach(a => a.addEventListener('click', e => { const t = document.getElementById(a.getAttribute('href').slice(1)); if (t) { e.preventDefault(); t.scrollIntoView({ behavior: 'smooth' }); } }));
}

/* ---------- shared order-request pieces ---------- */
function fulfillmentHtml(C, D, prefix) {
  const S = C.shipping || {}, pk = pickups(C, D);
  return `<h3>How would you like to receive your order?</h3>
  <div class="choices pq-ful">
    ${pk.map((l, i) => `<label class="choice"><input type="radio" name="${prefix}ful" value="pickup:${esc(l.id)}" ${i ? '' : 'checked'}><span><b>Local Pickup — FREE</b><span class="note">${esc(l.name)}<br>${esc(l.address)}${l.hours ? '<br>' + esc(l.hours) : ''}</span></span></label>`).join('')}
    ${(S.options || []).length ? `<label class="choice"><input type="radio" name="${prefix}ful" value="ship"><span><b>Ship to Me</b><span class="note">U.S. addresses${S.freeEnabled ? ` · free standard shipping on ${money(S.freeThreshold)}+` : ''}</span></span></label>` : ''}
  </div>
  <div class="pq-shipbox" hidden>
    <label>Shipping speed</label>
    <div class="choices">${(S.options || []).map((o, i) => `<label class="choice"><input type="radio" name="${prefix}ship" value="${esc(o.id)}" ${i ? '' : 'checked'}><span><b>${esc(o.name)}</b><span class="note">${money(o.price)} · ${esc(o.description)}</span></span></label>`).join('')}</div>
    <div class="row"><div><label for="${prefix}addr">Shipping address</label><input id="${prefix}addr" name="address" autocomplete="street-address" placeholder="Street, city, state"></div>
      <div><label for="${prefix}zip">ZIP code</label><input id="${prefix}zip" name="zip" inputmode="numeric" autocomplete="postal-code" maxlength="10"></div></div>
  </div>
  ${S.rushEnabled ? `<label class="choice pq-rush"><input type="checkbox" name="rush"><span><b>⚡ ${esc(S.rushLabel)} +${money(S.rushPrice)}</b><span class="note">${esc(S.rushDescription)}</span></span></label>` : ''}
  ${S.pickupNote ? `<p class="note">Pickup: you'll get an email when your order is ready — please wait for it before you come by.</p>` : ''}`;
}
function contactHtml(prefix) {
  return `<h3>Your contact info</h3>
  <div class="row"><div><label for="${prefix}name">Full name *</label><input id="${prefix}name" name="name" autocomplete="name" required></div>
    <div><label for="${prefix}phone">Mobile phone *</label><input id="${prefix}phone" name="phone" type="tel" autocomplete="tel" required></div></div>
  <label for="${prefix}email">Email *</label><input id="${prefix}email" name="email" type="email" autocomplete="email" required>
  <label>Best way to reach you</label>
  <div class="choices">${['Text', 'Call', 'Email'].map((t, i) => `<label class="choice"><input type="radio" name="reach" value="${t}" ${i ? '' : 'checked'}><span><b>${t}</b></span></label>`).join('')}</div>
  <input type="text" name="website" class="hidden" tabindex="-1" autocomplete="off" aria-hidden="true">`;
}
function readFulfillment(f, C, D) {
  const v = (f.querySelector('input[name$="ful"]:checked') || {}).value || '';
  const S = C.shipping || {};
  if (v === 'ship') {
    const id = (f.querySelector('input[name$="ship"]:checked') || {}).value, o = (S.options || []).find(x => x.id === id) || (S.options || [])[0] || {};
    return { method: 'ship', shipOption: o.id, label: 'Ship to me — ' + (o.name || 'shipping'), address: f.address.value.trim(), zip: f.zip.value.trim(), rush: !!(f.rush && f.rush.checked) };
  }
  const l = pickups(C, D).find(x => 'pickup:' + x.id === v) || pickups(C, D)[0];
  return { method: 'pickup', label: 'Free local pickup — ' + l.name + ' (' + l.address + ')', rush: !!(f.rush && f.rush.checked) };
}
function bindFulfillment(f, onChange) {
  const sync = () => { const ship = (f.querySelector('input[name$="ful"]:checked') || {}).value === 'ship'; f.querySelector('.pq-shipbox').hidden = !ship; onChange && onChange(); };
  f.querySelectorAll('input[name$="ful"], input[name$="ship"], input[name="rush"]').forEach(i => i.addEventListener('change', sync)); sync();
}
/* Phone photos are resized in the browser (max 1600px JPEG) before sending. */
function resizePhoto(file) {
  return new Promise((resolve, reject) => {
    if (!file || !/^image\//.test(file.type)) return reject(new Error('Please choose an image file (JPG, PNG or WebP).'));
    const url = URL.createObjectURL(file), im = new Image();
    im.onload = () => {
      const k = Math.min(1, 1600 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k));
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url); resolve({ name: file.name.replace(/\.[^.]+$/, '') + '.jpg', data: c.toDataURL('image/jpeg', 0.85) });
    };
    im.onerror = () => { URL.revokeObjectURL(url); reject(new Error('That photo could not be read. Try a JPG or PNG.')); };
    im.src = url;
  });
}
async function sendInquiry(body) {
  const r = await fetch('/api/pq/inquiry', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || 'We could not send your request.');
  return data;
}
function contactErrors(f) {
  const err = [];
  if (!f.name.value.trim()) err.push('name');
  if (f.phone.value.replace(/\D/g, '').length < 7) err.push('phone');
  if (!/^\S+@\S+\.\S+$/.test(f.email.value.trim())) err.push('valid email');
  return err;
}
const reference = () => 'WF-' + Date.now().toString(36).toUpperCase().slice(-6);
function sentHtml(C, ref, extra) {
  return `<div class="ok pq-sent" role="status"><h3>✅ Request sent to Print Queen 3D!</h3><p>Reference <b>${esc(ref)}</b>. We'll review your details and contact you to confirm everything and send your payment link. Production starts after approval.</p>
    ${extra || ''}<p>Questions? Call or text <a href="${telHref(C.contact.phone)}">${esc(C.contact.phone)}</a> or email <a href="mailto:${esc(C.contact.email)}">${esc(C.contact.email)}</a>.</p></div>`;
}

/* General custom project / quote form */
function customForm(C, D) {
  return `<form id="pqCustom" class="card req-form" novalidate>
    <h3>Tell us about your project</h3>
    <div class="row"><div><label for="pcuse">Personal or business?</label><select id="pcuse" name="use"><option>Personal</option><option>Business</option><option>Event</option><option>Bulk / Team</option></select></div>
      <div><label for="pccol">What kind of item?</label><select id="pccol" name="kind">${C.collections.map(c => `<option>${esc(c.name.replace(/^\W+\s*/, ''))}</option>`).join('')}<option>UV printing on my own item</option><option>Something else</option></select></div></div>
    <label for="pcitem">What would you like made? *</label><input id="pcitem" name="item" placeholder="e.g. 50 logo keychains, a lithophane nightlight, NFC stand for my salon">
    <div class="row"><div><label for="pcqty">Quantity</label><input id="pcqty" name="qty" type="number" min="1" value="1" inputmode="numeric"></div>
      <div><label for="pcdate">Needed by</label><input id="pcdate" name="needBy" type="date"></div></div>
    <div class="row"><div><label for="pccolors">Colors</label><input id="pccolors" name="colors" placeholder="e.g. black & gold"></div>
      <div><label for="pcbudget">Budget (optional)</label><input id="pcbudget" name="budget" placeholder="e.g. $100"></div></div>
    <label for="pcdet">Details *</label><textarea id="pcdet" name="details" placeholder="Sizes, wording, names, links for NFC, finish (raised texture, gold foil, gloss)…"></textarea>
    <label for="pcphoto">Photo, logo or sketch (optional, up to 3)</label><input id="pcphoto" name="photos" type="file" accept="image/*" multiple>
    ${fulfillmentHtml(C, D, 'pc')}
    ${contactHtml('pc')}
    <div id="pcErr"></div>
    <button class="btn" type="submit" style="width:100%;margin-top:12px">Send to Print Queen 3D →</button>
    <p class="note">No payment now. Your request goes straight to Print Queen 3D and we'll reply with your quote. By sending you agree to be contacted about this request.</p>
  </form>`;
}
function bindCustomForm(app, C, D) {
  const f = $('#pqCustom', app); if (!f) return;
  bindFulfillment(f);
  f.onsubmit = async e => {
    e.preventDefault();
    const err = contactErrors(f);
    if (!f.item.value.trim()) err.unshift('what you would like made');
    if (f.details.value.trim().length < 5) err.push('details');
    const ful = readFulfillment(f, C, D);
    if (ful.method === 'ship' && (!ful.address || !ful.zip)) err.push('shipping address and ZIP');
    if (f.photos.files.length > 3) err.push('3 photos or fewer');
    if (err.length) { $('#pcErr').innerHTML = `<div class="warn" role="alert">Please complete: ${esc(err.join(', '))}</div>`; return; }
    const btn = f.querySelector('button[type=submit]'); btn.disabled = true; btn.textContent = 'Sending…'; $('#pcErr').innerHTML = '';
    try {
      const photos = []; for (const file of [...f.photos.files].slice(0, 3)) photos.push(await resizePhoto(file));
      const ref = reference();
      await sendInquiry({ reference: ref, name: f.name.value, email: f.email.value, phone: f.phone.value, useType: f.use.value,
        productName: f.kind.value + ' — ' + f.item.value.trim(), quantity: f.qty.value, needBy: f.needBy.value, colors: f.colors.value, budget: f.budget.value,
        details: `Custom project: ${f.item.value.trim()}\nType: ${f.kind.value}\nQuantity: ${f.qty.value || 1}\n\n${f.details.value.trim()}`,
        fulfillment: ful.label, address: ful.address, zip: ful.zip, production: ful.rush ? 'Express Manufacturing' : 'Standard',
        contactBy: (f.querySelector('input[name=reach]:checked') || {}).value, website: f.website.value, photos });
      f.outerHTML = sentHtml(C, ref);
    } catch (x) { btn.disabled = false; btn.textContent = 'Send to Print Queen 3D →'; $('#pcErr').innerHTML = `<div class="warn" role="alert">${esc(x.message)} You can also call or text ${esc(C.contact.phone)}.</div>`; }
  };
}

/* ---------- product page: /custom-uv-3d-prints/?product=… ---------- */
function productPage(app, D, C, p) {
  const fields = p.customization_fields || [], personal = isPersonalized(p), tiers = cleanTiers(p.quantity_pricing);
  const cols = C.collections.filter(c => c.productIds.includes(p.id));
  const st = { values: {}, colorGroups: {}, addOns: new Set(), bundle: null };
  fields.forEach(f => { if (f.default != null) st.values[f.id] = f.default; });
  (p.add_on_options || []).forEach((a, i) => { if (!Number(a.price) && /included/i.test(a.label || 'included')) st.addOns.add(i); });
  const imgs = (p.images || []).filter(Boolean);
  app.innerHTML = `<div class="pq pq-product">
  <p class="pq-crumbs"><a href="${PAGE}">Custom UV &amp; 3D Prints</a>${cols[0] ? ` › <a href="${PAGE}?collection=${encodeURIComponent(cols[0].id)}">${esc(cols[0].name)}</a>` : ''}</p>
  <div class="pq-pgrid">
    <div class="pq-gallery">
      <div class="pq-main">${img(imgs[0], p.image_alt || p.name, '', true)}${badgeHtml(p)}</div>
      ${imgs.length > 1 ? `<div class="pq-thumbs">${imgs.map((u, i) => `<button type="button" data-img="${i}" aria-label="Photo ${i + 1}">${img(u, '')}</button>`).join('')}</div>` : ''}
    </div>
    <div class="pq-info">
      ${p.category ? `<p class="pq-cat">${esc(p.category)}</p>` : ''}
      <h1>${esc(p.name)}</h1>
      ${p.subtitle ? `<p class="pq-sub">${esc(p.subtitle)}</p>` : ''}
      ${priceHtml(p)}
      ${p.promo_banner ? `<div class="pq-promo">🎄 ${esc(p.promo_banner)}</div>` : ''}
      ${tiers.length > 1 ? `<div class="pq-tiers"><b>${esc(p.bundle_group_label ? 'Mix & match ' + p.bundle_group_label.toLowerCase() : 'Quantity pricing')}:</b> ${tiers.map(([q, c]) => `<span class="pq-chip">${q} for <b>${moneyShort(c / 100)}</b></span>`).join('')}</div>` : ''}
      <p class="pq-desc-full">${esc(p.description || '')}</p>
      ${p.material_details ? `<p class="note">🧵 ${esc(p.material_details)}</p>` : ''}
      ${p.product_page_note ? `<p class="note">${esc(p.product_page_note)}</p>` : ''}
      ${contactLine(C, D)}
    </div>
  </div>

  <form id="pqOrder" class="card xm-form pq-order" novalidate>
    <h2>Customize &amp; Order</h2>
    ${(p.bundle_options || []).length ? `<h3>Choose a stand or bundle</h3><div class="choices">
      <label class="choice"><input type="radio" name="bundle" value="" checked><span><b>${esc(p.name)} only</b><span class="price">${esc(formatPrice(p.price, p.price_prefix))}</span></span></label>
      ${p.bundle_options.map((b, i) => `<label class="choice"><input type="radio" name="bundle" value="${i}"><span><b>${esc(b.name)}</b><span class="price">${money(b.price)}</span><span class="note">${esc((b.includes || []).join(' • '))}</span></span></label>`).join('')}</div>` : ''}
    <div id="pqFields"></div>
    ${(p.platform_options || []).length ? `<h3>Where should each tap go?</h3><p class="note">Pick your platforms and paste each link. We program the NFC to the exact link you provide.</p>
      <div class="choices pq-plats">${p.platform_options.map(x => `<label class="choice"><input type="checkbox" name="plat" value="${esc(x)}"><span><b>${esc(x)}</b></span></label>`).join('')}</div>
      <label for="pqlinks">Your links (one per line)</label><textarea id="pqlinks" name="links" placeholder="https://cash.app/$yourname&#10;https://instagram.com/yourpage"></textarea>` : ''}
    ${p.available_colors && p.available_colors.length && !fields.some(f => f.type === 'filament_color') ? `<label for="pqpcolor">Product color</label><select id="pqpcolor" name="pcolor"><option value="">Choose a color</option>${COLORS.map(c => `<option>${esc(c)}</option>`).join('')}</select>` : ''}
    ${(p.add_on_options || []).filter(a => !/rush/i.test(a.name)).length ? `<h3>Add-ons</h3><div class="choices">${(p.add_on_options || []).map((a, i) => /rush/i.test(a.name) ? '' : (Number(addOnPrice(p, a)) > 0
      ? `<label class="choice"><input type="checkbox" name="addon" value="${i}"><span><b>${esc(a.name)}</b><span class="price">+${money(addOnPrice(p, a))}</span></span></label>`
      : `<div class="choice"><span class="pq-included"><b>${esc(a.name)}</b><span class="note">${esc(a.label || 'Included')}</span></span></div>`)).join('')}</div>` : ''}
    <div class="row"><div><label for="pqqty">${personal ? 'How many ' + esc((p.personalization.item_noun || 'item').toLowerCase()) + 's?' : 'Quantity'}</label><input id="pqqty" name="qty" type="number" min="1" max="100" value="1" inputmode="numeric"></div>
      <div><label for="pqneed">Needed by (optional)</label><input id="pqneed" name="needBy" type="date"></div></div>
    ${personal ? `<div id="pqNames"></div>
      ${/ornament/i.test(p.name) ? `<label for="pqribbon">Ribbon color</label><select id="pqribbon" name="ribbon">${RIBBON_OPTIONS.map(r => `<option>${r}${r === 'White' ? ' (included)' : ''}</option>`).join('')}</select>` : ''}
      ${p.personalization.instructions ? `<p class="note">${esc(p.personalization.instructions)}</p>` : ''}` : ''}
    <label for="pqnotes">Additional notes</label><textarea id="pqnotes" name="notes" placeholder="Anything else we should know"></textarea>
    ${fulfillmentHtml(C, D, 'po')}
    ${contactHtml('po')}
    <div id="poErr"></div>
    <div class="summary pq-sum"><div id="pqSum" aria-live="polite"></div><button class="btn" type="submit" style="width:100%;margin-top:8px">Send My Order Request →</button></div>
    <p class="note">No payment now — your request goes straight to Print Queen 3D. We'll confirm your design and send a secure payment link. Prefer to check out yourself? <a href="${esc(pqProductUrl(C, p.id))}" target="_blank" rel="noopener">Order this on printqueen3d.com</a>.</p>
  </form>

  ${p.long_description ? `<section class="card prose pq-long">${md(p.long_description)}</section>` : ''}
  ${p.product_page_section_title || p.product_page_section_text ? `<section class="card prose"><h2>${esc(p.product_page_section_title || '')}</h2>${md(p.product_page_section_text || '')}</section>` : ''}
  ${(() => { const more = (cols[0] ? cols[0].productIds : []).filter(id => id !== p.id).map(id => C.products.find(x => x.id === id)).filter(Boolean).slice(0, 4); return more.length ? `<section class="pq-sec"><h2>More from ${esc(cols[0].name)}</h2><div class="pq-grid">${more.map(card).join('')}</div></section>` : ''; })()}
  <p class="pq-back"><a class="btn ghost" href="${PAGE}">← All Custom UV &amp; 3D Prints</a></p>
  </div>`;

  const f = $('#pqOrder'), fieldsEl = $('#pqFields');
  app.querySelectorAll('[data-img]').forEach(b => b.onclick = () => { $('.pq-main', app).querySelector('img').outerHTML = img(imgs[+b.dataset.img], p.image_alt || p.name, '', true); });
  const files = {}; // field id -> {name, data}
  const filamentHtml = (fd, label, req) => {
    const g = st.colorGroups[fd.id] || '', tri = triField(p, st), triElsewhere = tri && tri.id !== fd.id;
    const triOpts = (fd.options || []).map(optLabel).filter(o => o !== 'Original Printed Color' && o !== 'Single Color Request');
    if (triElsewhere) return `<label>${label}${req}</label><p class="note">Because tri-color filament already blends three colors, only black, white, gold or silver can be the second color.</p>
      <select data-single="${esc(fd.id)}"><option value="">Choose a color</option>${TRI_COMPANIONS.map(c => `<option ${st.values[fd.id + '_single_color'] === c ? 'selected' : ''}>${c}</option>`).join('')}</select>`;
    return `<label>${label}${req}</label>${fd.helper ? `<p class="note">${esc(fd.helper)}</p>` : ''}
      <div class="choices">
        <label class="choice"><input type="radio" name="grp_${esc(fd.id)}" value="original" ${g === 'original' ? 'checked' : ''}><span><b>${esc(fd.original_color_label || 'Original Color')}</b><span class="note">${esc(fd.original_color_summary || 'Use the colors shown in the product photos.')}</span></span></label>
        <label class="choice"><input type="radio" name="grp_${esc(fd.id)}" value="single" ${g === 'single' ? 'checked' : ''}><span><b>Single Color</b><span class="note">Choose one solid color.</span></span></label>
        ${fd.allow_tri_color !== false && triOpts.length ? `<label class="choice"><input type="radio" name="grp_${esc(fd.id)}" value="tri_color" ${g === 'tri_color' ? 'checked' : ''}><span><b>Tri-Color Filament Add-On</b><span class="price">+${money(TRI_COLOR_PRICE)}</span><span class="note">A specialty three-color blend filament.</span></span></label>` : ''}
      </div>
      ${g === 'single' ? `<select data-single="${esc(fd.id)}" aria-label="${label} single color"><option value="">Choose a color</option>${COLORS.map(c => `<option ${st.values[fd.id + '_single_color'] === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>` : ''}
      ${g === 'tri_color' ? `<select data-f="${esc(fd.id)}" aria-label="${label} tri-color"><option value="">Choose a tri-color blend</option>${triOpts.map(o => `<option ${st.values[fd.id] === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>` : ''}`;
  };
  const drawFields = () => {
    fieldsEl.innerHTML = fields.filter(fd => !fd.admin_only && fieldVisible(fd, st.values, fields)).map(fd => {
      const label = esc(fd.label || fd.id), req = fd.required ? ' *' : '', v = st.values[fd.id] ?? '', help = fd.helper && fd.type !== 'filament_color' ? `<p class="note">${esc(fd.helper)}</p>` : '';
      const note = fd.option_notes && fd.option_notes[v] ? `<p class="note">💡 ${esc(fd.option_notes[v])}</p>` : '';
      if (fd.type === 'filament_color') return `<div class="pq-field">${filamentHtml(fd, label, req)}</div>`;
      if (fd.type === 'select') {
        const opts = fd.options || [], cards = fd.display === 'cards' || opts.some(o => o && o.image);
        const priced = !!(fd.price_adjustments || fd.price_adjustments_by);
        const priceOf = o => { if (!priced) return ''; const adj = fieldAdjustment(fd, optValue(o), st.values); return fd.price_display === 'difference' || fd.type === 'checkbox' ? (adj ? '+' + money(adj) : '') : money(Number(p.price || 0) + adj); };
        return `<div class="pq-field"><label>${label}${req}</label>${help}${cards
          ? `<div class="choices">${opts.map(o => `<label class="choice"><input type="radio" name="f_${esc(fd.id)}" data-f="${esc(fd.id)}" value="${esc(optValue(o))}" ${v === optValue(o) ? 'checked' : ''}><span>${o && o.image ? img(o.image, '', 'pq-opt-img') : ''}<b>${esc(optLabel(o))}</b>${priceOf(o) ? `<span class="price">${esc(priceOf(o))}</span>` : ''}</span></label>`).join('')}</div>`
          : `<select data-f="${esc(fd.id)}"><option value="">Choose…</option>${opts.map(o => `<option value="${esc(optValue(o))}" ${v === optValue(o) ? 'selected' : ''}>${esc(optLabel(o) + (priceOf(o) ? ' — ' + priceOf(o) : ''))}</option>`).join('')}</select>`}${note}</div>`;
      }
      if (fd.type === 'checkbox') { const adj = fieldAdjustment(fd, true, st.values); return `<div class="pq-field"><label class="choice"><input type="checkbox" data-f="${esc(fd.id)}" ${v ? 'checked' : ''}><span><b>${label}</b>${adj ? `<span class="price">+${money(adj)}</span>` : ''}${fd.helper ? `<span class="note">${esc(fd.helper)}</span>` : ''}</span></label></div>`; }
      if (fd.type === 'file') return `<div class="pq-field"><label>${label}${req}</label>${help}<input type="file" accept="image/*" data-file="${esc(fd.id)}">${files[fd.id] ? `<p class="ok">📎 ${esc(files[fd.id].name)} ready to send</p>` : ''}</div>`;
      if (fd.type === 'textarea') return `<div class="pq-field"><label>${label}${req}</label>${help}<textarea data-f="${esc(fd.id)}" placeholder="${esc(fd.placeholder || '')}"${fd.max_length ? ` maxlength="${+fd.max_length}"` : ''}>${esc(v)}</textarea></div>`;
      return `<div class="pq-field"><label>${label}${req}</label>${help}<input type="${fd.type === 'url' ? 'url' : 'text'}" data-f="${esc(fd.id)}" value="${esc(v)}" placeholder="${esc(fd.placeholder || '')}"${fd.max_length ? ` maxlength="${+fd.max_length}"` : ''}></div>`;
    }).join('');
    fieldsEl.querySelectorAll('[data-f]').forEach(el => el.addEventListener(el.tagName === 'SELECT' || el.type === 'radio' || el.type === 'checkbox' ? 'change' : 'input', () => {
      st.values[el.dataset.f] = el.type === 'checkbox' ? el.checked : el.value;
      if (el.tagName === 'SELECT' || el.type === 'radio' || el.type === 'checkbox') drawFields(); else drawSum();
    }));
    fieldsEl.querySelectorAll('input[name^="grp_"]').forEach(el => el.addEventListener('change', () => {
      const id = el.name.slice(4); st.colorGroups[id] = el.value;
      st.values[id] = el.value === 'original' ? 'Original Printed Color' : el.value === 'single' ? 'Single Color Request' : '';
      drawFields();
    }));
    fieldsEl.querySelectorAll('[data-single]').forEach(el => el.addEventListener('change', () => {
      const id = el.dataset.single; st.values[id + '_single_color'] = el.value;
      if (triField(p, st) && triField(p, st).id !== id) { st.colorGroups[id] = 'single'; st.values[id] = 'Single Color Request'; }
      drawSum();
    }));
    fieldsEl.querySelectorAll('[data-file]').forEach(el => el.addEventListener('change', async () => {
      const file = el.files[0]; if (!file) return;
      try { files[el.dataset.file] = await resizePhoto(file); drawFields(); } catch (x) { el.value = ''; alert(x.message); }
    }));
    drawSum();
  };
  const qty = () => Math.min(100, Math.max(1, parseInt(f.qty.value, 10) || 1));
  const drawNames = () => {
    if (!personal) return;
    const el = $('#pqNames'), n = Math.min(qty(), 50), old = [...el.querySelectorAll('input')].map(i => i.value), max = Math.min(60, +p.personalization.max_chars || 20);
    el.innerHTML = `<label>${esc(p.personalization.field_label || 'Name to personalize')}</label>` + Array.from({ length: n }, (_, i) =>
      `<input class="pq-name" data-name="${i}" maxlength="${max}" placeholder="${esc((p.personalization.item_noun || 'Item') + ' ' + (i + 1) + ' — ' + (p.personalization.placeholder || 'Name'))}" value="${esc(old[i] || '')}" aria-label="${esc((p.personalization.item_noun || 'Item') + ' ' + (i + 1))} name">`).join('');
  };
  const drawSum = () => {
    const bsel = f.querySelector('input[name=bundle]:checked'); st.bundle = bsel && bsel.value !== '' ? +bsel.value : null;
    st.addOns = new Set([...(p.add_on_options || []).map((a, i) => (!Number(addOnPrice(p, a)) && !/rush/i.test(a.name) ? i : -1)).filter(i => i >= 0),
      ...[...f.querySelectorAll('input[name=addon]:checked')].map(i => +i.value)]);
    const n = qty(), unit = unitPrice(p, st), line = lineTotal(p, st, n), regular = Math.round(unit * n * 100) / 100;
    const ful = readFulfillment(f, C, D), est = orderEstimate(line, C.shipping || {}, ful);
    const S = C.shipping || {};
    $('#pqSum').innerHTML = `<div class="pq-sumrow"><span>${n} × ${esc(p.name.split(' – ')[0])} @ ${money(unit)}</span><b>${money(regular)}</b></div>
      ${line < regular ? `<div class="pq-sumrow pq-save"><span>Bundle deal savings</span><b>−${money(regular - line)}</b></div>` : ''}
      <div class="pq-sumrow"><span>Subtotal</span><b>${money(est.subtotal)}</b></div>
      <div class="pq-sumrow"><span>${ful.method === 'ship' ? 'Shipping' : 'Pickup'}</span><b>${est.shipping ? money(est.shipping) : 'FREE'}</b></div>
      ${est.rush ? `<div class="pq-sumrow"><span>${esc(S.rushLabel)}</span><b>${money(est.rush)}</b></div>` : ''}
      <div class="pq-sumrow"><span>Tax (${((S.taxRate ?? 0.0925) * 100).toFixed(2)}%)</span><b>${money(est.tax)}</b></div>
      <div class="total">Estimated total: ${money(est.total)}</div>
      ${ful.method === 'ship' && S.freeEnabled && est.subtotal < S.freeThreshold ? `<p class="note">Add ${money(S.freeThreshold - est.subtotal)} more for free standard shipping.</p>` : ''}`;
    return { n, unit, line, regular, est, ful };
  };
  f.addEventListener('change', e => { if (!e.target.closest('#pqFields')) drawSum(); });
  f.qty.addEventListener('input', () => { drawNames(); drawSum(); });
  bindFulfillment(f, drawSum);
  drawNames(); drawFields();

  f.onsubmit = async e => {
    e.preventDefault();
    const err = [], sum = drawSum(), vis = fields.filter(fd => !fd.admin_only && fieldVisible(fd, st.values, fields));
    vis.forEach(fd => {
      if (!fd.required) return;
      if (fd.type === 'file') { if (!files[fd.id]) err.push(fd.label); return; }
      if (fd.type === 'filament_color') {
        const g = st.colorGroups[fd.id], tri = triField(p, st);
        if (tri && tri.id !== fd.id) { if (!st.values[fd.id + '_single_color']) err.push(fd.label); return; }
        if (!g || (g === 'single' && !st.values[fd.id + '_single_color']) || (g === 'tri_color' && !st.values[fd.id])) err.push(fd.label);
        return;
      }
      if (fd.type === 'checkbox') return;
      if (!String(st.values[fd.id] ?? '').trim()) err.push(fd.label);
    });
    const names = personal ? [...f.querySelectorAll('.pq-name')].map(i => i.value.trim()) : [];
    if (personal && names.some(x => !x)) err.push('a name for every ' + (p.personalization.item_noun || 'item').toLowerCase());
    err.push(...contactErrors(f));
    if (sum.ful.method === 'ship' && (!sum.ful.address || !sum.ful.zip)) err.push('shipping address and ZIP');
    if (Object.keys(files).length > 3) err.push('no more than 3 photos');
    if (err.length) { $('#poErr').innerHTML = `<div class="warn" role="alert">Please complete: ${esc(err.join(', '))}</div>`; return; }
    const lines = [`Product: ${p.name}`, `Product link: ${pqProductUrl(C, p.id)}`, `Quantity: ${sum.n}`];
    if (st.bundle != null) lines.push(`Bundle: ${p.bundle_options[st.bundle].name} (${money(p.bundle_options[st.bundle].price)})`);
    const opts = [], photoOrder = [];
    vis.forEach(fd => {
      let v = st.values[fd.id] ?? fd.default;
      if (fd.type === 'file') { if (files[fd.id]) { photoOrder.push(fd.id); v = `photo #${photoOrder.length} attached (${files[fd.id].name})`; } else return; }
      if (fd.type === 'filament_color') {
        const g = st.colorGroups[fd.id];
        v = g === 'original' ? (fd.original_color_label || 'Original printed colors') : g === 'tri_color' ? `${v} (Tri-Color +${money(TRI_COLOR_PRICE)})` : `Single color: ${st.values[fd.id + '_single_color'] || '-'}`;
      }
      if (fd.type === 'checkbox') v = v ? 'Yes' : '';
      if (v === '' || v == null) return;
      const adj = fd.type === 'filament_color' ? 0 : fieldAdjustment(fd, fd.type === 'checkbox' ? true : st.values[fd.id] ?? fd.default, st.values);
      opts.push(`- ${fd.label || fd.id}: ${v}${adj ? ` (${adj > 0 ? '+' : ''}${money(adj)})` : ''}`);
    });
    if (opts.length) lines.push('Options:', ...opts);
    const plats = [...f.querySelectorAll('input[name=plat]:checked')].map(i => i.value);
    if (plats.length) lines.push('NFC platforms: ' + plats.join(', '));
    const links = f.links ? f.links.value.split(/\s*\n\s*/).map(s => s.trim()).filter(Boolean) : [];
    if (links.length) lines.push('NFC links:', ...links.map(l => '- ' + l));
    if (f.pcolor && f.pcolor.value) lines.push('Product color: ' + f.pcolor.value);
    const addons = [...st.addOns].map(i => p.add_on_options[i]).filter(Boolean).map(a => `${a.name} (${Number(addOnPrice(p, a)) ? '+' + money(addOnPrice(p, a)) : (a.label || 'Included')})`);
    if (addons.length) lines.push('Add-ons: ' + addons.join(', '));
    if (personal) { lines.push(`Personalized ${(p.personalization.item_noun || 'item').toLowerCase()}s:`, ...names.map((x, i) => `${i + 1}. ${x}`)); if (f.ribbon) lines.push('Ribbon color: ' + f.ribbon.value); }
    lines.push('', `Price: ${sum.n} × ${money(sum.unit)} = ${money(sum.regular)}${sum.line < sum.regular ? ` → bundle deal ${money(sum.line)}` : ''}`,
      `Subtotal ${money(sum.est.subtotal)} + ${sum.ful.method === 'ship' ? 'shipping ' + money(sum.est.shipping) : 'pickup FREE'}${sum.est.rush ? ' + ' + (C.shipping.rushLabel || 'rush') + ' ' + money(sum.est.rush) : ''} + tax ${money(sum.est.tax)} = ${money(sum.est.total)}`);
    const btn = f.querySelector('button[type=submit]'); btn.disabled = true; btn.textContent = 'Sending…'; $('#poErr').innerHTML = '';
    const ref = reference();
    try {
      await sendInquiry({ reference: ref, name: f.name.value, email: f.email.value, phone: f.phone.value, productId: p.id, productName: p.name,
        quantity: String(sum.n), needBy: f.needBy.value, personalization: names, links, colors: f.pcolor ? f.pcolor.value : '',
        details: lines.join('\n'), notes: f.notes.value, fulfillment: sum.ful.label, address: sum.ful.address, zip: sum.ful.zip,
        deliveryFee: sum.est.shipping, estimate: `${money(sum.est.total)} (subtotal ${money(sum.est.subtotal)})`, production: sum.ful.rush ? 'Express Manufacturing' : 'Standard',
        contactBy: (f.querySelector('input[name=reach]:checked') || {}).value, website: f.website.value, photos: photoOrder.map(id => files[id]) });
      f.outerHTML = sentHtml(C, ref, `<p>Estimated total: <b>${money(sum.est.total)}</b>.</p>`);
      window.scrollTo({ top: $('.pq-sent').getBoundingClientRect().top + scrollY - 90, behavior: 'smooth' });
    } catch (x) { btn.disabled = false; btn.textContent = 'Send My Order Request →'; $('#poErr').innerHTML = `<div class="warn" role="alert">${esc(x.message)} You can also call or text ${esc(C.contact.phone)} or <a href="${esc(pqProductUrl(C, p.id))}" target="_blank" rel="noopener">order on printqueen3d.com</a>.</div>`; }
  };
}

/* ---------- Christmas Collection block on the Christmas tree order page ---------- */
function christmas(el) {
  if (!el) return;
  catalog().then(C => {
    const col = C.collections.find(c => c.id === 'christmas-collection') || C.collections.find(c => /christmas/i.test(c.name));
    const items = col ? col.productIds.map(id => C.products.find(p => p.id === id)).filter(Boolean) : [];
    if (!items.length || !el.isConnected) return;
    el.innerHTML = `<div class="pq pq-xmas">
      <p class="xm-kicker">Custom UV &amp; 3D Prints by Print Queen 3D</p>
      <h2 class="xm-script">${esc(col.name.replace(/^\W+\s*/, ''))}</h2>
      <p class="xm-sub">${esc(col.description)}</p>
      <div class="pq-grid">${items.map(card).join('')}</div>
      <p class="xm-contact"><a href="${PAGE}?collection=${encodeURIComponent(col.id)}">See the whole Christmas Collection</a> · <a href="${PAGE}">All Custom UV &amp; 3D Prints</a></p>
    </div>`;
  }).catch(() => { /* optional block */ });
}

root.WF_PQ = { store, christmas, catalog, ...helpers };
})(typeof window !== 'undefined' ? window : globalThis);
