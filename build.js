#!/usr/bin/env node
/* Pre-renders one real HTML page per section (full content for search engines), plus sitemap.xml, robots.txt and 404.html.
   Runs on every Vercel deploy (`node build.js`). */
const fs = require('fs'), path = require('path');
const SEO = require('./seo.js');
const { pages, jsonLd, staticHTML, DOMAIN } = SEO;
const D = JSON.parse(fs.readFileSync(path.join(__dirname, 'data.json'), 'utf8'));
const tpl = fs.readFileSync(path.join(__dirname, 'template.html'), 'utf8');
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const all = pages(D), today = new Date().toISOString().slice(0, 10);
const navList = all.filter(p => !p.noindex && !/\/(order|prices)\/$/.test(p.path) && !['/privacy-policy/', '/refund-policy/'].includes(p.path));
const nav = navList.map(p => `<a href="${p.path}">${esc(p.kind === 'home' ? 'Home' : p.h1)}</a>`).join('') + '<a href="/swift-brew">☕ Swift Brew</a>'; // standalone page (swift-brew/index.html)
const footer = all.filter(p => !p.noindex).map(p => `<a href="${p.path}">${esc(p.kind === 'home' ? 'Home' : p.h1)}</a>`).join('') + '<a href="/swift-brew">Swift Brew</a>';
/* Custom UV & 3D Prints: list the real Print Queen 3D collections and products (with their real prices) in the HTML and as Product/Offer data */
let PQ = null;
function loadCatalog() { try { PQ = JSON.parse(fs.readFileSync(path.join(__dirname, 'pq-catalog.json'), 'utf8')); } catch { /* optional */ } }
const PQ_PATH = '/custom-uv-3d-prints/';
function pqExtra() {
  if (!PQ) return '';
  const money = v => '$' + Number(v).toFixed(2);
  return `<section class="dept-block"><h2>Shop the collections</h2><ul class="dept-list">${PQ.collections.map(c => `<li><a href="${PQ_PATH}?collection=${encodeURIComponent(c.id)}">${esc(c.name)}</a> — ${esc(c.description)}</li>`).join('')}</ul></section>
<section class="dept-block"><h2>Products available online</h2><ul class="dept-list">${PQ.products.map(p => `<li><a href="${PQ_PATH}?product=${encodeURIComponent(p.id)}">${esc(p.name)}</a>${p.price ? ` — from ${money(p.price)}` : ''}${p.subtitle ? ` · ${esc(p.subtitle)}` : ''}</li>`).join('')}</ul></section>`;
}
function pqLd() {
  if (!PQ) return null;
  return { '@type': 'ItemList', name: 'Custom UV & 3D Prints', itemListElement: PQ.products.filter(p => Number(p.price) > 0).map((p, i) => ({ '@type': 'ListItem', position: i + 1,
    item: { '@type': 'Product', name: p.name, description: String(p.seo_description || p.description || '').slice(0, 300), url: DOMAIN + PQ_PATH + '?product=' + encodeURIComponent(p.id),
      ...(p.images && p.images[0] ? { image: p.images[0] } : {}), brand: { '@type': 'Brand', name: 'Print Queen 3D' },
      offers: { '@type': 'Offer', price: Number(p.price).toFixed(2), priceCurrency: 'USD', url: DOMAIN + PQ_PATH + '?product=' + encodeURIComponent(p.id) } } })) }; // made to order: no stock status is claimed
}
const ld = p => { const g = jsonLd(D, p); if (p.path === PQ_PATH) { const x = pqLd(); if (x) g['@graph'].push(x); } return g; };
const render = p => tpl.replace(/\{\{(\w+)\}\}/g, (_, k) => ({
  title: esc(p.title), desc: esc(p.desc), h1: esc(p.h1), robots: p.noindex ? 'noindex,nofollow' : 'index,follow', url: DOMAIN + p.path, nav, footer,
  content: staticHTML(D, p).replace('<div id="inquire"', p.path === PQ_PATH ? pqExtra() + '<div id="inquire"' : '<div id="inquire"'),
  jsonld: JSON.stringify(ld(p)).replace(/</g, '\\u003c'), address: esc(D.site.address), phone: esc(D.site.phone), tel: D.site.phone.replace(/[^\d+]/g, '')
}[k] ?? ''));
function build() {
loadCatalog();
const seen = new Set();
for (const p of all) {
  if (seen.has(p.path)) throw new Error('Duplicate page path ' + p.path);
  seen.add(p.path);
  const dir = path.join(__dirname, p.path);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), render(p));
}
/* Tree lot closed (trees.enabled = false): old tree links and bookmarks go to Seasonal Items. Turning it back on rebuilds the real pages. */
if (!D.trees.enabled) for (const p of ['/christmas-trees/', '/christmas-trees/order/', '/christmas-trees/prices/']) {
  const dir = path.join(__dirname, p);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), `<!DOCTYPE html>\n<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Seasonal Items | Wayne's Fashion</title><meta name="robots" content="noindex,follow"><link rel="canonical" href="${DOMAIN}/seasonal/"><meta http-equiv="refresh" content="0; url=/seasonal/"></head><body><p>The tree lot is closed for the season. <a href="/seasonal/">See Seasonal Items</a>.</p></body></html>\n`);
}
fs.writeFileSync(path.join(__dirname, '404.html'), render({ path: '/', title: "Page not found | Wayne's Fashion", desc: '', h1: 'Page not found', noindex: true }));
const urls = [...all.filter(p => !p.noindex).map(p => p.path), '/swift-brew'];
fs.writeFileSync(path.join(__dirname, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(p => `  <url><loc>${DOMAIN}${p}</loc><lastmod>${today}</lastmod></url>`).join('\n')}\n</urlset>\n`);
fs.writeFileSync(path.join(__dirname, 'robots.txt'), `User-agent: *\nAllow: /\nDisallow: /admin/\nDisallow: /delivery/\nDisallow: /api/\nDisallow: /cart/\nDisallow: /checkout/\nDisallow: /order/\n\nSitemap: ${DOMAIN}/sitemap.xml\n`);
console.log('Built', all.length, 'pages');
}

/* On Vercel, refresh the saved copy of Print Queen 3D's catalog (used if printqueen3d.com is slow) BEFORE building the pages,
   so products removed there are not listed here. Never fails the build. */
async function refreshCatalog() {
  if (!process.env.VERCEL && !process.env.PQ_REFRESH) return;
  try {
    const data = await require('./api/_lib/pq').loadLive();
    data.source = 'snapshot';
    fs.writeFileSync(path.join(__dirname, 'pq-catalog.json'), JSON.stringify(data));
    console.log('pq-catalog.json refreshed:', data.products.length, 'products');
  } catch (e) { console.warn('pq-catalog.json kept as is:', e.message); }
}
refreshCatalog().then(build).catch(e => { console.error(e); process.exit(1); });
