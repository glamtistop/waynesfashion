/* Page titles, descriptions, structured data and the shared department-page HTML.
   Used by the live site (browser) and by build.js (pre-rendered pages + sitemap), so search engines
   and customers see the same content. */
(function (root) {
  const DOMAIN = 'https://waynesfashion.com';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* how each department is bought */
  const MODES = {
    'in-store': { badge: 'Available In-Store', icon: '🏪', cta: 'Inquire About Availability', type: 'availability' },
    quote: { badge: 'Custom Order • Request a Quote', icon: '✂️', cta: 'Request a Quote', type: 'quote' },
    online: { badge: 'Available for Online Purchase', icon: '🛒', cta: 'Request a Quote', type: 'quote' },
    seasonal: { badge: 'Seasonal • Ask What\'s Available', icon: '🎁', cta: 'Ask About Seasonal Items', type: 'availability' }
  };
  const modeOf = c => MODES[c && c.mode] || (c && (c.quote || c.id === 'screen-printing') ? MODES.quote : MODES['in-store']);
  const askLine = D => (D.inquiry && D.inquiry.askLine) || "Don't see it? Ask Wayne — he'll do his best to get it for you.";
  const reqHref = (c, type) => `/request-an-item/?dept=${encodeURIComponent(c.title)}&type=${type || modeOf(c).type}`;
  const pathOf = c => '/' + c.id + '/';
  const shopCats = D => D.categories.filter(c => !/christmas-trees/.test(c.id));

  function pages(D) {
    const s = D.site, cats = shopCats(D), tr = D.trees.enabled; // tree lot in season?
    const list = [
      { path: '/', h1: s.name + ' — ' + s.slogan, kind: 'home',
        title: "Wayne's Fashion | Altadena Clothing, Screen Printing, Hats & " + (tr ? 'Christmas Trees' : 'Custom Prints'),
        desc: "Wayne's Fashion, 2308 N Lincoln Ave, Altadena — Levi's, Pro Club, sweat suits, 2-piece outfits, graphic tees, dresses, purses, perfume & cologne, hats, Bluetooth speakers, music USB drives, screen printing, UV & 3D printing and " + (tr ? 'Christmas trees' : 'seasonal items') + '. Since 1978.' },
      { path: '/shop/', h1: 'Everything We Offer', kind: 'shop',
        title: "Shop All Departments | Clothing, Custom Printing & More in Altadena | Wayne's Fashion",
        desc: "Every department at Wayne's Fashion in Altadena: clothing, sportswear, hats, socks, accessories, music and speakers, screen printing, UV and 3D printing, and seasonal " + (tr ? 'Christmas trees' : 'items') + '. Inquire or request a quote.' }
    ];
    if (tr) list.push(
      { path: '/christmas-trees/', h1: 'Christmas Tree Lot', kind: 'trees',
        title: "Christmas Trees in Altadena & Pasadena | Pickup & Local Delivery | Wayne's Fashion",
        desc: "Fresh-cut Christmas trees at Wayne's Fashion, 2308 N Lincoln Ave, Altadena: " + D.trees.types.map(t => t.name).join(', ') + ". Flocking, stands and water bowls. Order online for pickup or local delivery." },
      { path: '/christmas-trees/order/', h1: 'Order Your Christmas Tree', kind: 'trees',
        title: "Order a Christmas Tree Online | Altadena Pickup & Delivery | Wayne's Fashion",
        desc: 'Order a fresh Noble, Nordmann or Douglas fir online. Choose the height, stand, water bowl and flocking (white, pink, black or blue). Pickup in Altadena or local delivery.' },
      { path: '/christmas-trees/prices/', h1: 'Christmas Tree Price List', kind: 'trees',
        title: "Christmas Tree Prices | Noble, Nordmann & Douglas Fir | Wayne's Fashion",
        desc: "Christmas tree prices at Wayne's Fashion in Altadena: tabletop Noble firs, Noble, Nordmann and Douglas firs by height, stands, water bowls and flocking." });
    cats.forEach(c => list.push({ path: pathOf(c), h1: c.title, kind: 'category', cat: c.id,
      title: c.seoTitle || `${c.title} in Altadena, CA | Wayne's Fashion`,
      desc: (c.seoDescription || `${c.title} at Wayne's Fashion in Altadena, CA. ${c.description || ''}`).replace(/\s+/g, ' ').trim() }));
    list.push(
      { path: '/request-an-item/', h1: 'Request an Item or Quote', kind: 'request',
        title: "Request an Item, Special Order or Custom Quote | Wayne's Fashion Altadena",
        desc: "Can't find it? Ask Wayne's Fashion for any item, size, color or brand and we'll do our best to get it — or request a quote for screen printing, UV printing and 3D printing." },
      { path: '/contact/', h1: 'Contact Us', kind: 'contact',
        title: "Contact Wayne's Fashion | 2308 N Lincoln Ave, Altadena | " + s.phone,
        desc: `Visit or call Wayne's Fashion at ${s.address}. Phone ${s.phone}. Store hours, directions and a message form.` },
      { path: '/privacy-policy/', h1: 'Privacy Policy', title: "Privacy Policy | Wayne's Fashion", desc: "How Wayne's Fashion collects, uses and protects your information." },
      { path: '/refund-policy/', h1: 'Refund Policy', title: "Refund & Return Policy | Wayne's Fashion", desc: "Returns, exchanges and refunds for clothing and custom printed items at Wayne's Fashion." },
      { path: '/cart/', h1: 'Your Cart', title: "Your Cart | Wayne's Fashion", desc: '', noindex: true },
      { path: '/checkout/', h1: 'Checkout', title: "Checkout | Wayne's Fashion", desc: '', noindex: true },
      { path: '/order/', h1: 'Order Received', title: "Order Received | Wayne's Fashion", desc: '', noindex: true },
      { path: '/admin/', h1: 'Admin', title: "Admin | Wayne's Fashion", desc: '', noindex: true }
    );
    list.forEach(p => { if (p.desc.length > 300) p.desc = p.desc.slice(0, 297) + '…'; });
    return list;
  }

  function business(D) {
    const s = D.site, m = /^(.*?),\s*(.*?),\s*([A-Z]{2})\s*(\d{5})/.exec(s.address) || [];
    return {
      '@type': 'ClothingStore', '@id': DOMAIN + '/#store', name: s.name, slogan: s.slogan, url: DOMAIN + '/',
      logo: DOMAIN + '/images/logo/waynes-fashion-logo.png', image: DOMAIN + '/images/logo/waynes-fashion-logo.png',
      telephone: '+1-' + s.phone, email: s.email, foundingDate: '1978',
      address: { '@type': 'PostalAddress', streetAddress: m[1] || s.address, addressLocality: m[2] || 'Altadena', addressRegion: m[3] || 'CA', postalCode: m[4] || '91001', addressCountry: 'US' },
      geo: { '@type': 'GeoCoordinates', latitude: 34.185433, longitude: -118.159631 },
      areaServed: ['Altadena', 'Pasadena', 'Los Angeles'].map(n => ({ '@type': 'City', name: n })),
      openingHoursSpecification: [{ '@type': 'OpeningHoursSpecification', dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], opens: '10:30', closes: '17:00', validFrom: '2026-12-26' }],
      paymentAccepted: D.payments.map(p => p.name).join(', '),
      hasOfferCatalog: { '@type': 'OfferCatalog', name: 'Departments', itemListElement: shopCats(D).map(c => ({ '@type': 'OfferCatalog', name: c.title, url: DOMAIN + pathOf(c) })) }
    };
  }
  const crumbs = items => ({ '@type': 'BreadcrumbList', itemListElement: items.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: DOMAIN + path })) });
  const faqLd = faq => faq && faq.length ? { '@type': 'FAQPage', mainEntity: faq.map(f => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) } : null;

  /* page = an entry from pages(); returns a JSON-LD @graph (no prices, ratings or stock are ever invented) */
  function jsonLd(D, page) {
    const g = [business(D)];
    if (page && page.kind === 'category') {
      const c = D.categories.find(x => x.id === page.cat);
      g.push(crumbs([['Home', '/'], ['Shop', '/shop/'], [c.title, pathOf(c)]]));
      if (c.mode === 'quote') g.push({ '@type': 'Service', name: c.title, serviceType: c.title, description: c.description, url: DOMAIN + pathOf(c),
        provider: { '@id': DOMAIN + '/#store' }, areaServed: ['Altadena', 'Pasadena', 'Los Angeles'] });
      else g.push({ '@type': 'CollectionPage', name: page.title, description: page.desc, url: DOMAIN + pathOf(c), about: c.title, isPartOf: { '@id': DOMAIN + '/#website' } });
      const f = faqLd(c.faq); if (f) g.push(f);
    } else if (page && page.path !== '/') {
      g.push(crumbs([['Home', '/'], ...(page.path.startsWith('/christmas-trees/') && page.path !== '/christmas-trees/' ? [['Christmas Trees', '/christmas-trees/']] : []), [page.h1, page.path]]));
    } else g.push({ '@type': 'WebSite', '@id': DOMAIN + '/#website', name: D.site.name, url: DOMAIN + '/' });
    return { '@context': 'https://schema.org', '@graph': g };
  }

  /* ---------- shared HTML (same markup pre-rendered and in the browser) ---------- */
  function badge(c) { const m = modeOf(c); return `<span class="mode-badge mode-${esc(c.mode || 'in-store')}">${m.icon} ${esc(m.badge)}</span>`; }
  function ctas(c, D) {
    const m = modeOf(c), b = [];
    if (c.mode === 'seasonal' && D.trees.enabled) b.push(`<a class="btn gold" href="/christmas-trees/order/">🎄 Order a Christmas Tree</a>`);
    if (['uv-printing', '3d-printing'].includes(c.id)) b.push(`<a class="btn gold" href="/custom-uv-3d-prints/">🛒 Shop Ready-Made Designs</a>`);
    b.push(`<a class="btn" href="${reqHref(c)}" data-inquire="${esc(c.id)}">${esc(m.cta)}</a>`);
    b.push(`<a class="btn ghost" href="tel:${String(D.site.phone).replace(/[^\d+]/g, '')}">📞 Call ${esc(D.site.phone)}</a>`);
    return `<div class="dept-cta">${b.join('')}</div>`;
  }
  function block(b) {
    return `<section class="dept-block">${b.h ? `<h2>${esc(b.h)}</h2>` : ''}${b.p ? `<p>${esc(b.p)}</p>` : ''}${b.items && b.items.length ? `<ul class="dept-list">${b.items.map(i => `<li>${esc(i)}</li>`).join('')}</ul>` : ''}</section>`;
  }
  function categoryHTML(c, D) {
    const rel = (c.related || []).map(id => D.categories.find(x => x.id === id)).filter(Boolean);
    return `<article class="dept" style="--c:${esc(c.color || '#d32f2f')}">
  <nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> › <a href="/shop/">Shop</a> › <span>${esc(c.title)}</span></nav>
  <header class="dept-head"><span class="dept-icon" aria-hidden="true">${esc(c.icon || '🛍️')}</span>
    <div><h1>${esc(c.title)}</h1>${c.subtitle ? `<p class="dept-sub">${esc(c.subtitle)}</p>` : ''}${badge(c)}</div></header>
  <p class="dept-lead">${esc(c.description)}</p>
  ${ctas(c, D)}
  <div class="dept-body">${(c.blocks || []).map(block).join('')}</div>
  ${c.faq && c.faq.length ? `<section class="dept-block dept-faq"><h2>Questions</h2>${c.faq.map(f => `<details><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('')}</section>` : ''}
  <aside class="ask-card"><h2>Can't find what you're looking for?</h2><p>${esc(askLine(D))}</p>
    <a class="btn" href="/request-an-item/?dept=${encodeURIComponent(c.title)}&type=special-order" data-inquire="${esc(c.id)}" data-type="special-order">Request a Special Order</a></aside>
  <div id="inquire" class="inq-slot"></div>
  ${rel.length ? `<section class="dept-block"><h2>Related departments</h2><div class="rel">${rel.map(r => `<a href="${pathOf(r)}">${esc(r.icon || '')} ${esc(r.title)}</a>`).join('')}</div></section>` : ''}
  <p class="dept-visit">📍 ${esc(D.site.address)} • ${esc(D.site.hours || '')}</p>
</article>`;
  }
  function deptCard(c) {
    const m = modeOf(c);
    return `<article class="dcard" style="--c:${esc(c.color || '#d32f2f')}">
    <a class="dcard-link" href="${pathOf(c)}"><span class="dcard-icon" aria-hidden="true">${esc(c.icon || '🛍️')}</span><h2>${esc(c.title)}</h2></a>
    ${c.subtitle ? `<p class="dcard-sub">${esc(c.subtitle)}</p>` : ''}
    <p class="dcard-desc">${esc(c.description)}</p>
    ${badge(c)}
    <div class="dcard-btns"><a class="btn small gold" href="${pathOf(c)}">View ${esc(c.title)}</a><a class="btn small ghost" href="${reqHref(c)}" data-inquire="${esc(c.id)}">${esc(m.cta)}</a></div>
  </article>`;
  }
  function shopHTML(D) {
    const I = D.inquiry || {}, cats = shopCats(D);
    const groups = [
      ['In the Store', 'Clothing, essentials and gear at 2308 N Lincoln Ave. Inquire about availability, sizes and colors.', cats.filter(c => (c.mode || 'in-store') === 'in-store')],
      ['Custom Orders', 'Made to order for you, your team, business or event. Send your design for a free quote.', cats.filter(c => c.mode === 'quote')],
      ['Order Online', 'Ready-made custom prints with prices, plus ' + (D.trees.enabled ? 'Christmas trees and ' : '') + 'seasonal items.', cats.filter(c => c.mode === 'online' || c.mode === 'seasonal')]
    ];
    return `<div class="shop-head"><p class="xm-kicker">Shop ${esc(D.site.name)}</p><h1>${esc(I.shopTitle || 'Everything We Offer')}</h1>
    <p>${esc(I.shopIntro || '')}</p>${D.site.heroText ? `<p class="note">${esc(D.site.heroText)}</p>` : ''}<a class="btn" href="/request-an-item/?type=special-order">Request an Item</a></div>
    ${groups.filter(g => g[2].length).map(([h, p, list]) => `<section class="shop-group"><h2 class="shop-group-h">${esc(h)}</h2><p class="note">${esc(p)}</p><div class="dgrid">${list.map(deptCard).join('')}</div></section>`).join('')}`;
  }
  function homeDepts(D) {
    return `<section class="home-depts"><h2>Shop by Department</h2><p class="note">${esc(askLine(D))}</p><div class="dgrid">${shopCats(D).map(deptCard).join('')}</div></section>`;
  }
  /* pre-rendered <main> content for build.js */
  function staticHTML(D, page) {
    if (page.kind === 'category') return categoryHTML(D.categories.find(c => c.id === page.cat), D);
    if (page.kind === 'shop') return shopHTML(D);
    if (page.kind === 'home') return `<h1>${esc(page.h1)}</h1><p>${esc(D.site.slogan)} — ${esc(D.site.tagline)}</p><p>${D.trees.enabled ? '<a href="/christmas-trees/">Order a Christmas Tree</a> · ' : ''}<a href="/shop/">Shop All Departments</a></p>`;
    if (page.kind === 'trees') return `<h1>${esc(page.h1)}</h1><p>${esc(page.desc)}</p><p>${esc(D.trees.intro || '')}</p>` +
      (D.trees.types || []).map(t => `<h2>${esc(t.name)}</h2><p>${esc(t.description)}</p>`).join('');
    return `<h1>${esc(page.h1)}</h1><p>${esc(page.desc)}</p>`;
  }

  const api = { DOMAIN, pages, jsonLd, categoryHTML, shopHTML, homeDepts, staticHTML, modeOf, MODES, shopCats };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.WF_SEO = api;
})(typeof window !== 'undefined' ? window : globalThis);
