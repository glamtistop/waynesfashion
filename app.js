/* Wayne's Fashion — single-page site. All content lives in data.json (editable in /admin/). */
(() => {
'use strict';
const LS_DATA = 'wf_data', LS_CART = 'wf_cart', LS_ORDERS = 'wf_orders';
let D = null;
let cart = load(LS_CART, []);
const $ = (s, el = document) => el.querySelector(s);
const app = $('#app');

function load(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }
function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { alert('Could not save (storage full?). Try smaller images.'); } }
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = v => (v === '' || v == null || isNaN(+v)) ? null : +v;
const money = v => num(v) == null ? 'Price TBA' : '$' + (+v).toFixed(2);
const telHref = p => 'tel:' + String(p).replace(/[^\d+]/g, '');

async function init() {
  const local = load(LS_DATA, null);
  if (local) D = local;
  else {
    try { D = await (await fetch('/data.json', { cache: 'no-cache' })).json(); }
    catch { app.innerHTML = '<div class="card warn">Could not load site data. Please open the site through a web server.</div>'; return; }
  }
  $('#menuBtn').onclick = () => { const n = $('#nav'); n.classList.toggle('open'); $('#menuBtn').setAttribute('aria-expanded', n.classList.contains('open')); };
  window.addEventListener('popstate', route);
  document.addEventListener('click', e => {
    const a = e.target.closest('a[href^="/"]');
    if (!a || a.target || e.metaKey || e.ctrlKey || e.shiftKey || a.hasAttribute('download') || a.hasAttribute('data-full') || /^\/(trees|admin\/(trees|inquiries))(\/|$|\?|#)/i.test(a.getAttribute('href'))) return;
    e.preventDefault(); go(a.getAttribute('href'));
  });
  chrome(); route();
}

function chrome() {
  const s = D.site;
  $('#announce').textContent = s.announcement || '';
  if (s.logo) { if ($('#logoImg').getAttribute('src') !== s.logo && !s.logo.includes('/images/logo/waynes-fashion-logo')) { $('#logoImg').removeAttribute('srcset'); $('#logoImg').src = s.logo; } $('#logoImg').hidden = false; $('#logoText').hidden = true; }
  else { $('#logoImg').hidden = true; $('#logoText').hidden = false; }
  const navCats = D.categories.filter(c => c.showInNav);
  $('#nav').innerHTML = [
    ['/', 'Home'], ...(D.trees.enabled ? [['/christmas-trees/', '🎄 Christmas Trees', 'tree']] : []),
    ['/shop/', 'All Departments'], ...navCats.map(c => ['/' + c.id + '/', c.title]),
    ['/request-an-item/', 'Request an Item'], ['/cart/', '🛒 Cart (' + cart.length + ')'], ['/contact/', 'Contact']
  ].map(([h, t, cls]) => `<a href="${h}" class="${cls || ''}">${esc(t)}</a>`).join('');
  $('#footer').innerHTML = `
    <div class="script" style="font-size:1.4rem">${esc(s.name)}</div>
    <div class="slogan" style="font-size:1rem">${esc(s.slogan)}</div>
    <p>${esc(s.address)} • <a href="${telHref(s.phone)}">${esc(s.phone)}</a> • <a href="mailto:${esc(s.email)}">${esc(s.email)}</a></p>
    <nav class="foot-depts" aria-label="Departments">${shopCats().map(c => `<a href="/${c.id}/">${esc(c.title)}</a>`).join('')}</nav>
    <p>${esc(s.hours || '')}</p>
    <p><a href="/request-an-item/">Request an Item</a><a href="/contact/">Contact</a><a href="/privacy-policy/">Privacy Policy</a><a href="/refund-policy/">Refund Policy</a><a href="/admin/">Admin</a></p>
    <p>© ${new Date().getFullYear()} ${esc(s.name)}. ${esc(s.est)}</p>`;
}

function go(url) { history.pushState(null, '', url); route(); }
function route() {
  const path = location.pathname.replace(/index\.html$/, ''), parts = path.split('/').filter(Boolean), seg = parts[0] || '';
  const full = '/' + parts.join('/') + (parts.length ? '/' : '');
  $('#nav').classList.remove('open'); $('#menuBtn').setAttribute('aria-expanded', 'false');
  const key = '/' + (seg ? seg + '/' : '');
  document.querySelectorAll('#nav a').forEach(x => { const on = x.getAttribute('href') === key; x.classList.toggle('active', on); on ? x.setAttribute('aria-current', 'page') : x.removeAttribute('aria-current'); });
  if (seg.toLowerCase() === 'trees') { location.replace('/trees' + location.search + location.hash); return; }
  if (seg === 'admin' && (parts[1] || '').toLowerCase() === 'trees') { location.replace('/admin/trees/'); return; }
  const fixed = { '': home, shop, 'christmas-trees': trees,
    /* Custom UV & 3D Prints mirrors Print Queen 3D's live collections (pq.js) */
    'custom-uv-3d-prints': () => (window.WF_PQ ? window.WF_PQ.store(app, D) : category('custom-uv-3d-prints')), 'request-an-item': inquiry, cart: cartPage, checkout, contact,
    'privacy-policy': () => policy('Privacy Policy', D.policies.privacy), 'refund-policy': () => policy('Refund Policy', D.policies.refund),
    order: () => orderDone(new URLSearchParams(location.search).get('id')), admin };
  const moved = { 'mens-apparel': 'mens-clothing', 'womens-apparel': 'womens-clothing', 'casual-clothing': 'shop', music: 'music-usb-speakers' };
  if (moved[seg]) { history.replaceState(null, '', '/' + moved[seg] + '/'); return route(); }
  if (fixed[seg]) fixed[seg](); else if (D.categories.some(c => c.id === seg)) category(seg); else notFound();
  meta(WF_SEO.pages(D).some(p => p.path === full) ? full : key);
  window.scrollTo(0, 0); app.focus({ preventScroll: true });
}
function meta(key) {
  const pg = WF_SEO.pages(D).find(p => p.path === key) || { title: "Page not found | Wayne's Fashion", desc: '', noindex: true };
  document.title = pg.title;
  const set = (sel, attr, val) => { const el = document.head.querySelector(sel); if (el) el.setAttribute(attr, val); };
  set('meta[name="description"]', 'content', pg.desc); set('meta[property="og:title"]', 'content', pg.title);
  set('meta[property="og:description"]', 'content', pg.desc); set('meta[property="og:url"]', 'content', WF_SEO.DOMAIN + key);
  set('link[rel="canonical"]', 'href', WF_SEO.DOMAIN + key); set('meta[name="robots"]', 'content', pg.noindex ? 'noindex,nofollow' : 'index,follow');
}
function notFound() { app.innerHTML = `<h1>Page not found</h1><div class="card">That page doesn't exist. <a href="/">Go to the home page</a> or <a href="/shop/">shop all departments</a>.</div>`; }

/* ---------- Public pages ---------- */
function tiles(cats) {
  return `<div class="grid">${cats.map(c => `<a class="tile" href="/${c.id}/" style="background:linear-gradient(160deg,${c.color},#000)">
    <h3>${esc(c.title)}</h3><small>${esc(c.subtitle)}</small></a>`).join('')}</div>`;
}
function home() {
  const s = D.site;
  app.innerHTML = `
  <section class="hero">
    ${s.logo ? '' : `<span class="est">★ ${esc(s.est)} ★</span>`}
    <h1 class="hero-title">${s.logo ? `<img class="hero-logo" src="${esc(s.logo)}" ${s.logo.includes('/images/logo/waynes-fashion-logo') ? 'srcset="/images/logo/waynes-fashion-logo-600.webp 600w, /images/logo/waynes-fashion-logo-1200.webp 1200w" sizes="(max-width:700px) 92vw, 640px"' : ''} alt="${esc(s.name)} — EST. 1978 — Altadena clothing store and custom screen printing">` : `<span class="script">Wayne's</span> <span class="block">FASHION</span>`}</h1>
    <div class="slogan">${esc(s.slogan)}</div>
    <p style="max-width:640px;margin:10px auto">${esc(s.heroText)}</p>
    <div class="tagline">${esc(s.tagline)}</div>
    <div class="home-cta">
      ${D.trees.enabled ? `<a class="btn big" href="/christmas-trees/">🎄 Order a Christmas Tree</a>` : ''}
      <a class="btn gold big" href="/shop/">🛍️ Shop All Departments</a>
    </div>
  </section>
  ${WF_SEO.homeDepts(D)}`;
  denaBanner();
}
/* Christmas in DENA free-tree banner: text follows the live registration status; admins can hide it from /admin/trees/ */
let denaStatus = null;
async function denaBanner() {
  try {
    if (!denaStatus) { const r = await fetch('/api/trees/status', { cache: 'no-store' }); if (!r.ok) return; denaStatus = await r.json(); }
    const s = denaStatus;
    if (!s.bannerEnabled || typeof s.open !== 'boolean' || location.pathname !== '/' || $('#denaBanner')) return;
    const el = document.createElement('a');
    el.id = 'denaBanner'; el.className = 'dena-banner' + (s.open ? '' : ' closed'); el.href = '/trees'; el.setAttribute('data-full', '');
    el.innerHTML = s.open
      ? '<span class="dena-t">🎄 CHRISTMAS IN DENA — FREE CHRISTMAS TREES FOR DENA RESIDENTS</span><span class="dena-b">Register Now</span>'
      : '<span class="dena-t">🎄 CHRISTMAS IN DENA — ALL CHRISTMAS TREES HAVE BEEN CLAIMED</span>';
    app.prepend(el);
  } catch (e) { /* banner is optional */ }
}
/* departments shown on the Shop page (Christmas trees have their own page) */
const shopCats = () => WF_SEO.shopCats(D);
const isQuote = c => !!c && (c.mode === 'quote' || c.quote || c.id === 'screen-printing');
function shop() {
  app.innerHTML = WF_SEO.shopHTML(D) +
    shopCats().filter(c => c.products.length).map(c => `<h2>${esc(c.title)}</h2>${productGrid(c)}`).join('') +
    `<section id="request" class="req-wrap">${requestForm()}</section>`;
  bindAdd(); bindRequest(); bindInquire();
  if (location.hash === '#request') setTimeout(() => $('#request').scrollIntoView(), 50);
}
/* "Inquire" / "Request a Quote" buttons open the form on the same page, pre-filled with the department */
function bindInquire() {
  app.querySelectorAll('[data-inquire]').forEach(a => a.onclick = e => {
    const f = $('#iq'); if (!f) return;
    e.preventDefault();
    const c = D.categories.find(x => x.id === a.dataset.inquire);
    e.stopPropagation();
    if (c) { f.Department.value = c.title; }
    setKind(f, a.dataset.type || WF_SEO.modeOf(c).type);
    f.Department.dispatchEvent(new Event('change'));
    f.closest('section, .inq-slot').scrollIntoView({ behavior: 'smooth', block: 'start' });
    setTimeout(() => f.Item.focus({ preventScroll: true }), 400);
  });
}
function productGrid(c) {
  if (!c.products.length) return '';
  return `<div class="products">${c.products.map((p, i) => `<div class="product">
    <div class="img">${p.image ? `<img src="${esc(p.image)}" alt="${esc(p.name)}" loading="lazy">` : '👕'}</div>
    <div class="body"><b>${esc(p.name)}</b><span class="note">${esc(p.description || '')}</span>
    <span class="price">${money(p.price)}</span>
    ${p.options ? `<select data-opt="${c.id}:${i}" aria-label="Option">${p.options.split(',').map(o => `<option>${esc(o.trim())}</option>`).join('')}</select>` : ''}
    ${p.soldOut ? '<span class="warn">Sold out</span>' : `<button class="btn small" data-add="${c.id}:${i}">Add to Cart</button>`}
    <a class="note" href="/request-an-item/?dept=${encodeURIComponent(c.title)}&item=${encodeURIComponent(p.name)}">Ask about this item</a></div></div>`).join('')}</div>`;
}
function bindAdd() {
  app.querySelectorAll('[data-add]').forEach(b => b.onclick = () => {
    const [cid, i] = b.dataset.add.split(':'); const c = D.categories.find(x => x.id === cid); const p = c.products[i];
    const opt = app.querySelector(`[data-opt="${cid}:${i}"]`)?.value || '';
    cart.push({ kind: 'product', name: p.name + (opt ? ' — ' + opt : ''), section: c.title, price: num(p.price), qty: 1 });
    save(LS_CART, cart); chrome(); b.textContent = 'Added ✓'; setTimeout(() => b.textContent = 'Add to Cart', 1200);
  });
}
function category(id) {
  const c = D.categories.find(x => x.id === id);
  if (!c) return home();
  app.innerHTML = WF_SEO.categoryHTML(c, D);
  if (c.products.length) $('.dept-body').insertAdjacentHTML('beforebegin', `<h2>Shop ${esc(c.title)}</h2>${productGrid(c)}`);
  $('#inquire').innerHTML = `<section class="req-wrap">${requestForm(false, c)}</section>`;
  bindAdd(); bindRequest(); bindInquire();
}

/* ---------- Christmas trees ---------- */
function trees() {
  const T = D.trees;
  if (!T.enabled) return home();
  const sub = location.pathname.split('/').filter(Boolean)[1] || '';
  if (sub === 'order') return treeOrder();
  if (sub === 'prices') return treePrices();
  treeHome();
}
/* shared helpers for the tree pages */
const tPriceOf = (h, t) => num(h.prices?.[t.name]);
const tSizes = (T, t) => T.heights.filter(h => tPriceOf(h, t) != null);
const tFrom = (T, t) => { const p = tSizes(T, t).map(h => tPriceOf(h, t)); return p.length ? Math.min(...p) : null; };
const tRange = hs => { const n = hs.flatMap(h => (h.label.match(/\d+/g) || []).map(Number)); return n.length ? `${Math.min(...n)}–${Math.max(...n)} ft` : ''; };
const tAllRange = T => tRange(T.heights.filter(h => T.types.some(t => tPriceOf(h, t) != null)));
const flockColors = T => String(T.flockColors || 'White').split(',').map(s => s.trim()).filter(Boolean);
const xmDivider = '<div class="xm-divider" aria-hidden="true"><span>❄</span><span>✦</span><span>❄</span></div>';
const xmHead = (kicker, title, sub) => `${kicker ? `<p class="xm-kicker">${esc(kicker)}</p>` : ''}<h2 class="xm-script">${esc(title)}</h2>${sub ? `<p class="xm-sub">${sub}</p>` : ''}`;

function treeHome() {
  const T = D.trees, F = D.fulfillment, s = D.site, range = tAllRange(T), colors = flockColors(T);
  const startAt = Math.min(...T.types.map(t => tFrom(T, t)).filter(v => v != null));
  const steps = [['Pick Your Tree', 'Choose the type, height and extras.'], ['Pay Online', esc(D.payments.filter(payReady).map(p => p.name.replace(/\s*\(.*\)/, '')).join(', ')) + '.'], ['We Confirm', 'We text you to set your pickup or delivery time.'], ['Enjoy Christmas', 'Pick it up in Altadena or we bring it to your door.']];
  app.innerHTML = `<div class="xm">
  <div class="xm-ticker xm-static"><span>🎄 Fresh Cut Christmas Trees 🎄</span></div>

  <section class="xm-hero"${T.heroBg ? ` style="--hero-bg:url('${esc(T.heroBg)}')"` : ''}>
    <div class="xm-garland" aria-hidden="true"></div>
    <div class="xm-snow" aria-hidden="true"></div>
    <p class="xm-eyebrow">🎄 ${esc(s.name)} Tree Lot</p>
    <h1 class="xm-script xm-title">Christmas Trees</h1>
    <p class="xm-strap">Pick Up &amp; Delivery</p>
    <p class="xm-lead">${esc(T.intro)}</p>
    <div class="xm-cta"><a class="btn" href="/christmas-trees/order/">🎄 Order Your Tree</a><a class="btn gold" href="/christmas-trees/prices/">Price List</a></div>
    ${isFinite(startAt) ? `<p class="xm-start">Christmas trees starting at <b>${money(startAt)}</b></p>` : ''}
    <ul class="xm-chips">${T.types.map(t => `<li>${esc(t.name)}</li>`).join('')}</ul>
  </section>

  <section class="xm-sec xm-door"${T.doorBg ? ` style="--door-bg:url('${esc(T.doorBg)}')"` : ''}>
    <div class="xm-door-head">
      <p class="xm-kicker">Pickup or Delivery</p>
      <h2 class="xm-script">Bringing Christmas to Your Doorstep!</h2>
      ${T.truckImage ? `<img class="xm-truck" src="${esc(T.truckImage)}" alt="Red truck delivering a Christmas tree" loading="lazy" decoding="async">` : ''}
    </div>
    <div class="xm-two">
      ${F.pickupEnabled ? `<div class="xm-card"><div class="xm-icon">📍</div><h3>Local Pickup</h3><p class="xm-big">Free</p><p>Pick up at <b>${esc(s.address)}</b>.</p><p class="note">We'll text you when your tree is ready.</p></div>` : ''}
      ${F.deliveryEnabled ? `<div class="xm-card"><div class="xm-icon">🚚</div><h3>Local Delivery</h3><p class="xm-big">+${money(F.deliveryFee)}</p><p>${esc(F.deliveryNote)}</p><p class="note">Please order at least ${F.leadHours || 24} hours ahead.</p></div>` : ''}
    </div>
  </section>

  <section class="xm-sec">
    ${xmHead('How It Works', '4 Easy Steps')}
    <ol class="xm-steps">${steps.map(([h, p], i) => `<li><b>${i + 1}</b><h3>${h}</h3><p>${p}</p></li>`).join('')}</ol>
    <a class="btn" href="/christmas-trees/order/">Start My Order</a>
  </section>
  ${xmDivider}

  <section class="xm-sec">
    ${xmHead('Premium Hand-Selected', 'Choose Your Tree', 'Fresh cut and ready for your home.')}
    <div class="xm-types">${T.types.map((t, i) => `<article class="xm-type">
      <div class="xm-photo">${t.image ? `<img src="${esc(t.image)}" alt="${esc(t.name)} Christmas tree" loading="lazy" decoding="async">` : '<span>🌲</span>'}</div>
      <h3 class="xm-script">${esc(t.name)}</h3>
      ${tFrom(T, t) != null ? `<p class="xm-from">From <b>${money(tFrom(T, t))}</b> <span>• ${esc(tRange(tSizes(T, t)))}</span></p>` : ''}
      <p class="xm-desc">${esc(t.description)}</p>
      <a class="btn" href="/christmas-trees/order/?tree=${i}">Order ${esc(t.name)}</a></article>`).join('')}</div>
  </section>
  ${xmDivider}


  <section class="xm-sec">
    ${xmHead('Why ' + s.name, 'Christmas Made Easy')}
    <div class="xm-why">
      <div class="xm-card"><div class="xm-icon">🌲</div><h3>Premium Fresh Cut</h3><p>Premium-grade, hand-selected trees, fresh on the lot.</p></div>
      <div class="xm-card"><div class="xm-icon">📏</div><h3>Sizes ${esc(range)}</h3><p>From table-top trees to tall trees for big rooms.</p></div>
      <div class="xm-card"><div class="xm-icon">🔧</div><h3>Stand Installation</h3><p>We put your tree on the stand${num(T.waterBowlPrice) != null ? ' and add a water bowl' : ''} so it's ready to decorate.</p></div>
      <div class="xm-card"><div class="xm-icon">📱</div><h3>Instant Online Ordering</h3><p>Pick your tree, pay online, and we'll text you to confirm.</p></div>
    </div>
  </section>

  <section class="xm-sec">
    ${xmHead('', 'Questions?')}
    <div class="xm-faq">
      <details><summary>Where do I pick up my tree?</summary><p>At ${esc(s.address)}. We'll text you when your tree is ready.</p></details>
      ${F.deliveryEnabled ? `<details><summary>Do you deliver?</summary><p>Yes — local delivery is ${money(F.deliveryFee)}. ${esc(F.deliveryNote)}</p></details>` : ''}
      <details><summary>Do you ship trees?</summary><p>No. Christmas trees are local pickup or local delivery only.</p></details>
      ${num(T.flockPrice) != null ? `<details><summary>Do you have flocked trees?</summary><p>Yes — add flocking (${esc(colors.join(', '))}) for +${money(T.flockPrice)} when you order a tree ${esc(flockMinLabel(T))} and up.</p></details>` : ''}
      <details><summary>How far ahead do I need to order?</summary><p>Please order at least ${F.leadHours || 24} hours before your pickup or delivery date.</p></details>
      <details><summary>Can you put my tree on a stand?</summary><p>Yes. Choose "With stand" and we'll supply the stand and mount your tree${num(T.waterBowlPrice) != null ? `, or add a water bowl for ${money(T.waterBowlPrice)}` : ''}.</p></details>
      <details><summary>Can I change or cancel my order?</summary><p>Orders can be cancelled for a full refund up to 24 hours before pickup or delivery. See our <a href="/refund-policy/">Refund Policy</a>.</p></details>
    </div>
    <p class="xm-contact">Call or text <a href="${telHref(s.phone)}">${esc(s.phone)}</a></p>
  </section>
  </div>`;
}

function treePageHead(title, sub) {
  return `<div class="xm-ticker xm-mini" aria-hidden="true"></div>
  <section class="xm-hero xm-hero-sm"${D.trees.heroBg ? ` style="--hero-bg:url('${esc(D.trees.heroBg)}')"` : ''}>
    <div class="xm-garland" aria-hidden="true"></div><div class="xm-snow" aria-hidden="true"></div>
    <p class="xm-back"><a href="/christmas-trees/">← Christmas Trees</a></p>
    <h1 class="xm-script xm-title">${esc(title)}</h1>
    <p class="xm-lead">${sub}</p>
  </section>`;
}

function treePrices() {
  const T = D.trees;
  app.innerHTML = `<div class="xm">${treePageHead('Price List', 'Fresh cut Noble, Nordmann &amp; Douglas firs. Local pickup or delivery.')}
  <section class="xm-sec">${treePriceList(T)}
    <div class="xm-cta"><a class="btn" href="/christmas-trees/order/">🎄 Order Your Tree</a></div>
  </section></div>`;
}

function treeOrder() {
  const T = D.trees, q = new URLSearchParams(location.search), colors = flockColors(T);
  const pickT = Math.min(Math.max(0, +q.get('tree') || 0), T.types.length - 1), wantFlock = q.get('flock');
  app.innerHTML = `<div class="xm">${treePageHead('Order Your Tree', 'Takes about a minute. Pay online, then choose pickup or delivery at checkout.')}
  <section class="xm-sec">
  <form id="treeForm" class="card xm-form">
    <h3>1. Choose your tree</h3>
    <div class="choices">${T.types.map((t, i) => `<label class="choice"><input type="radio" name="type" value="${i}" ${i === pickT ? 'checked' : ''}><span>
      ${t.image ? `<img src="${esc(t.image)}" alt="" class="xm-thumb" loading="lazy">` : '🌲'}<b>${esc(t.name)}</b><span class="note">${tFrom(T, t) != null ? 'From ' + money(tFrom(T, t)) : ''}</span></span></label>`).join('')}</div>
    <h3>2. Choose the height</h3>
    <div class="choices" id="heights"></div>
    <h3>3. Tree stand</h3>
    <div class="choices">
      <label class="choice"><input type="radio" name="stand" value="none" checked><span><b>No stand</b><span class="note">Tree only</span></span></label>
      <label class="choice"><input type="radio" name="stand" value="buy"><span><b>With stand (put on)</b><span class="note" id="standNote">We supply the stand and mount it</span></span></label>
      <label class="choice"><input type="radio" name="stand" value="own"><span><b>Bring my own stand</b><span class="note">Bring your stand to the lot and we'll put your fresh-cut tree on it ${num(T.standInstallPrice) != null ? '+' + money(T.standInstallPrice) : ''}</span></span></label>
    </div>
    ${num(T.waterBowlPrice) != null || num(T.flockPrice) != null ? `<h3>4. Extras</h3>
    <div class="choices">
      ${num(T.flockPrice) != null ? `<label class="choice" id="flockOpt"><input type="checkbox" name="flock" ${wantFlock ? 'checked' : ''}><span><b>❄️ Flocked tree</b><span class="note">+${money(T.flockPrice)} • ${esc(flockMinLabel(T))} &amp; up</span></span></label>` : ''}
      ${num(T.waterBowlPrice) != null ? `<label class="choice"><input type="checkbox" name="bowl"><span><b>💧 Water bowl</b><span class="note">+${money(T.waterBowlPrice)}</span></span></label>` : ''}
    </div>
    ${num(T.flockPrice) != null ? `<div id="flockBox" class="xm-flockbox"><h3>Flocking color</h3><div class="choices">${colors.map((c, i) => `<label class="choice"><input type="radio" name="flockColor" value="${esc(c)}" ${(wantFlock ? c === wantFlock : !i) ? 'checked' : ''}><span><b>${esc(c)}</b></span></label>`).join('')}</div></div>` : ''}` : ''}
    <label for="tqty">Quantity</label><input id="tqty" type="number" min="1" max="20" value="1" inputmode="numeric">
    <div class="summary"><div class="total" id="treeTotal"></div><button class="btn" type="submit" style="width:100%;margin-top:8px">Add Tree & Continue to Checkout →</button></div>
  </form>
  <p class="xm-contact"><a href="/christmas-trees/prices/">See the full price list</a></p>
  </section>
  ${xmDivider}
  <section class="xm-sec" id="pqXmas"></section></div>`;
  if (window.WF_PQ) window.WF_PQ.christmas($('#pqXmas')); // Print Queen 3D Christmas Collection
  const f = $('#treeForm');
  const drawHeights = () => {
    const name = T.types[+f.type.value].name, cur = f.height?.value;
    let idx = T.heights.map((h, i) => i).filter(i => num(T.heights[i].prices?.[name]) != null);
    if (!idx.length) idx = T.heights.map((h, i) => i); // nothing priced yet → show all as "Price TBA"
    const sel = idx.includes(+cur) && cur != null ? +cur : idx[0];
    $('#heights').innerHTML = idx.map(i => { const h = T.heights[i]; return `<label class="choice"><input type="radio" name="height" value="${i}" ${sel === i ? 'checked' : ''}><span><b>${esc(h.label)}</b><span class="price">${money(h.prices?.[name])}</span></span></label>`; }).join('');
  };
  const drawStand = () => {
    const sp = standPriceFor(T, T.heights[+(f.height?.value || 0)]);
    $('#standNote').textContent = 'We supply the stand and mount it' + (sp != null ? ' +' + money(sp) : '');
    const okF = flockOK(T, T.heights[+(f.height?.value || 0)]), fo = $('#flockOpt');
    if (fo) { fo.classList.toggle('hidden', !okF); if (!okF) f.flock.checked = false; }
    const fb = $('#flockBox'); if (fb) fb.classList.toggle('hidden', !f.flock?.checked);
  };
  const calc = () => {
    const it = treeItem(f); $('#treeTotal').textContent = it.price == null ? 'Price confirmed by our team' : 'Subtotal: ' + money(it.price * it.qty);
  };
  drawHeights(); drawStand(); calc();
  f.addEventListener('change', e => { if (e.target.name === 'type') drawHeights(); drawStand(); calc(); });
  f.addEventListener('input', calc);
  f.onsubmit = e => { e.preventDefault(); cart.push(treeItem(f)); save(LS_CART, cart); chrome(); go('/checkout/'); };
}
/* stand price depends on tree height; falls back to the general stand price */
const standPriceFor = (T, h) => num(h?.standPrice) ?? num(T.standPrice);
/* flocking is offered from this height up (feet) */
const flockOK = (T, h) => +((h?.label || '').match(/\d+/) || [0])[0] >= (num(T.flockMinFt) ?? 0);
const flockMinLabel = T => num(T.flockMinFt) ? `${num(T.flockMinFt)}–${num(T.flockMinFt) + 1} ft` : 'any size';
function treeItem(f) {
  const T = D.trees, t = T.types[+f.type.value], h = T.heights[+(f.height?.value || 0)], stand = f.stand.value;
  const flock = !!f.flock?.checked && flockOK(T, h), bowl = !!f.bowl?.checked, color = flock ? (f.flockColor?.value || '') : '';
  const base = num(h.prices?.[t.name]);
  const extra = stand === 'buy' ? standPriceFor(T, h) : stand === 'own' ? num(T.standInstallPrice) : 0;
  const addOns = (flock ? num(T.flockPrice) || 0 : 0) + (bowl ? num(T.waterBowlPrice) || 0 : 0);
  const price = base == null || (stand !== 'none' && extra == null) ? null : base + (extra || 0) + addOns;
  const standTxt = { none: 'No stand', buy: 'With stand — put on by us', own: 'Customer\'s own stand — put on at the lot' }[stand];
  const details = [standTxt, flock && ('Flocked' + (color ? ' — ' + color : '')), bowl && 'Water bowl'].filter(Boolean).join(' • ');
  return { kind: 'tree', name: `${flock ? (color ? color + ' ' : '') + 'Flocked ' : ''}${t.name} Christmas Tree — ${h.label}`, section: 'Christmas Trees', stand: details, price, qty: Math.max(1, +$('#tqty').value || 1) };
}
/* price chart (its own page) */
function treePriceList(T) {
  const single = T.types.filter(t => T.heights.filter(h => num(h.prices?.[t.name]) != null).length === 1);
  const cols = T.types.filter(t => !single.includes(t));
  const rows = T.heights.filter(h => cols.some(t => num(h.prices?.[t.name]) != null));
  if (!rows.length && !single.length) return '<div class="card">Prices coming soon — call us for today\'s prices.</div>';
  const bandFor = h => standPriceFor(T, h);
  const stands = [...new Set(rows.map(bandFor).filter(v => v != null))].map(v => `<li>Tree stand (we put it on): <b>+${money(v)}</b> for ${rows.filter(h => bandFor(h) === v).map(h => esc(h.label.replace(/\s*\(.*\)/, ''))).join(', ')}</li>`).join('');
  return `<div class="card scroll-x" id="treePrices"><h2 class="xm-script">Tree Prices</h2>
  ${single.map(t => { const h = T.heights.find(x => num(x.prices?.[t.name]) != null); return `<p class="xm-single"><b>${esc(t.name)}</b> (${esc(h.label.replace(/\s*\(.*\)/, ''))}): <b>${money(h.prices[t.name])}</b></p>`; }).join('')}
  <table><tr><th>Height</th>${cols.map(t => `<th>${esc(t.name)}</th>`).join('')}</tr>
  ${rows.map(h => `<tr><td><b>${esc(h.label)}</b></td>${cols.map(t => `<td>${num(h.prices?.[t.name]) != null ? money(h.prices[t.name]) : '—'}</td>`).join('')}</tr>`).join('')}</table>
  <h3>Add-ons</h3><ul>${stands}
  ${num(T.standInstallPrice) ? `<li>Bring your own stand (we put it on at the lot): <b>+${money(T.standInstallPrice)}</b></li>` : ''}
  ${num(T.waterBowlPrice) != null ? `<li>Water bowl: <b>+${money(T.waterBowlPrice)}</b></li>` : ''}
  ${num(T.flockPrice) != null ? `<li>Flocked tree, ${esc(flockMinLabel(T))} &amp; up (${esc(flockColors(T).join(', '))}): <b>+${money(T.flockPrice)}</b></li>` : ''}</ul></div>`;
}

/* ---------- Cart & checkout ---------- */
function totals() {
  const f = D.fulfillment; let sub = 0, tba = false;
  cart.forEach(i => i.price == null ? tba = true : sub += i.price * i.qty);
  return { sub, tba, f };
}
function cartPage() {
  if (!cart.length) { app.innerHTML = `<h1>Your Cart</h1><div class="card">Your cart is empty. <a href="/shop/">Shop now</a>${D.trees.enabled ? ' or <a href="/christmas-trees/">order a Christmas tree</a>' : ''}.</div>`; return; }
  const { sub, tba } = totals();
  app.innerHTML = `<h1>Your Cart</h1><div class="card scroll-x"><table class="admin"><tr><th>Item</th><th>Qty</th><th>Price</th><th></th></tr>
  ${cart.map((i, k) => `<tr><td><b>${esc(i.name)}</b>${i.stand ? `<br><span class="note">${esc(i.stand)}</span>` : ''}</td><td><input type="number" min="1" value="${i.qty}" data-q="${k}" style="width:70px"></td><td>${money(i.price)}</td><td><button class="btn small ghost" data-rm="${k}">Remove</button></td></tr>`).join('')}
  </table><p class="total">Subtotal: ${money(sub)}${tba ? ' + items priced by our team' : ''}</p>
  <a class="btn" href="/checkout/">Checkout →</a> <a class="btn ghost" href="/shop/">Keep shopping</a></div>`;
  app.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { cart.splice(+b.dataset.rm, 1); save(LS_CART, cart); chrome(); cartPage(); });
  app.querySelectorAll('[data-q]').forEach(b => b.onchange = () => { cart[+b.dataset.q].qty = Math.max(1, +b.value || 1); save(LS_CART, cart); cartPage(); });
}
function minDate() { const d = new Date(Date.now() + (D.fulfillment.leadHours || 24) * 3600e3); return d; }
function isoLocal(d) { return new Date(d - d.getTimezoneOffset() * 60e3).toISOString().slice(0, 10); }
function fmtDate(s) { if (!s) return ''; const d = new Date(s + 'T12:00'); return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }); }

function checkout() {
  if (!cart.length) return cartPage();
  const F = D.fulfillment, hasTree = cart.some(i => i.kind === 'tree');
  // earliest whole day that is fully 24h+ away
  const md = minDate(); md.setDate(md.getDate() + (md.getHours() || md.getMinutes() ? 1 : 0));
  let earliest = isoLocal(md);
  const opts = [
    F.pickupEnabled && ['pickup', 'Pick up at store', F.pickupNote, 0],
    F.deliveryEnabled && ['delivery', `Local Delivery (+${money(F.deliveryFee)})`, F.deliveryNote, num(F.deliveryFee)],
    F.shipEnabled && !hasTree && ['ship', `Ship within California${num(F.shipFee) != null ? ' (+' + money(F.shipFee) + ')' : ''}`, F.shipNote, num(F.shipFee)]
  ].filter(Boolean);
  app.innerHTML = `<h1>Checkout</h1>
  <form id="co" class="card" novalidate>
    <h3>1. How do you want to get your order?</h3>
    <div class="choices">${opts.map(([v, t, n], i) => `<label class="choice"><input type="radio" name="method" value="${v}" ${i ? '' : 'checked'}><span><b>${esc(t)}</b><span class="note">${esc(n)}</span></span></label>`).join('')}</div>
    <h3>2. Your information</h3>
    <div class="row"><div><label for="name">Full name *</label><input id="name" name="name" autocomplete="name" required></div>
    <div><label for="phone">Mobile phone (for text updates) *</label><input id="phone" name="phone" type="tel" autocomplete="tel" required></div></div>
    <label for="email">Email *</label><input id="email" name="email" type="email" autocomplete="email" required>
    <div id="addr">
      <label for="street">Street address *</label><input id="street" name="street" autocomplete="street-address">
      <div class="row"><div><label for="unit">Apt / Unit / Gate code</label><input id="unit" name="unit"></div><div><label for="city">City *</label><input id="city" name="city" autocomplete="address-level2"></div></div>
      <div class="row"><div><label for="state">State *</label><input id="state" name="state" value="CA" autocomplete="address-level1"></div><div><label for="zip">ZIP code *</label><input id="zip" name="zip" inputmode="numeric" maxlength="5" autocomplete="postal-code"></div></div>
      <div id="zipMsg" style="margin-top:8px"></div>
    </div>
    <h3>3. Date & time</h3>
    <p class="note">Orders must be placed at least ${F.leadHours || 24} hours in advance. Earliest available date: <b>${esc(fmtDate(earliest))}</b>.</p>
    <label for="date" id="dateLabel">Pickup / delivery date *</label><input id="date" name="date" type="date" min="${earliest}" value="${earliest}" required>
    <div id="dateMsg"></div>
    <input type="hidden" name="ampm" value="">
    <p class="note" id="timeNote"></p>
    <label for="details">Delivery / order details</label><textarea id="details" name="details" placeholder="Gate code, where to leave the tree, which room, parking notes, sizes, colors..."></textarea>
    ${hasTree ? `<p class="note">Stand choice for each tree is listed in your order summary below.</p>` : ''}
    <h3>4. Payment method</h3>
    <div class="choices">${D.payments.map((p, i) => payReady(p) ? `<label class="choice"><input type="radio" name="pay" value="${i}" ${i === D.payments.findIndex(payReady) ? 'checked' : ''}><span><b>${esc(p.name)}</b>${p.handle ? `<span class="note">${esc(p.handle)}</span>` : ''}</span></label>` : '').join('')}</div>
    <p class="note">${esc(D.paymentInstructions)}</p>
    <label class="choice" style="margin-top:12px"><input type="checkbox" name="agree" required><span>I agree to receive order texts and accept the <a href="/refund-policy/">Refund Policy</a> and <a href="/privacy-policy/">Privacy Policy</a>. *</span></label>
    <div class="summary"><div id="sumLines" class="note"></div><div class="total" id="coTotal"></div>
      <div id="coErr"></div><button class="btn" type="submit" id="coBtn" style="width:100%;margin-top:8px">Place Order & Go to Payment →</button></div>
  </form>`;
  const f = $('#co');
  const checkDate = () => {
    if (f.date.value && f.date.value < earliest) {
      f.date.value = earliest;
      $('#dateMsg').innerHTML = '<div class="warn" role="alert">Dates within 24 hours aren\'t available. The earliest date is ' + esc(fmtDate(earliest)) + '.</div>';
    } else if (f.date.value !== earliest) $('#dateMsg').innerHTML = '';
  };
  f.date.addEventListener('change', checkDate); f.date.addEventListener('input', checkDate);
  const upd = () => {
    $('#coBtn').textContent = 'Place Order & Pay with ' + D.payments[+f.pay.value].name.replace(/\s*\(.*\)/, '') + ' →';
    const m = f.method.value, o = opts.find(x => x[0] === m), { sub, tba } = totals();
    $('#addr').classList.toggle('hidden', m === 'pickup');
    f.ampm.value = m === 'delivery' ? 'PM' : '';
    $('#dateLabel').textContent = (m === 'delivery' ? 'Delivery date' : m === 'pickup' ? 'Pickup date' : 'Preferred ship date') + ' *';
    $('#timeNote').innerHTML = m === 'delivery' ? '🚚 <b>Deliveries are in the PM (afternoon/evening).</b> We will contact you with your delivery time and text you <b>2 hours before</b> we arrive.' : m === 'pickup' ? 'We will text you when your order is ready for pickup.' : 'We will email tracking once shipped.';
    const z = f.zip.value.trim(); let zm = '';
    if (m === 'delivery' && z.length === 5) zm = F.deliveryZips.includes(z) ? '<div class="ok">✓ We deliver to ' + esc(z) + '</div>' : '<div class="warn">Sorry, ' + esc(z) + ' is outside our delivery area (5 mi of 91001 / 3 mi of 90015). Choose pickup' + (opts.some(x => x[0] === 'ship') ? ' or California shipping' : '') + '.</div>';
    if (m === 'ship' && f.state.value.trim() && !/^(ca|california)$/i.test(f.state.value.trim())) zm = '<div class="warn">Shipping is available within California only.</div>';
    $('#zipMsg').innerHTML = zm;
    const fee = o[3];
    $('#sumLines').innerHTML = cart.map(i => `${i.qty} × ${esc(i.name)}${i.stand ? ' (' + esc(i.stand) + ')' : ''} — ${money(i.price)}`).join('<br>') + `<br>${esc(o[1])}`;
    $('#coTotal').textContent = (tba || (m !== 'pickup' && fee == null)) ? 'Total: ' + money(sub + (fee || 0)) + ' + amount confirmed by our team' : 'Total: ' + money(sub + (fee || 0));
  };
  f.addEventListener('input', upd); f.addEventListener('change', upd); upd();
  f.onsubmit = async e => {
    e.preventDefault();
    const m = f.method.value, err = [];
    ['name', 'phone', 'email', 'date'].forEach(k => !f[k].value.trim() && err.push(k));
    if (f.email.value && !/^\S+@\S+\.\S+$/.test(f.email.value)) err.push('valid email');
    if (m !== 'pickup') ['street', 'city', 'state', 'zip'].forEach(k => !f[k].value.trim() && err.push(k));
    if (m === 'delivery' && !F.deliveryZips.includes(f.zip.value.trim())) err.push('ZIP inside delivery area');
    if (m === 'ship' && !/^(ca|california)$/i.test(f.state.value.trim())) err.push('California address');
    if (f.date.value && f.date.value < earliest) err.push('date at least 24 hours away');
    if (!f.agree.checked) err.push('agreement checkbox');
    if (err.length) { $('#coErr').innerHTML = '<div class="warn">Please complete: ' + esc(err.join(', ')) + '</div>'; return; }
    const o = opts.find(x => x[0] === m), { sub, tba } = totals(), fee = o[3] || 0;
    const id = 'WF' + Date.now().toString(36).toUpperCase().slice(-6);
    const order = {
      id, created: new Date().toLocaleString(), status: 'Awaiting payment',
      customer: { name: f.name.value.trim(), phone: f.phone.value.trim(), email: f.email.value.trim() },
      method: o[1], address: m === 'pickup' ? '' : `${f.street.value} ${f.unit.value}, ${f.city.value}, ${f.state.value} ${f.zip.value}`.replace(/\s+/g, ' '),
      date: f.date.value, ampm: f.ampm.value, details: f.details.value.trim(), payment: D.payments[+f.pay.value].name, pay: +f.pay.value,
      items: cart.map(i => ({ ...i })), subtotal: sub, fee, total: sub + fee, priceTBA: tba || (m !== 'pickup' && o[3] == null)
    };
    const all = load(LS_ORDERS, []); all.unshift(order); save(LS_ORDERS, all);
    sendOrder(order);
    cart = []; save(LS_CART, cart); chrome(); go('/order/?id=' + id);
  };
}
function orderText(o) {
  return `ORDER ${o.id}\nPlaced: ${o.created}\n\nName: ${o.customer.name}\nPhone: ${o.customer.phone}\nEmail: ${o.customer.email}\n\nMethod: ${o.method}\n${o.address ? 'Address: ' + o.address + '\n' : ''}Date: ${fmtDate(o.date)}${o.ampm ? ' — ' + o.ampm : ''}\nDetails: ${o.details || '-'}\n\nItems:\n${o.items.map(i => `- ${i.qty} x ${i.name}${i.stand ? ' [' + i.stand + ']' : ''} — ${money(i.price)}`).join('\n')}\n\nSubtotal: ${money(o.subtotal)}\nDelivery/Shipping: ${money(o.fee)}\nTOTAL: ${money(o.total)}${o.priceTBA ? ' (+ amount to be confirmed)' : ''}\nPayment method: ${o.payment}`;
}
async function sendOrder(o) {
  const ep = D.site.orderEndpoint;
  if (!ep) return;
  try {
    await fetch(ep, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ _subject: `New order ${o.id} — ${o.customer.name}`, email: o.customer.email, order_id: o.id, order: orderText(o) }) });
  } catch { /* customer still has the email button on the confirmation page */ }
}
/* a payment method is offered only once it has a pay link or a QR code */
const payReady = p => !!(p.link || p.qr || /^https?:/.test(p.handle || ''));
function payLink(p, o) {
  if (!p.link) return /^https?:/.test(p.handle || '') ? p.handle : '';
  const amt = o && !o.priceTBA && o.total ? (Math.round(o.total * 100) / 100).toString() : '';
  let u = p.link.replace('{order}', encodeURIComponent(o ? o.id : ''));
  u = amt ? u.replace('{amount}', amt) : u.replace(/\/?\{amount\}/, '').replace(/[?&]amount=(&|$)/, '$1');
  return u;
}
const smsHref = (num, body) => 'sms:+1' + String(num).replace(/\D/g, '').slice(-10) + '?&body=' + encodeURIComponent(body);
function orderDone(id) {
  const o = load(LS_ORDERS, []).find(x => x.id === id);
  if (!o) return home();
  const p = D.payments[o.pay] || D.payments[0], ph = D.site.paymentPhone || D.site.phone;
  const mail = `mailto:${D.site.email}?subject=${encodeURIComponent('Payment confirmation — Order ' + o.id)}&body=${encodeURIComponent(orderText(o) + '\n\n--- Please attach your payment screenshot ---')}`;
  const what = o.method.startsWith('Local') ? 'PM delivery time (we text you 2 hours before we arrive)' : o.method.startsWith('Pick') ? 'pickup time' : 'shipment';
  const sms = smsHref(ph, `Hi! Payment sent for order ${o.id} (${o.customer.name}) with ${p.name}${o.priceTBA ? '' : ' — ' + money(o.total)}. Screenshot attached.`);
  app.innerHTML = `<h1>Thank you, ${esc(o.customer.name.split(' ')[0])}! 🎉</h1>
  <div class="card ok"><b>Order #${esc(o.id)}</b> received. Status: <b>awaiting payment</b>. Your order is confirmed once payment is verified.</div>
  <div class="card paynow"><h3>Step 1 — Pay ${o.priceTBA ? '' : money(o.total)} with ${esc(p.name)}</h3>
    ${o.priceTBA ? '<p class="warn">Some prices will be confirmed by our team — we will text your final total before you pay.</p>' : ''}
    ${payCard(p, o, true)}
    <p class="note">Put <b>${esc(o.id)}</b> in the payment note/memo.</p>
    <details class="other-pay"><summary>Pay a different way</summary><div class="pay">${D.payments.filter(x => x !== p && payReady(x)).map(x => payCard(x, o)).join('')}</div></details></div>
  <div class="card paynow"><h3>Step 2 — Text us your payment confirmation</h3>
    <p>After you pay, text a screenshot of your payment and your order number <b>${esc(o.id)}</b> so we can confirm your order and coordinate your ${what}.</p>
    <a class="btn big" href="${sms}">💬 Text ${esc(ph)}</a>
    <p style="margin:10px 0 0">or call <a href="${telHref(ph)}"><b>${esc(ph)}</b></a> • <a href="${mail}">email instead</a></p></div>
  <div class="card"><h3>Order summary</h3><pre class="prose" style="white-space:pre-wrap;font-family:inherit">${esc(orderText(o))}</pre>
  <button class="btn ghost small" onclick="print()">Print</button></div>`;
}
function payCard(p, o, main) {
  const link = payLink(p, o), nm = p.name.replace(/\s*\(.*\)/, '');
  return `<div class="card pay-card${main ? ' main' : ''}"><b class="pay-name">${esc(p.name)}</b>
  ${link ? `<a class="btn ${main ? 'big' : 'small'}" href="${esc(link)}" target="_blank" rel="noopener">Pay${o && !o.priceTBA && o.total ? ' ' + money(o.total) : ''} with ${esc(nm)} →</a>` : ''}
  ${p.handle ? `<div class="pay-handle">${esc(p.handle)}</div>` : ''}
  ${p.qr ? `<img src="${esc(p.qr)}" alt="${esc(p.name)} QR code — scan to pay" class="pay-qr" loading="lazy"><div class="note">Or scan the QR code with your phone camera / app</div>` : ''}
  <div class="note">${esc(p.note)}</div></div>`;
}


/* ---------- Request an item / quote ---------- */
const LS_INQ = 'wf_inquiries';
const KINDS = [['availability', 'Check availability', 'Ask if an item, size or color is in the store'], ['special-order', 'Special order', "Can't find it? Wayne will do his best to get it"],
  ['quote', 'Custom quote', 'Screen printing, UV or 3D printing, bulk orders'], ['general', 'General question', 'Anything else']];
const BTN = { availability: 'Ask About Availability →', 'special-order': 'Send Special Order Request →', quote: 'Request My Quote →', general: 'Send Message →' };
function inquiry() {
  const I = D.inquiry || {}, sent = new URLSearchParams(location.search).get('sent');
  if (sent) { app.innerHTML = sentHTML(sent, false); return; }
  app.innerHTML = `<div class="page-head"><h1>${esc(I.title || 'Request an Item or Quote')}</h1><p>${esc(I.intro || '')}</p></div>
  <div class="steps"><div><b>1</b>Tell us what you need</div><div><b>2</b>We reply with price & availability</div><div><b>3</b>Pick up, delivery, or we make it for you</div></div>
  <section id="request" class="req-wrap">${requestForm(true)}</section>`;
  bindRequest();
}
function sentHTML(ref, inline) {
  return `<div class="card ok sent-card" role="status" tabindex="-1"><h2>Request received! 🎉</h2>
  <p>Your reference number is <b class="ref">${esc(ref)}</b>.${inline ? ' We also emailed you a confirmation.' : ''}</p>
  <p>We'll reply with price and availability as soon as we can. If we don't have it, Wayne will do his best to get it for you.</p>
  <p>Questions? Call or text <a href="${telHref(D.site.phone)}">${esc(D.site.phone)}</a> and mention your reference number.</p>
  <p><a class="btn" href="/shop/">Back to All Departments</a></p></div>`;
}
const setKind = (f, k) => { const r = f.querySelector(`input[name="kind"][value="${k}"]`); if (r) { r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); } };
/* one inquiry form for every page; department, type and source page are filled in automatically */
function requestForm(noHead, cat) {
  const q = new URLSearchParams(location.search), F = D.fulfillment, I = D.inquiry || {};
  const depts = [...shopCats().map(c => c.title), ...(D.trees.enabled ? ['Christmas Trees'] : []), 'Bulk / Team / Event Order', 'Something else'];
  const pick = cat ? cat.title : q.get('dept') && depts.includes(q.get('dept')) ? q.get('dept') : 'Something else';
  const c0 = cat || D.categories.find(x => x.title === pick);
  const kind = KINDS.some(k => k[0] === q.get('type')) && !cat ? q.get('type') : c0 ? WF_SEO.modeOf(c0).type : 'special-order';
  const head = cat ? `<p class="xm-kicker">${esc(cat.title)}</p><h2 class="req-title">${esc(WF_SEO.modeOf(cat).cta)}</h2><p class="req-intro">Your request is linked to this page so we know exactly what you're asking about. ${esc(I.askLine || '')}</p>`
    : noHead ? '' : `<p class="xm-kicker">Can't find it?</p><h2 class="req-title">Request an Item</h2><p class="req-intro">${esc(I.intro || '')}</p>`;
  return `${head}
  <form id="iq" class="card req-form" method="POST" enctype="multipart/form-data" novalidate data-start="${Date.now()}">
    <input type="text" name="website" class="hidden" tabindex="-1" autocomplete="off" aria-hidden="true">
    <input type="hidden" name="_captcha" value="false"><input type="hidden" name="_template" value="table">
    <input type="hidden" name="_next" value=""><input type="hidden" name="_subject" value=""><input type="hidden" name="_cc" value="">
    <fieldset class="kinds"><legend>What do you need?</legend><div class="choices">${KINDS.map(([v, t, n]) => `<label class="choice"><input type="radio" name="kind" value="${v}" ${v === kind ? 'checked' : ''}><span><b>${t}</b><span class="note">${esc(n)}</span></span></label>`).join('')}</div></fieldset>
    <label for="idept">Department</label><select id="idept" name="Department">${depts.map(d => `<option ${d === pick ? 'selected' : ''}>${esc(d)}</option>`).join('')}</select>
    <div id="quoteNote" class="quote-note"></div>
    <label for="iitem" id="iitemL">Item, product or service *</label><input id="iitem" name="Item" value="${esc(q.get('item') || '')}" maxlength="300" placeholder="e.g. black heavyweight tee, fitted cap, phone charger, 24 custom shirts">
    <div class="row"><div><label for="ibrand">Brand preference</label><input id="ibrand" name="Brand" maxlength="120" placeholder="Any, or a brand you like"></div>
      <div><label for="isize">Size / color</label><input id="isize" name="Size / color" maxlength="160" placeholder="e.g. XL, royal blue, 7 3/8"></div></div>
    <div class="row"><div><label for="iqty">Quantity</label><input id="iqty" name="Quantity" type="number" min="1" max="100000" value="1" inputmode="numeric"></div>
      <div><label for="idate">Needed by</label><input id="idate" name="Needed by" type="date" min="${isoLocal(new Date())}"></div></div>
    <div class="quote-only"><label for="icust">Customization details</label><textarea id="icust" name="Customization" maxlength="2000" placeholder="Print locations (front/back/sleeve), ink colors, names & numbers, text, material, size in inches…"></textarea>
      <div class="row"><div><label for="iuse">This is for</label><select id="iuse" name="Use"><option>Personal</option><option>Business</option><option>Event</option><option>Team</option><option>School / church / organization</option></select></div>
      <div><label for="ibudget">Budget (optional)</label><input id="ibudget" name="Budget" maxlength="80" placeholder="e.g. $15 per shirt"></div></div></div>
    <label for="idet">Message</label><textarea id="idet" name="Details" maxlength="4000" placeholder="Anything else that helps us find or make it."></textarea>
    <label for="iphoto" id="iphotoL">Photo, logo or artwork (optional)</label><input id="iphoto" name="attachment" type="file" accept="image/*,.pdf" multiple>
    <p class="note" id="iphotoN">Up to 3 files — JPG, PNG, WebP, HEIC or PDF, 3 MB each. A phone photo is fine.</p>
    <h3>How would you like to get it?</h3>
    <div class="choices">${[F.pickupEnabled && 'Pick up at store', F.deliveryEnabled && 'Local delivery', F.shipEnabled && 'Ship within California', 'Not sure yet'].filter(Boolean).map((t, i) => `<label class="choice"><input type="radio" name="Delivery" value="${esc(t)}" ${i ? '' : 'checked'}><span><b>${esc(t)}</b></span></label>`).join('')}</div>
    <h3>Your contact info</h3>
    <div class="row"><div><label for="iname">Full name *</label><input id="iname" name="name" autocomplete="name" maxlength="100" required></div>
      <div><label for="iemail">Email *</label><input id="iemail" name="email" type="email" autocomplete="email" maxlength="160" required></div></div>
    <div class="row"><div><label for="iphone">Phone (optional)</label><input id="iphone" name="Phone" type="tel" autocomplete="tel" maxlength="40"></div>
      <div><label>Best way to reach you</label><select name="Reach by"><option>Text</option><option>Call</option><option>Email</option></select></div></div>
    <div id="iqErr" style="margin-top:12px" aria-live="polite"></div>
    <button class="btn" id="iqBtn" type="submit" style="width:100%;margin-top:12px">${BTN[kind]}</button>
    <p class="note">No payment now. We'll email you a confirmation with your reference number. See our <a href="/privacy-policy/">Privacy Policy</a>.</p>
  </form>`;
}
/* shrink big photos in the browser so uploads stay small and fast */
function fileToData(file) {
  return new Promise((ok, bad) => {
    const r = new FileReader(); r.onerror = () => bad(new Error('read'));
    r.onload = () => {
      if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size < 900e3) return ok({ name: file.name, data: r.result });
      const im = new Image(); im.onerror = () => ok({ name: file.name, data: r.result });
      im.onload = () => { const k = Math.min(1, 2000 / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
        const g = c.getContext('2d'); if (file.type === 'image/png') { g.drawImage(im, 0, 0, c.width, c.height); const png = c.toDataURL('image/png'); if (png.length < 3.9e6) return ok({ name: file.name, data: png }); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); }
        g.drawImage(im, 0, 0, c.width, c.height); ok({ name: file.name.replace(/\.\w+$/, '') + '.jpg', data: c.toDataURL('image/jpeg', .85) }); };
      im.src = r.result;
    };
    r.readAsDataURL(file);
  });
}
function bindRequest() {
  const f = $('#iq'), s = D.site; if (!f) return;
  const kind = () => (f.querySelector('input[name="kind"]:checked') || {}).value || 'availability';
  const fallbackTo = () => { const c = D.categories.find(x => x.title === f.Department.value); return isQuote(c) && s.quoteEmail ? s.quoteEmail : (s.inquiryEmail || s.email); };
  const sync = () => {
    const k = kind(), c = D.categories.find(x => x.title === f.Department.value), quote = k === 'quote';
    f.classList.toggle('is-quote', quote);
    $('#iqBtn').textContent = BTN[k];
    $('#iitemL').textContent = k === 'general' ? 'Subject (optional)' : quote ? 'What should we make? *' : 'Item, product or service *';
    $('#iphotoL').textContent = quote ? 'Your logo, design or artwork' : 'Photo of the item (optional)';
    $('#quoteNote').innerHTML = quote ? `<div class="ok">📸 <b>${esc(c ? c.title : 'Custom')} quote:</b> attach your design or a photo and tell us sizes and quantities. We'll email your quote.</div>`
      : k === 'special-order' ? `<div class="ok">🔎 <b>Special order:</b> tell us the item, brand, size and color. Wayne will do his best to get it for you.</div>` : '';
  };
  f.addEventListener('change', e => { if (e.target.name === 'kind' || e.target === f.Department) sync(); });
  sync();
  f.onsubmit = async e => {
    e.preventDefault();
    const k = kind(), err = [], files = [...f.attachment.files];
    if (k !== 'general' && !f.Item.value.trim()) err.push(k === 'quote' ? 'what we should make' : 'the item you want');
    if (k === 'general' && !f.Details.value.trim() && !f.Item.value.trim()) err.push('your message');
    if (!f.name.value.trim()) err.push('your name');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(f.email.value.trim())) err.push('a valid email');
    if (files.length > 3) err.push('no more than 3 files');
    if (files.some(x => x.size > 12e6 || (!/^image\//.test(x.type) && x.size > 3e6))) err.push('smaller files (3 MB max for PDFs)');
    if (err.length) { $('#iqErr').innerHTML = '<div class="warn" role="alert">Please add ' + esc(err.join(', ')) + '.</div>'; return; }
    const btn = $('#iqBtn'), label = btn.textContent; btn.disabled = true; btn.textContent = 'Sending…'; $('#iqErr').innerHTML = '';
    const body = { kind: k, category: f.Department.value, item: f.Item.value.trim(), brand: f.Brand.value.trim(), sizeColor: f['Size / color'].value.trim(),
      quantity: f.Quantity.value, neededBy: f['Needed by'].value, budget: k === 'quote' ? f.Budget.value.trim() : '', customization: k === 'quote' ? f.Customization.value.trim() : '',
      useType: k === 'quote' ? f.Use.value : '', message: f.Details.value.trim(), deliveryPref: (f.querySelector('input[name="Delivery"]:checked') || {}).value || '',
      name: f.name.value.trim(), email: f.email.value.trim(), phone: f.Phone.value.trim(), reachBy: f['Reach by'].value, website: f.website.value,
      sourcePage: location.pathname + location.search, sourceTitle: document.title, elapsedMs: Date.now() - +f.dataset.start,
      idempotencyKey: f.dataset.key || (f.dataset.key = Date.now().toString(36) + Math.random().toString(36).slice(2, 10)) };
    try { body.files = await Promise.all(files.slice(0, 3).map(fileToData)); } catch { body.files = []; }
    let res = null, j = {};
    try { res = await fetch('/api/inquiries/submit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); j = await res.json().catch(() => ({})); } catch { res = null; }
    if (res && res.ok && j.ref) {
      const all = load(LS_INQ, []); all.unshift({ id: j.ref, created: new Date().toLocaleString(), dept: body.category, item: body.item, size: body.sizeColor, qty: body.quantity, date: body.neededBy, budget: body.budget, details: body.message, how: body.deliveryPref, name: body.name, phone: body.phone, email: body.email, reach: body.reachBy }); save(LS_INQ, all.slice(0, 50));
      const box = f.parentElement; f.outerHTML = sentHTML(j.ref, !!j.emailed); const sc = box.querySelector('.sent-card'); sc && sc.focus(); sc && sc.scrollIntoView({ block: 'center' });
      return;
    }
    if (res && res.status >= 400 && res.status < 500 && !j.fallback) { btn.disabled = false; btn.textContent = label; $('#iqErr').innerHTML = `<div class="warn" role="alert">${esc(j.error || 'Please check the form and try again.')}</div>`; return; }
    // the request system is unreachable: send the same form by email so the request is never lost
    const ref = 'WF-' + Date.now().toString(36).toUpperCase().slice(-6), to = fallbackTo();
    f._subject.value = `${k === 'quote' ? 'Quote request' : 'Item request'} ${ref} — ${f.Department.value} — ${f.name.value.trim()}`;
    f._next.value = location.origin + '/request-an-item/?sent=' + ref;
    f._cc.value = to !== (s.inquiryEmail || s.email) ? (s.inquiryEmail || s.email) : '';
    f.action = 'https://formsubmit.co/' + to.trim();
    f.insertAdjacentHTML('beforeend', `<input type="hidden" name="Reference" value="${ref}"><input type="hidden" name="Sent from page" value="${esc(location.pathname)}">`);
    HTMLFormElement.prototype.submit.call(f);
  };
}
function inqText(r) {
  return `ITEM REQUEST ${r.id}\nSent: ${r.created}\n\nDepartment: ${r.dept}\nItem: ${r.item}\nSize/color/style: ${r.size || '-'}\nQuantity: ${r.qty || 1}\nNeeded by: ${r.date ? fmtDate(r.date) : '-'}\nBudget: ${r.budget || '-'}\nHow to receive: ${r.how}\n\nDetails: ${r.details}\n\nName: ${r.name}\nPhone: ${r.phone}\nEmail: ${r.email}\nBest way to reach: ${r.reach}`;
}

function contact() {
  const s = D.site;
  app.innerHTML = `<div class="page-head"><h1>Contact Us</h1><p>Questions about an item, a custom order or the tree lot? Visit, call, or send us a message — every message gets a reference number.</p></div>
  <div class="row"><div class="card"><h2>Visit</h2><p>📍 ${esc(s.address)}</p><p>🕑 ${esc(s.hours)}</p>
    <p>📞 <a href="${telHref(s.phone)}">${esc(s.phone)}</a></p><p>📧 <a href="mailto:${esc(s.email)}">${esc(s.email)}</a></p>
    <p><a class="btn small" href="https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(s.address)}" target="_blank" rel="noopener">Get Directions</a></p>
    <iframe title="Map to Wayne's Fashion" src="https://maps.google.com/maps?q=${encodeURIComponent(s.address)}&output=embed" style="width:100%;height:260px;border:0;border-radius:10px" loading="lazy"></iframe></div>
  <section class="req-wrap"><h2>Send a message</h2>${requestForm(true)}</section></div>`;
  setKind($('#iq'), 'general');
  bindRequest();
}
function policy(t, body) { app.innerHTML = `<div class="page-head"><h1>${t}</h1></div><div class="card prose">${esc(body)}</div>`; }

/* ---------- Admin ---------- */
let tab = 'general';
function admin() {
  if (sessionStorage.getItem('wf_admin') !== '1') {
    app.innerHTML = `<h1>Admin</h1><form class="card" id="lg"><label for="pw">Password</label><input id="pw" type="password"><button class="btn" style="margin-top:10px">Log in</button></form>`;
    $('#lg').onsubmit = e => { e.preventDefault(); if ($('#pw').value === D.site.adminPassword) { sessionStorage.setItem('wf_admin', '1'); admin(); } else alert('Wrong password'); };
    return;
  }
  const tabs = { general: 'Site Info', sections: 'Sections & Products', trees: 'Christmas Trees', delivery: 'Delivery & Shipping', payments: 'Payments & QR', policies: 'Policies', orders: 'Orders (this device)', publish: 'Save & Publish' };
  app.innerHTML = `<div class="admin"><h1>Admin</h1><p><a class="btn" href="/admin/inquiries/" data-full>📬 Customer Inquiries &amp; Quotes</a> <a class="btn gold" href="/admin/trees/" data-full>🎄 Christmas in DENA — Free Tree Registrations</a></p><p class="note">Changes save instantly in this browser. Use <b>Save & Publish</b> to download <code>data.json</code> and upload it to the website so everyone sees them.</p>
  <div class="tabs">${Object.entries(tabs).map(([k, v]) => `<button data-tab="${k}" class="${k === tab ? 'on' : ''}">${v}</button>`).join('')}</div><div id="pane"></div></div>`;
  app.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { tab = b.dataset.tab; admin(); });
  ({ general: aGeneral, sections: aSections, trees: aTrees, delivery: aDelivery, payments: aPayments, policies: aPolicies, orders: aOrders, publish: aPublish })[tab]($('#pane'));
}
const commit = () => { save(LS_DATA, D); chrome(); };
function field(label, obj, key, type = 'text') {
  const id = 'f' + Math.random().toString(36).slice(2);
  const v = obj[key] ?? '';
  const input = type === 'textarea' ? `<textarea id="${id}">${esc(v)}</textarea>` : type === 'checkbox' ? `<input id="${id}" type="checkbox" ${v ? 'checked' : ''} style="width:auto">` : `<input id="${id}" type="${type}" value="${esc(v)}">`;
  setTimeout(() => { const el = document.getElementById(id); if (el) el.oninput = el.onchange = () => { obj[key] = type === 'checkbox' ? el.checked : el.value; commit(); }; });
  return `<label for="${id}">${label}</label>${input}`;
}
function selField(label, obj, key, opts) {
  const id = 'f' + Math.random().toString(36).slice(2);
  setTimeout(() => { const el = document.getElementById(id); if (el) el.onchange = () => { obj[key] = el.value; commit(); }; });
  return `<label for="${id}">${label}</label><select id="${id}">${opts.map(([v, t]) => `<option value="${esc(v)}" ${obj[key] === v ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
}
function linesField(label, obj, key) {
  const id = 'f' + Math.random().toString(36).slice(2);
  setTimeout(() => { const el = document.getElementById(id); if (el) el.oninput = () => { obj[key] = el.value.split('\n').map(x => x.trim()).filter(Boolean); commit(); }; });
  return `<label for="${id}">${label}</label><textarea id="${id}">${esc((obj[key] || []).join('\n'))}</textarea>`;
}
function imgField(label, obj, key) {
  const id = 'i' + Math.random().toString(36).slice(2);
  setTimeout(() => {
    const fl = document.getElementById(id); if (!fl) return;
    fl.onchange = () => { const file = fl.files[0]; if (!file) return; const r = new FileReader(); r.onload = () => shrink(r.result, url => { obj[key] = url; commit(); admin(); }); r.readAsDataURL(file); };
  });
  return `${field(label + ' (image URL)', obj, key)}<input id="${id}" type="file" accept="image/*" style="margin-top:4px">${obj[key] ? `<img src="${esc(obj[key])}" style="max-height:90px;margin-top:6px;background:#fff;border-radius:6px">` : ''}`;
}
function shrink(src, cb, max = 900) {
  const im = new Image(); im.onload = () => { const s = Math.min(1, max / Math.max(im.width, im.height)); const c = document.createElement('canvas'); c.width = im.width * s; c.height = im.height * s; c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); cb(c.toDataURL(src.startsWith('data:image/png') ? 'image/png' : 'image/jpeg', .85)); }; im.src = src;
}
function aGeneral(p) {
  const s = D.site;
  p.innerHTML = `<div class="card">${field('Business name', s, 'name')}${field('Established line', s, 'est')}${field('Slogan', s, 'slogan')}${field('Tagline', s, 'tagline')}
  ${field('Announcement banner (leave blank to hide)', s, 'announcement')}${field('Homepage intro', s, 'heroText', 'textarea')}
  ${imgField('Logo', s, 'logo')}
  <div class="row"><div>${field('Address', s, 'address')}</div><div>${field('Phone', s, 'phone')}</div></div>
  <div class="row"><div>${field('Order / contact email', s, 'email')}</div><div>${field('Website', s, 'website')}</div></div>
  ${field('Store hours', s, 'hours')}
  ${field('Request page title', (D.inquiry = D.inquiry || {}), 'title')}${field('Request page intro', D.inquiry, 'intro', 'textarea')}
  ${field('Shop page title', D.inquiry, 'shopTitle')}${field('Shop page intro', D.inquiry, 'shopIntro', 'textarea')}
  ${field('Inquiry email — backup address if the inquiry system is ever offline', s, 'inquiryEmail')}
  ${field('Quote email — backup address for printing quotes', s, 'quoteEmail')}
  ${field("“Can't find it?” line shown on every department", D.inquiry, 'askLine', 'textarea')}
  <p class="note">Inquiries are saved in the <a href="/admin/inquiries/" data-full>Inquiries dashboard</a> and emailed to the addresses set in Vercel (INQUIRY_NOTIFY_EMAIL). If the system is ever offline the form falls back to FormSubmit, which sends a one-time "Activate" email to each new address — click it once.</p>
  ${field('Order notification endpoint (e.g. Formspree URL — orders get emailed to you)', s, 'orderEndpoint')}
  ${field('Admin password', s, 'adminPassword')}</div>`;
}
function aSections(p) {
  p.innerHTML = `<div class="card"><button class="btn small gold" id="addSec">+ Add Section</button></div>` + D.categories.map((c, ci) => `
  <details class="card" ${ci === 0 ? '' : ''}><summary><b style="color:${c.color}">■</b> <b>${esc(c.title)}</b> — ${c.products.length} products</summary>
   <div class="row"><div>${field('Section name', c, 'title')}</div><div>${field('Color', c, 'color', 'color')}</div></div>
   ${field('Subtitle', c, 'subtitle')}${field('Description', c, 'description', 'textarea')}${field('Show in top menu', c, 'showInNav', 'checkbox')}${field('Quote requests with photo (go to the quote email)', c, 'quote', 'checkbox')}
   <div class="row"><div>${field('Icon (emoji)', c, 'icon')}</div><div>${selField('How customers buy', c, 'mode', [['in-store', 'Available in-store (Inquire About Availability)'], ['quote', 'Custom order (Request a Quote)'], ['online', 'Online purchase'], ['seasonal', 'Seasonal']])}</div></div>
   ${field('Google title (SEO) — blank = automatic', c, 'seoTitle')}${field('Google description (SEO) — blank = automatic', c, 'seoDescription', 'textarea')}
   <details class="card"><summary><b>Page content</b> — ${(c.blocks || []).length} sections, ${(c.faq || []).length} questions</summary>
    ${(c.blocks = c.blocks || []).map((b, bi) => `<div class="card">${field('Heading', b, 'h')}${field('Paragraph', b, 'p', 'textarea')}${linesField('Bullet list (one item per line)', b, 'items')}<button class="btn small ghost" data-delb="${ci}:${bi}">Delete this section</button></div>`).join('')}
    <button class="btn small" data-addb="${ci}">+ Add content section</button>
    <h3>Questions (FAQ)</h3>
    ${(c.faq = c.faq || []).map((q, qi) => `<div class="card">${field('Question', q, 'q')}${field('Answer', q, 'a', 'textarea')}<button class="btn small ghost" data-delq="${ci}:${qi}">Delete question</button></div>`).join('')}
    <button class="btn small" data-addq="${ci}">+ Add question</button></details>
   <p><button class="btn small ghost" data-up="${ci}">↑ Move up</button> <button class="btn small ghost" data-delsec="${ci}">Delete section</button></p>
   <h3>Products</h3>
   ${c.products.map((pr, pi) => `<div class="card"><div class="row"><div>${field('Name', pr, 'name')}</div><div>${field('Price ($)', pr, 'price', 'number')}</div></div>
     ${field('Description', pr, 'description')}${field('Options (comma separated, e.g. S,M,L,XL)', pr, 'options')}${imgField('Photo', pr, 'image')}${field('Sold out', pr, 'soldOut', 'checkbox')}
     <button class="btn small ghost" data-delp="${ci}:${pi}">Delete product</button></div>`).join('')}
   <button class="btn small" data-addp="${ci}">+ Add product</button></details>`).join('');
  $('#addSec').onclick = () => { const t = prompt('New section name (e.g. Kids, Shoes, Halloween)'); if (!t) return; D.categories.push({ id: t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''), title: t, icon: '🛍️', color: '#d32f2f', mode: 'in-store', subtitle: '', description: '', showInNav: false, blocks: [], faq: [], related: [], products: [] }); commit(); admin(); };
  p.querySelectorAll('[data-addb]').forEach(b => b.onclick = () => { D.categories[+b.dataset.addb].blocks.push({ h: 'New section', p: '', items: [] }); commit(); admin(); });
  p.querySelectorAll('[data-delb]').forEach(b => b.onclick = () => { const [c, i] = b.dataset.delb.split(':'); if (confirm('Delete this content section?')) { D.categories[c].blocks.splice(i, 1); commit(); admin(); } });
  p.querySelectorAll('[data-addq]').forEach(b => b.onclick = () => { D.categories[+b.dataset.addq].faq.push({ q: 'New question?', a: '' }); commit(); admin(); });
  p.querySelectorAll('[data-delq]').forEach(b => b.onclick = () => { const [c, i] = b.dataset.delq.split(':'); if (confirm('Delete this question?')) { D.categories[c].faq.splice(i, 1); commit(); admin(); } });
  p.querySelectorAll('[data-addp]').forEach(b => b.onclick = () => { D.categories[+b.dataset.addp].products.push({ name: 'New product', price: '', description: '', options: '', image: '' }); commit(); admin(); });
  p.querySelectorAll('[data-delp]').forEach(b => b.onclick = () => { const [c, i] = b.dataset.delp.split(':'); if (confirm('Delete product?')) { D.categories[c].products.splice(i, 1); commit(); admin(); } });
  p.querySelectorAll('[data-delsec]').forEach(b => b.onclick = () => { if (confirm('Delete this whole section and its products?')) { D.categories.splice(+b.dataset.delsec, 1); commit(); admin(); } });
  p.querySelectorAll('[data-up]').forEach(b => b.onclick = () => { const i = +b.dataset.up; if (i > 0) { [D.categories[i - 1], D.categories[i]] = [D.categories[i], D.categories[i - 1]]; commit(); admin(); } });
}
function aTrees(p) {
  const T = D.trees;
  p.innerHTML = `<div class="card">${field('Tree page enabled', T, 'enabled', 'checkbox')}${field('Intro text', T, 'intro', 'textarea')}${imgField('Delivery truck photo', T, 'truckImage')}${imgField('Top background photo', T, 'heroBg')}${imgField('Doorstep section background', T, 'doorBg')}${field('Flocking colors (comma separated)', T, 'flockColors')}${field('Flocking starts at height (ft)', T, 'flockMinFt', 'number')}
   <div class="row"><div>${field('Stand price — we supply & put on ($)', T, 'standPrice', 'number')}</div><div>${field('Put on customer\'s own stand ($, 0 = free)', T, 'standInstallPrice', 'number')}</div></div>
   <p class="note">Stand price by height (in the price table below) overrides the general stand price.</p>
   <div class="row"><div>${field('Water bowl add-on ($, blank = hide)', T, 'waterBowlPrice', 'number')}</div><div>${field('Flocked tree add-on ($, blank = hide)', T, 'flockPrice', 'number')}</div></div></div>
  <div class="card"><h3>Tree types</h3>${T.types.map((t, i) => `<div class="card">${field('Name', t, 'name')}${field('Description', t, 'description')}${imgField('Photo', t, 'image')}<button class="btn small ghost" data-delt="${i}">Delete</button></div>`).join('')}
   <button class="btn small" id="addT">+ Add tree type</button></div>
  <div class="card scroll-x"><h3>Prices by height (leave blank = "Price TBA")</h3><table><tr><th>Height</th>${T.types.map(t => `<th>${esc(t.name)}</th>`).join('')}<th>Stand $</th><th></th></tr>
   ${T.heights.map((h, hi) => { h.prices = h.prices || {}; return `<tr><td>${field('', h, 'label')}</td>${T.types.map(t => `<td>${field('', h.prices, t.name, 'number')}</td>`).join('')}<td>${field('', h, 'standPrice', 'number')}</td><td><button class="btn small ghost" data-delh="${hi}">✕</button></td></tr>`; }).join('')}</table>
   <button class="btn small" id="addH">+ Add height</button></div>`;
  $('#addT').onclick = () => { T.types.push({ name: 'New Tree', description: '', image: '' }); commit(); admin(); };
  $('#addH').onclick = () => { T.heights.push({ label: 'New size', standPrice: '', prices: {} }); commit(); admin(); };
  p.querySelectorAll('[data-delt]').forEach(b => b.onclick = () => { if (confirm('Delete tree type?')) { T.types.splice(+b.dataset.delt, 1); commit(); admin(); } });
  p.querySelectorAll('[data-delh]').forEach(b => b.onclick = () => { T.heights.splice(+b.dataset.delh, 1); commit(); admin(); });
}
function aDelivery(p) {
  const F = D.fulfillment;
  const zipObj = { z: F.deliveryZips.join(', ') };
  p.innerHTML = `<div class="card">${field('Store pickup available', F, 'pickupEnabled', 'checkbox')}${field('Pickup note', F, 'pickupNote', 'textarea')}</div>
  <div class="card">${field('Local delivery available', F, 'deliveryEnabled', 'checkbox')}${field('Delivery fee ($)', F, 'deliveryFee', 'number')}${field('Delivery note', F, 'deliveryNote', 'textarea')}
   ${field('Delivery ZIP codes (comma separated — 5 mi of 91001 & 3 mi of 90015)', zipObj, 'z', 'textarea')}</div>
  <div class="card">${field('California shipping available', F, 'shipEnabled', 'checkbox')}${field('Shipping fee ($, blank = quoted by team)', F, 'shipFee', 'number')}${field('Shipping note', F, 'shipNote', 'textarea')}</div>
  <div class="card">${field('Minimum hours in advance', F, 'leadHours', 'number')}</div>`;
  const ta = p.querySelectorAll('textarea')[2];
  ta.addEventListener('input', () => { F.deliveryZips = ta.value.split(/[^\d]+/).filter(z => z.length === 5); commit(); });
}
function aPayments(p) {
  p.innerHTML = `<div class="card">${field('Payment instructions shown to customers', D, 'paymentInstructions', 'textarea')}${field('Phone for payment confirmations (customers tap to text)', D.site, 'paymentPhone')}</div>` +
    D.payments.map((x, i) => `<div class="card">${field('Name', x, 'name')}${field('Handle / name shown to customers', x, 'handle')}${field('Pay button link — use {amount} and {order} to fill them in (blank = no button)', x, 'link')}${field('Note', x, 'note')}${imgField('QR code', x, 'qr')}<button class="btn small ghost" data-delpay="${i}">Delete</button></div>`).join('') +
    `<button class="btn small" id="addPay">+ Add payment method</button>`;
  $('#addPay').onclick = () => { D.payments.push({ name: 'New method', handle: '', qr: '', note: '' }); commit(); admin(); };
  p.querySelectorAll('[data-delpay]').forEach(b => b.onclick = () => { if (confirm('Delete?')) { D.payments.splice(+b.dataset.delpay, 1); commit(); admin(); } });
}
function aPolicies(p) { p.innerHTML = `<div class="card">${field('Privacy Policy', D.policies, 'privacy', 'textarea')}${field('Refund Policy', D.policies, 'refund', 'textarea')}</div>`; p.querySelectorAll('textarea').forEach(t => t.style.minHeight = '260px'); }
function aOrders(p) {
  const all = load(LS_ORDERS, []);
  p.innerHTML = `<div class="card note">Orders are emailed to you through the order endpoint (Site Info tab) and by the customer's payment-confirmation email. This list only shows orders placed on this device.</div>` +
    (load(LS_INQ, []).map(r => `<details class="card"><summary><b>${esc(r.id)}</b> — item request — ${esc(r.name)} — ${esc(r.item)}</summary><pre style="white-space:pre-wrap">${esc(inqText(r))}</pre></details>`).join('')) +
    (all.length ? all.map(o => `<details class="card"><summary><b>${esc(o.id)}</b> — ${esc(o.customer.name)} — ${esc(o.method)} — ${fmtDate(o.date)} ${esc(o.ampm)}</summary><pre style="white-space:pre-wrap">${esc(orderText(o))}</pre></details>`).join('') : '<p>No orders on this device.</p>');
}
function aPublish(p) {
  p.innerHTML = `<div class="card"><h3>Publish changes</h3><ol><li>Click <b>Download data.json</b>.</li><li>Upload it to the website repository (replace the old <code>data.json</code>).</li><li>Done — everyone sees the new prices and products.</li></ol>
   <button class="btn gold" id="dl">⬇ Download data.json</button></div>
  <div class="card"><h3>Load / reset</h3><input type="file" id="up" accept=".json"><p><button class="btn ghost small" id="reset">Discard local changes (reload live data)</button> <button class="btn ghost small" id="out">Log out</button></p></div>`;
  $('#dl').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(D, null, 2)], { type: 'application/json' })); a.download = 'data.json'; a.click(); };
  $('#up').onchange = e => { const r = new FileReader(); r.onload = () => { try { D = JSON.parse(r.result); commit(); alert('Loaded'); admin(); } catch { alert('Invalid file'); } }; r.readAsText(e.target.files[0]); };
  $('#reset').onclick = () => { if (confirm('Discard all unpublished changes on this device?')) { localStorage.removeItem(LS_DATA); location.reload(); } };
  $('#out').onclick = () => { sessionStorage.removeItem('wf_admin'); go('/'); };
}

init();
})();
