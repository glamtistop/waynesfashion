#!/usr/bin/env node
/* Refreshes pq-catalog.json, the fallback copy of Print Queen 3D's catalog used if printqueen3d.com can't be reached.
   The live page always reads /api/pq/catalog first, so this only needs running now and then.
     node scripts/pq-snapshot.js              (fetches printqueen3d.com)
     node scripts/pq-snapshot.js --from DIR   (uses saved products.json, collections.json, site-config.json, extras.json) */
const fs = require('fs'), path = require('path');
const { loadLive, normalize } = require('../api/_lib/pq');

(async () => {
  const i = process.argv.indexOf('--from');
  let data;
  if (i > 0) {
    const dir = process.argv[i + 1], read = f => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    const extras = read('extras.json');
    data = normalize({ products: read('products.json'), collections: read('collections.json'), siteConfig: read('site-config.json'),
      pickup: extras.pickup, shipping: extras.shipping, promotions: extras.promotions });
  } else data = await loadLive();
  data.source = 'snapshot';
  fs.writeFileSync(path.join(__dirname, '..', 'pq-catalog.json'), JSON.stringify(data));
  console.log(`pq-catalog.json: ${data.products.length} products, ${data.collections.length} collections`);
})().catch(e => { console.error(e.message); process.exit(1); });
