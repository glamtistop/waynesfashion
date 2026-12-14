#!/usr/bin/env node
/* Local preview server that mimics Vercel: static files from the repo root + /api/* serverless functions.
   Usage: DATABASE_URL=postgres://... ADMIN_PASSWORD=... node scripts/dev-server.js [port]  (not used in production) */
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const PORT = +process.argv[2] || 3000;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.pdf': 'application/pdf', '.xml': 'application/xml', '.txt': 'text/plain' };
const vercel = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));

http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://localhost');
  let p = decodeURIComponent(u.pathname);
  const redir = (vercel.redirects || []).find(r => r.source === p);
  if (redir) { res.writeHead(redir.permanent ? 308 : 307, { Location: redir.destination }); return res.end(); }
  if (p.startsWith('/api/')) {
    const file = path.join(ROOT, p.replace(/\/$/, '') + '.js');
    if (!file.startsWith(path.join(ROOT, 'api')) || p.includes('/_') || !fs.existsSync(file)) { res.writeHead(404); return res.end('Not found'); }
    const chunks = []; for await (const c of req) chunks.push(c);
    const raw = Buffer.concat(chunks).toString();
    if (/json/.test(req.headers['content-type'] || '') && raw) { try { req.body = JSON.parse(raw); } catch { res.writeHead(400); return res.end('bad json'); } }
    else req.body = raw;
    try { await require(file)(req, res); } catch (e) { console.error(e); if (!res.headersSent) { res.writeHead(500); res.end('error'); } }
    return;
  }
  let f = path.join(ROOT, p);
  if (!f.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) {
    if (!p.endsWith('/')) { res.writeHead(308, { Location: p + '/' + u.search }); return res.end(); }
    f = path.join(f, 'index.html');
  }
  if (!fs.existsSync(f)) { res.writeHead(404, { 'Content-Type': TYPES['.html'] }); return res.end(fs.readFileSync(path.join(ROOT, '404.html'))); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
}).listen(PORT, () => console.log('Preview on http://localhost:' + PORT));
