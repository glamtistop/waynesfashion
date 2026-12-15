/* Website inquiries: validation, storage, email notifications with retry, and admin queries.
   Every inquiry is saved to Postgres BEFORE any email is attempted, so a failed email never loses it. */
const crypto = require('crypto');
const { query, tx } = require('./db');
const { config } = require('./config');
const mail = require('./email');

const KINDS = { availability: 'Availability inquiry', 'special-order': 'Special order request', quote: 'Custom quote request', general: 'General message' };
const STATUSES = ['new', 'in_progress', 'responded', 'closed', 'spam'];
const PRINT_DEPTS = /screen printing|uv printing|3d printing|custom uv|print/i;
const MAX_ATTEMPTS = 6;
const FILE_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/heic': 'heic', 'application/pdf': 'pdf' };
const MAX_FILE = 3 * 1024 * 1024, MAX_FILES_TOTAL = 3.6 * 1024 * 1024;

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clean = (v, max = 200) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, max);
const SITE = 'https://waynesfashion.com';

function newRef() {
  const d = new Date(), p = n => String(n).padStart(2, '0');
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase().slice(0, 5);
  return `WF-${String(d.getUTCFullYear()).slice(2)}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}-${rand}`;
}

/* -> {errors} or {value, files} */
function validate(b) {
  const errors = [];
  const v = {
    kind: KINDS[b.kind] ? b.kind : 'availability',
    name: clean(b.name, 100), email: clean(b.email, 160).toLowerCase(), phone: clean(b.phone, 40),
    category: clean(b.category, 100), item: clean(b.item, 300), brand: clean(b.brand, 120), size_color: clean(b.sizeColor, 160),
    quantity: null, needed_by: clean(b.neededBy, 20), budget: clean(b.budget, 80),
    message: clean(b.message, 4000), customization: clean(b.customization, 2000),
    delivery_pref: clean(b.deliveryPref, 60), reach_by: clean(b.reachBy, 20), use_type: clean(b.useType, 30),
    source_page: clean(b.sourcePage, 300), source_title: clean(b.sourceTitle, 200), idempotency_key: clean(b.idempotencyKey, 80) || null
  };
  if (!v.name) errors.push('your name');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.email)) errors.push('a valid email address');
  if (v.phone && v.phone.replace(/\D/g, '').length < 7) errors.push('a valid phone number (or leave it blank)');
  if (v.kind !== 'general' && !v.item) errors.push('the item or service you want');
  if (!v.message && !v.item) errors.push('a message');
  if (b.quantity !== undefined && b.quantity !== '' && b.quantity !== null) {
    const q = Math.floor(Number(b.quantity));
    if (!Number.isFinite(q) || q < 1 || q > 100000) errors.push('a quantity between 1 and 100,000'); else v.quantity = q;
  }
  if (v.needed_by && !/^\d{4}-\d{2}-\d{2}$/.test(v.needed_by)) v.needed_by = '';
  if (v.source_page && !/^\/[\w\-./?=&%#+]*$/.test(v.source_page)) v.source_page = '';
  const files = [];
  let total = 0;
  for (const f of (Array.isArray(b.files) ? b.files : []).slice(0, 3)) {
    const m = /^data:([\w/+.-]+);base64,([A-Za-z0-9+/=\s]+)$/.exec(String(f && f.data || ''));
    if (!m || !FILE_TYPES[m[1]]) { errors.push('artwork as JPG, PNG, WebP, GIF, HEIC or PDF'); break; }
    const buf = Buffer.from(m[2], 'base64');
    if (buf.length > MAX_FILE) { errors.push('each file under 3 MB'); break; }
    total += buf.length;
    const base = clean(f.name, 80).replace(/[^\w .()-]/g, '_').replace(/\.[^.]*$/, '') || 'artwork';
    files.push({ filename: base + '.' + FILE_TYPES[m[1]], mime: m[1], data: buf });
  }
  if (total > MAX_FILES_TOTAL) errors.push('files under 3.5 MB in total');
  return errors.length ? { errors } : { value: v, files };
}

async function create(b, meta = {}) {
  const r = validate(b);
  if (r.errors) return { errors: r.errors };
  const v = r.value;
  if (v.idempotency_key) {
    const dup = await query('SELECT ref FROM wf_inquiries WHERE idempotency_key = $1', [v.idempotency_key]);
    if (dup.rows.length) return { ref: dup.rows[0].ref, duplicate: true };
  }
  const row = await tx(async c => {
    let ins;
    for (let i = 0; i < 5; i++) {
      try {
        ins = await c.query(`INSERT INTO wf_inquiries (ref, kind, name, email, phone, category, item, brand, size_color, quantity, needed_by, budget, message,
          customization, delivery_pref, reach_by, use_type, source_page, source_title, user_agent, ip_hash, idempotency_key)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22) RETURNING *`,
          [newRef(), v.kind, v.name, v.email, v.phone || null, v.category || null, v.item || null, v.brand || null, v.size_color || null, v.quantity,
            v.needed_by || null, v.budget || null, v.message || null, v.customization || null, v.delivery_pref || null, v.reach_by || null, v.use_type || null,
            v.source_page || null, v.source_title || null, clean(meta.userAgent, 300) || null, meta.ipHash || null, v.idempotency_key]);
        break;
      } catch (e) { if (e.code !== '23505' || /idempotency/.test(e.constraint || '')) throw e; }
    }
    const row = ins.rows[0];
    for (const f of r.files) await c.query('INSERT INTO wf_inquiry_files (inquiry_id, filename, mime, size, data) VALUES ($1,$2,$3,$4,$5)', [row.id, f.filename, f.mime, f.data.length, f.data]);
    row.files = r.files;
    return row;
  });
  // notifications run after the inquiry is safely stored
  const notified = await notifyAdmin(row).catch(e => { console.error('[inquiry] notify error', e.message); return 'failed'; });
  const cust = await notifyCustomer(row).catch(() => 'failed');
  return { ref: row.ref, emailed: notified === 'sent', customerEmailed: cust === 'sent' };
}

/* ---------- emails ---------- */
const kindLabel = k => KINDS[k] || 'Inquiry';
function recipients(row) {
  const c = config(), to = [...c.inquiryNotify];
  if (PRINT_DEPTS.test(row.category || '')) // printing jobs also go to Print Queen 3D
    for (const q of c.quoteNotify) if (!to.some(x => x.toLowerCase() === q.toLowerCase())) to.push(q);
  return to;
}
const fields = r => [
  ['Reference #', r.ref], ['Type', kindLabel(r.kind)], ['Department', r.category], ['Item / service', r.item], ['Brand preference', r.brand],
  ['Size / color', r.size_color], ['Quantity', r.quantity], ['Needed by', r.needed_by], ['Budget', r.budget], ['Customization', r.customization],
  ['Message', r.message], ['Pickup / delivery', r.delivery_pref], ['Name', r.name], ['Email', r.email], ['Phone', r.phone], ['Best way to reach', r.reach_by],
  ['Use', r.use_type], ['Sent from page', r.source_page ? SITE + r.source_page : ''], ['Submitted', new Date(r.created_at).toLocaleString('en-US', { timeZone: 'America/Los_Angeles' }) + ' (Pacific)']
].filter(([, v]) => v !== null && v !== undefined && v !== '');

function card(title, intro, rows, footer) {
  return `<!DOCTYPE html><html><body style="margin:0;background:#f3f3f3;font-family:Arial,Helvetica,sans-serif;color:#222">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:16px 8px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#fff;border-radius:12px;overflow:hidden;border:2px solid #d4a017">
<tr><td style="background:#111;padding:14px 18px" align="center"><img src="${SITE}/images/logo/waynes-fashion-logo.png" width="200" alt="Wayne's Fashion" style="display:block;max-width:100%;height:auto;border:0"></td></tr>
<tr><td style="padding:18px 20px 6px"><div style="font-size:20px;font-weight:bold;color:#b71c1c">${esc(title)}</div>${intro ? `<p style="font-size:15px;line-height:1.5;margin:8px 0 0">${intro}</p>` : ''}</td></tr>
<tr><td style="padding:8px 20px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #eee;border-radius:8px">
${rows.map(([k, v]) => `<tr><td style="padding:7px 10px;color:#666;font-size:13px;vertical-align:top;white-space:nowrap">${esc(k)}</td><td style="padding:7px 10px;font-size:15px;white-space:pre-wrap">${esc(v)}</td></tr>`).join('')}
</table></td></tr>
<tr><td style="padding:10px 20px 18px;font-size:13px;color:#666;line-height:1.5">${footer}</td></tr>
</table></td></tr></table></body></html>`;
}
function adminMessage(row) {
  const subject = `New ${kindLabel(row.kind).toLowerCase()} ${row.ref} — ${row.item || row.category || 'message'} — ${row.name}`;
  const rows = fields(row);
  const files = row.files || [];
  return {
    subject: subject.slice(0, 180), from: config().inquiryFrom, replyTo: row.email,
    html: card(kindLabel(row.kind), `Reply to this email to answer <b>${esc(row.name)}</b> directly.${files.length ? ` ${files.length} file(s) attached.` : ''}`, rows,
      `<a href="${SITE}/admin/inquiries/" style="display:inline-block;background:#b71c1c;color:#fff;text-decoration:none;font-weight:bold;padding:10px 18px;border-radius:24px">Open inquiries dashboard</a><br><br>Internal notification — contains customer contact information.`),
    text: `${kindLabel(row.kind)}\n\n${rows.map(([k, v]) => `${k}: ${v}`).join('\n')}\n\nDashboard: ${SITE}/admin/inquiries/`,
    attachments: files.map(f => ({ filename: f.filename, content: Buffer.isBuffer(f.data) ? f.data.toString('base64') : f.data }))
  };
}
function customerMessage(row) {
  const s = row.kind === 'quote' ? 'quote request' : row.kind === 'general' ? 'message' : 'request';
  const rows = fields(row).filter(([k]) => !['Sent from page', 'Use'].includes(k));
  return {
    subject: `We received your ${s} — ${row.ref} | Wayne's Fashion`, from: config().inquiryFrom, replyTo: config().inquiryNotify[0],
    html: card(`Thanks, ${row.name.split(' ')[0]}! We got your ${s}.`, `Your reference number is <b>${esc(row.ref)}</b>. We'll reply with price and availability${row.kind === 'quote' ? ' or your quote' : ''} as soon as we can. If we don't have an item, Wayne will do his best to get it for you.`, rows,
      `Wayne's Fashion • 2308 N Lincoln Ave, Altadena, CA 91001 • <a href="tel:6263609820">626-360-9820</a><br>You're receiving this because you sent a request at waynesfashion.com. Reply to this email with any questions.`),
    text: `Thanks! We received your ${s}. Reference: ${row.ref}\n\n${rows.map(([k, v]) => `${k}: ${v}`).join('\n')}\n\nWayne's Fashion • 2308 N Lincoln Ave, Altadena, CA 91001 • 626-360-9820`
  };
}
async function logEmail(row, kind, to, subject, out, attempt) {
  await query('INSERT INTO wf_email_log (inquiry_id, kind, recipients, subject, status, error, attempt) VALUES ($1,$2,$3,$4,$5,$6,$7)',
    [row.id, kind, to.join(', '), subject, out.status, out.error || null, attempt]).catch(() => {});
}
async function notifyAdmin(row) {
  if (!row.files) row.files = (await query('SELECT filename, mime, data FROM wf_inquiry_files WHERE inquiry_id = $1 ORDER BY id', [row.id])).rows;
  const to = recipients(row), msg = adminMessage(row), attempt = (row.notify_attempts || 0) + 1;
  let out = await mail.send(to, msg);
  if (out.status === 'failed' && msg.attachments.length) { // attachment problems must not block the alert — retry once without them
    const again = await mail.send(to, { ...msg, attachments: [], text: msg.text + '\n\n(Attachments could not be emailed — download them from the dashboard.)' });
    if (again.status === 'sent') out = again;
  }
  await logEmail(row, 'admin', to, msg.subject, out, attempt);
  const st = out.status === 'sent' ? 'sent' : out.status === 'not_configured' ? 'not_configured' : 'failed';
  const next = st === 'sent' || attempt >= MAX_ATTEMPTS ? null : new Date(Date.now() + Math.min(2 ** attempt, 240) * 60e3);
  await query('UPDATE wf_inquiries SET notify_status = $2, notify_attempts = $3, notify_next_at = $4, notify_last_error = $5 WHERE id = $1',
    [row.id, st, attempt, next, out.status === 'sent' ? null : (out.error || out.status)]);
  return st;
}
async function notifyCustomer(row) {
  const msg = customerMessage(row), out = await mail.send([row.email], msg);
  await logEmail(row, 'customer', [row.email], msg.subject, out, 1);
  await query('UPDATE wf_inquiries SET customer_email_status = $2 WHERE id = $1', [row.id, out.status]);
  return out.status;
}
/* retry failed / pending admin notifications (called by cron, by the dashboard and after new submissions) */
async function retryPending({ force = false, id = null, limit = 10 } = {}) {
  const r = await query(`SELECT * FROM wf_inquiries WHERE notify_status <> 'sent' AND status <> 'spam'
    ${id ? 'AND id = $1' : `AND notify_attempts < ${MAX_ATTEMPTS} ${force ? '' : 'AND (notify_next_at IS NULL OR notify_next_at <= now())'}`}
    ORDER BY id LIMIT ${id ? 1 : Math.min(limit, 25)}`, id ? [id] : []);
  const results = [];
  for (const row of r.rows) results.push({ ref: row.ref, status: await notifyAdmin(row).catch(() => 'failed') });
  return { retried: results.length, sent: results.filter(x => x.status === 'sent').length, results };
}

/* ---------- admin ---------- */
async function stats() {
  const r = await query(`SELECT count(*) FILTER (WHERE NOT is_read AND status <> 'spam')::int AS unread,
    count(*) FILTER (WHERE status = 'new')::int AS new,
    count(*) FILTER (WHERE notify_status IN ('failed','not_configured'))::int AS failed,
    count(*) FILTER (WHERE kind = 'quote')::int AS quotes, count(*)::int AS total FROM wf_inquiries`);
  return r.rows[0];
}
async function list({ status, kind, q, unread, page = 1 } = {}) {
  const where = [], p = [];
  if (status && STATUSES.includes(status)) { p.push(status); where.push(`status = $${p.length}`); } else where.push(`status <> 'spam'`);
  if (kind && KINDS[kind]) { p.push(kind); where.push(`kind = $${p.length}`); }
  if (unread) where.push('NOT is_read');
  if (q) { p.push('%' + String(q).slice(0, 80).replace(/[%_\\]/g, m => '\\' + m) + '%'); where.push(`(ref ILIKE $${p.length} OR name ILIKE $${p.length} OR email ILIKE $${p.length} OR phone ILIKE $${p.length} OR item ILIKE $${p.length} OR category ILIKE $${p.length} OR message ILIKE $${p.length})`); }
  const off = (Math.max(1, +page || 1) - 1) * 100;
  const rows = (await query(`SELECT i.id, ref, created_at, kind, status, is_read, name, email, phone, category, item, quantity, notify_status, notify_attempts, customer_email_status,
    (SELECT count(*)::int FROM wf_inquiry_files f WHERE f.inquiry_id = i.id) AS files
    FROM wf_inquiries i WHERE ${where.join(' AND ')} ORDER BY created_at DESC LIMIT 100 OFFSET ${off}`, p)).rows;
  return { rows, stats: await stats() };
}
async function get(id) {
  const r = await query('SELECT * FROM wf_inquiries WHERE id = $1', [id]);
  if (!r.rows.length) throw Object.assign(new Error('Inquiry not found.'), { status: 404 });
  const row = r.rows[0];
  delete row.ip_hash; delete row.idempotency_key;
  row.files = (await query('SELECT id, filename, mime, size FROM wf_inquiry_files WHERE inquiry_id = $1 ORDER BY id', [id])).rows;
  row.emails = (await query('SELECT created_at, kind, recipients, subject, status, error, attempt FROM wf_email_log WHERE inquiry_id = $1 ORDER BY id DESC', [id])).rows;
  return row;
}
async function update(id, f) {
  const sets = [], p = [id];
  if (f.status !== undefined) { if (!STATUSES.includes(f.status)) throw Object.assign(new Error('Unknown status.'), { status: 400 }); p.push(f.status); sets.push(`status = $${p.length}`); }
  if (f.is_read !== undefined) { p.push(!!f.is_read); sets.push(`is_read = $${p.length}`); }
  if (f.admin_notes !== undefined) { p.push(clean(f.admin_notes, 4000)); sets.push(`admin_notes = $${p.length}`); }
  if (!sets.length) throw Object.assign(new Error('Nothing to update.'), { status: 400 });
  const r = await query(`UPDATE wf_inquiries SET ${sets.join(', ')}, updated_at = now() WHERE id = $1 RETURNING id`, p);
  if (!r.rows.length) throw Object.assign(new Error('Inquiry not found.'), { status: 404 });
  return { ok: true };
}
async function emailLog() {
  return { rows: (await query(`SELECT l.created_at, l.kind, l.recipients, l.subject, l.status, l.error, l.attempt, i.ref, i.id AS inquiry_id
    FROM wf_email_log l LEFT JOIN wf_inquiries i ON i.id = l.inquiry_id ORDER BY l.id DESC LIMIT 200`)).rows };
}
async function file(id) {
  const r = await query('SELECT filename, mime, data FROM wf_inquiry_files WHERE id = $1', [id]);
  if (!r.rows.length) throw Object.assign(new Error('File not found.'), { status: 404 });
  return r.rows[0];
}
async function exportCsv() {
  const r = await query(`SELECT ref, created_at, kind, status, name, email, phone, category, item, brand, size_color, quantity, needed_by, budget, message, customization, delivery_pref, reach_by, source_page, notify_status
    FROM wf_inquiries ORDER BY created_at DESC`);
  const cols = Object.keys(r.fields ? Object.fromEntries(r.fields.map(f => [f.name, 1])) : {});
  const cell = v => { let s = v instanceof Date ? v.toISOString() : String(v ?? ''); if (/^[=+\-@]/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return [cols.join(','), ...r.rows.map(row => cols.map(k => cell(row[k])).join(','))].join('\n');
}

module.exports = { validate, create, retryPending, stats, list, get, update, emailLog, file, exportCsv, KINDS, STATUSES, newRef, adminMessage, customerMessage };
