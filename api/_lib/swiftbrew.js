/* Swift Brew event inquiries (waynesfashion.com/swift-brew): validation, storage, email notifications with retry, admin queries.
   Every inquiry is saved to Postgres BEFORE any email is attempted, so a failed email never loses it. */
const crypto = require('crypto');
const { query } = require('./db');
const { config } = require('./config');
const mail = require('./email');

const BRAND = {
  name: 'Swift Brew', tagline: 'Fuel Fast. Brew Smart.', contact: 'Nile Nelson', phone: '(626) 537-0765', tel: '+16265370765',
  page: 'https://waynesfashion.com/swift-brew', instagram: 'https://www.instagram.com/swiftbrewco/', tiktok: 'https://www.tiktok.com/@swiftbrewco'
};
const EVENT_TYPES = ['Private celebration', 'Birthday party', 'Wedding or bridal shower', 'Corporate event', 'Community gathering', 'School or university event',
  'Grand opening', 'Vendor market', 'Brand activation', 'Festival or pop-up', 'Employee appreciation event', 'Other'];
const BEVERAGES = ['Coffee', 'Lattes', 'Matcha', 'Multiple Options', 'Undecided'];
const SETTINGS = ['Indoor', 'Outdoor', 'Both / not sure yet'];
const CONTACT = ['Phone call', 'Text message', 'Email'];
const STATUSES = ['new', 'contacted', 'quote_sent', 'awaiting_confirmation', 'booked', 'completed', 'declined'];
const STATUS_LABELS = { new: 'New', contacted: 'Contacted', quote_sent: 'Quote Sent', awaiting_confirmation: 'Awaiting Confirmation', booked: 'Booked', completed: 'Completed', declined: 'Declined' };
const COMM_METHODS = ['Phone call', 'Text message', 'Email', 'In person', 'Instagram / TikTok DM', 'Other'];
const DEFAULT_NOTIFY = 'nelsonnile@gmail.com';
const MAX_ATTEMPTS = 6;
const EMAIL_RE = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]{2,}$/;

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clean = (v, max = 200) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, max);
const err = (status, message) => Object.assign(new Error(message), { status });
const pick = (v, list) => list.find(x => x.toLowerCase() === String(v ?? '').trim().toLowerCase()) || '';
const todayPacific = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' }); // YYYY-MM-DD
const validDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(new Date(s + 'T12:00:00Z')) && new Date(s + 'T12:00:00Z').toISOString().slice(0, 10) === s;
const validTime = s => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
const fmtDate = d => { if (!d) return ''; const s = d instanceof Date ? d.toISOString().slice(0, 10) : String(d).slice(0, 10); return new Date(s + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }); };
const fmtTime = t => { if (!validTime(t || '')) return t || ''; let [h, m] = t.split(':').map(Number); const ap = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12; return `${h}:${String(m).padStart(2, '0')} ${ap}`; };
const isoDate = d => d ? (d instanceof Date ? d.toISOString().slice(0, 10) : String(d).slice(0, 10)) : '';

function newRef() {
  const d = new Date(), p = n => String(n).padStart(2, '0');
  return `SB-${String(d.getUTCFullYear()).slice(2)}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}-${crypto.randomBytes(3).toString('hex').toUpperCase().slice(0, 5)}`;
}

/* -> {errors:[...]} or {value} */
function validate(b) {
  const errors = [];
  const bev = (Array.isArray(b.beverages) ? b.beverages : String(b.beverages || '').split(',')).map(x => pick(x, BEVERAGES)).filter(Boolean);
  const v = {
    name: clean(b.name, 100), organization: clean(b.organization, 150), email: clean(b.email, 160).toLowerCase(), phone: clean(b.phone, 40),
    event_type: pick(b.eventType, EVENT_TYPES), event_date: clean(b.eventDate, 10), alt_date: clean(b.altDate, 10),
    start_time: clean(b.startTime, 5), end_time: clean(b.endTime, 5), location: clean(b.location, 300),
    guests: null, beverages: [...new Set(bev)].join(', '), budget: clean(b.budget, 80), setting: pick(b.setting, SETTINGS),
    details: clean(b.details, 4000), contact_method: pick(b.contactMethod, CONTACT),
    source_page: clean(b.sourcePage, 300), idempotency_key: clean(b.idempotencyKey, 80) || null
  };
  const today = todayPacific();
  if (v.name.length < 2) errors.push('your full name');
  if (!EMAIL_RE.test(v.email)) errors.push('a valid email address');
  const digits = v.phone.replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 15) errors.push('a valid phone number');
  if (!v.event_type) errors.push('the event type');
  if (!validDate(v.event_date)) errors.push('your preferred event date');
  else if (v.event_date < today) errors.push('a preferred event date that is not in the past');
  if (v.alt_date) {
    if (!validDate(v.alt_date)) errors.push('a valid alternative date (or leave it blank)');
    else if (v.alt_date < today) errors.push('an alternative date that is not in the past');
  }
  if (!validTime(v.start_time)) errors.push('the event start time');
  if (!validTime(v.end_time)) errors.push('the event end time');
  else if (validTime(v.start_time) && v.end_time === v.start_time) errors.push('an end time different from the start time');
  if (v.location.length < 3) errors.push('the event location');
  const g = Number(String(b.guests ?? '').replace(/[, ]/g, ''));
  if (!Number.isInteger(g) || g < 1 || g > 100000) errors.push('the estimated number of guests'); else v.guests = g;
  if (!v.beverages) errors.push('at least one beverage preference');
  if (!v.setting) errors.push('whether the event is indoor or outdoor');
  if (!v.contact_method) errors.push('your preferred contact method');
  if (((v.details + ' ' + v.location).match(/https?:\/\//gi) || []).length > 3) errors.push('fewer links in your message');
  if (v.source_page && !/^\/[\w\-./?=&%#+]*$/.test(v.source_page)) v.source_page = '';
  return errors.length ? { errors } : { value: v };
}

async function create(b, meta = {}) {
  const r = validate(b);
  if (r.errors) return { errors: r.errors };
  const v = r.value;
  // duplicate protection 1: the same form submission (double-click, retry after a slow network)
  if (v.idempotency_key) {
    const dup = await query('SELECT ref FROM sb_inquiries WHERE idempotency_key = $1', [v.idempotency_key]);
    if (dup.rows.length) return { ref: dup.rows[0].ref, duplicate: true };
  }
  // duplicate protection 2: the same person re-sending the same event within 30 minutes
  const recent = await query(`SELECT ref FROM sb_inquiries WHERE lower(email) = $1 AND event_date = $2 AND event_type = $3 AND created_at > now() - interval '30 minutes' ORDER BY id DESC LIMIT 1`,
    [v.email, v.event_date, v.event_type]);
  if (recent.rows.length) return { ref: recent.rows[0].ref, duplicate: true };
  const row = await (async () => {
    for (let i = 0; i < 5; i++) {
      try {
        const ins = await query(`INSERT INTO sb_inquiries (ref, name, organization, email, phone, event_type, event_date, alt_date, start_time, end_time, location, guests,
          beverages, budget, setting, details, contact_method, source_page, user_agent, ip_hash, idempotency_key)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21) RETURNING *`,
          [newRef(), v.name, v.organization || null, v.email, v.phone, v.event_type, v.event_date, v.alt_date || null, v.start_time, v.end_time, v.location, v.guests,
            v.beverages, v.budget || null, v.setting, v.details || null, v.contact_method, v.source_page || null, clean(meta.userAgent, 300) || null, meta.ipHash || null, v.idempotency_key]);
        return ins.rows[0];
      } catch (e) {
        if (e.code === '23505' && /idempotency/.test(e.constraint || '')) { const d = await query('SELECT * FROM sb_inquiries WHERE idempotency_key = $1', [v.idempotency_key]); d.rows[0].duplicate = true; return d.rows[0]; }
        if (e.code !== '23505') throw e; // ref collision: try a new ref
      }
    }
    throw new Error('Could not create a reference number.');
  })();
  if (row.duplicate) return { ref: row.ref, duplicate: true };
  // notifications run after the inquiry is safely stored; failures are logged, never thrown
  const notified = await notifyAdmin(row).catch(e => { console.error('[swift-brew] notify error', e.message); return 'failed'; });
  const cust = await notifyCustomer(row).catch(e => { console.error('[swift-brew] customer email error', e.message); return 'failed'; });
  return { ref: row.ref, emailed: notified === 'sent', customerEmailed: cust === 'sent' };
}

/* ---------- settings ---------- */
async function getSettings() {
  const r = await query('SELECT extra_notify, updated_at FROM sb_settings WHERE id = 1');
  return { extraNotify: (r.rows[0] && r.rows[0].extra_notify) || '', defaultNotify: DEFAULT_NOTIFY, envNotify: envNotify() };
}
async function saveSettings(s) {
  const list = String(s.extraNotify ?? '').split(/[,;\s]+/).map(x => x.trim().toLowerCase()).filter(Boolean);
  const bad = list.filter(x => !EMAIL_RE.test(x));
  if (bad.length) throw err(400, 'Not a valid email address: ' + bad.join(', '));
  if (list.length > 5) throw err(400, 'Add up to 5 extra addresses.');
  await query('UPDATE sb_settings SET extra_notify = $1, updated_at = now() WHERE id = 1', [[...new Set(list)].join(', ') || null]);
  return getSettings();
}
const envNotify = () => String(process.env.SWIFTBREW_NOTIFY_EMAIL || '').split(/[,;]/).map(s => s.trim()).filter(Boolean);
async function recipients() {
  const out = [DEFAULT_NOTIFY], s = await getSettings().catch(() => ({ extraNotify: '' }));
  for (const e of [...envNotify(), ...String(s.extraNotify || '').split(/,\s*/)].filter(Boolean)) if (!out.some(x => x.toLowerCase() === e.toLowerCase())) out.push(e);
  return out;
}
const fromAddr = () => (process.env.SWIFTBREW_EMAIL_FROM || 'Swift Brew <swiftbrew@mail.waynesfashion.com>').trim();

/* ---------- emails ---------- */
const fields = r => [
  ['Reference #', r.ref], ['Event type', r.event_type], ['Preferred date', fmtDate(r.event_date)], ['Alternative date', fmtDate(r.alt_date)],
  ['Event time', `${fmtTime(r.start_time)} – ${fmtTime(r.end_time)}`], ['Location', r.location], ['Estimated guests', r.guests], ['Indoor / outdoor', r.setting],
  ['Beverage preferences', r.beverages], ['Estimated budget', r.budget], ['Additional details', r.details],
  ['Name', r.name], ['Company / organization', r.organization], ['Email', r.email], ['Phone', r.phone], ['Preferred contact', r.contact_method],
  ['Submitted', new Date(r.created_at).toLocaleString('en-US', { timeZone: 'America/Los_Angeles' }) + ' (Pacific)']
].filter(([, v]) => v !== null && v !== undefined && v !== '');

function card(title, intro, rows, footer) {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"></head>
<body style="margin:0;background:#FAF5EB;font-family:Arial,Helvetica,sans-serif;color:#242424">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#FAF5EB"><tr><td align="center" style="padding:18px 8px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e8dcc0">
<tr><td style="background:#242424;padding:20px 18px;border-bottom:3px solid #D4A52E" align="center">
  <div style="font-family:Georgia,'Times New Roman',serif;font-size:30px;color:#D4A52E;letter-spacing:.5px">Swift Brew</div>
  <div style="color:#FAF5EB;font-size:11px;letter-spacing:4px;margin-top:4px">FUEL FAST. BREW SMART.</div>
</td></tr>
<tr><td style="padding:22px 22px 6px"><div style="font-family:Georgia,'Times New Roman',serif;font-size:22px;color:#242424">${esc(title)}</div>${intro ? `<p style="font-size:15px;line-height:1.55;margin:10px 0 0;color:#3a3a3a">${intro}</p>` : ''}</td></tr>
<tr><td style="padding:10px 22px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #eee3cc;border-radius:10px">
${rows.map(([k, v]) => `<tr><td style="padding:8px 12px;color:#7a6a45;font-size:13px;vertical-align:top;white-space:nowrap;border-bottom:1px solid #f4ecdb">${esc(k)}</td><td style="padding:8px 12px;font-size:15px;white-space:pre-wrap;border-bottom:1px solid #f4ecdb">${esc(v)}</td></tr>`).join('')}
</table></td></tr>
<tr><td style="padding:12px 22px 22px;font-size:13px;color:#666;line-height:1.6">${footer}</td></tr>
</table></td></tr></table></body></html>`;
}
function adminMessage(row) {
  const rows = fields(row);
  return {
    subject: `New Swift Brew event inquiry ${row.ref} — ${row.event_type} — ${fmtDate(row.event_date)} — ${row.name}`.slice(0, 180),
    from: fromAddr(), replyTo: row.email,
    html: card('New event inquiry', `Reply to this email to answer <b>${esc(row.name)}</b> directly. They prefer: <b>${esc(row.contact_method)}</b>.`, rows,
      `<a href="https://waynesfashion.com/swift-brew" style="color:#9a7414">waynesfashion.com/swift-brew</a><br><br>Internal notification — contains customer contact information.`),
    text: `New Swift Brew event inquiry\n\n${rows.map(([k, v]) => `${k}: ${v}`).join('\n')}`
  };
}
function customerMessage(row, replyTo) {
  const rows = fields(row).filter(([k]) => k !== 'Submitted');
  const first = row.name.split(/\s+/)[0];
  return {
    subject: `We received your Swift Brew event inquiry — ${row.ref}`, from: fromAddr(), replyTo,
    html: card(`Thank you, ${first}!`, `Thank you for your interest in Swift Brew! Your event inquiry has been received. Our team will contact you to discuss availability, beverage options and event details.<br><br>Your inquiry reference number is <b>${esc(row.ref)}</b>. <i>Submitting an inquiry does not constitute a confirmed reservation.</i>`, rows,
      `Questions? Call or text ${esc(BRAND.contact)} at <a href="tel:${BRAND.tel}" style="color:#9a7414">${esc(BRAND.phone)}</a>, or reply to this email.<br>
       Follow the brew: <a href="${BRAND.instagram}" style="color:#9a7414">Instagram @swiftbrewco</a> · <a href="${BRAND.tiktok}" style="color:#9a7414">TikTok @swiftbrewco</a><br>
       Swift Brew · Based in Altadena, California · Serving Los Angeles County<br>
       You're receiving this because you sent an event inquiry at waynesfashion.com/swift-brew. You have not been added to any mailing list.`),
    text: `Thank you for your interest in Swift Brew! Your event inquiry has been received. Our team will contact you to discuss availability, beverage options and event details.\n\nReference: ${row.ref}\nSubmitting an inquiry does not constitute a confirmed reservation.\n\n${rows.map(([k, v]) => `${k}: ${v}`).join('\n')}\n\nQuestions? Call or text ${BRAND.contact} at ${BRAND.phone}.\nInstagram & TikTok: @swiftbrewco`
  };
}
async function logEmail(row, kind, to, subject, out, attempt) {
  await query('INSERT INTO sb_email_log (inquiry_id, kind, recipients, subject, status, error, attempt) VALUES ($1,$2,$3,$4,$5,$6,$7)',
    [row.id, kind, to.join(', '), subject, out.status, out.error || null, attempt]).catch(e => console.error('[swift-brew] email log', e.message));
}
async function notifyAdmin(row) {
  const to = await recipients(), msg = adminMessage(row), attempt = (row.notify_attempts || 0) + 1;
  const out = await mail.send(to, msg);
  await logEmail(row, 'admin', to, msg.subject, out, attempt);
  const st = out.status === 'sent' ? 'sent' : out.status === 'not_configured' ? 'not_configured' : 'failed';
  const next = st === 'sent' || attempt >= MAX_ATTEMPTS ? null : new Date(Date.now() + Math.min(2 ** attempt, 240) * 60e3);
  await query('UPDATE sb_inquiries SET notify_status = $2, notify_attempts = $3, notify_next_at = $4, notify_last_error = $5 WHERE id = $1',
    [row.id, st, attempt, next, st === 'sent' ? null : (out.error || out.status)]);
  return st;
}
async function notifyCustomer(row) {
  const to = await recipients(), replyTo = to[to.length - 1]; // a configured Swift Brew address if there is one, otherwise the store inbox
  const msg = customerMessage(row, replyTo), out = await mail.send([row.email], msg);
  await logEmail(row, 'customer', [row.email], msg.subject, out, 1);
  await query('UPDATE sb_inquiries SET customer_email_status = $2 WHERE id = $1', [row.id, out.status]);
  return out.status;
}
/* re-send failed / pending admin notifications (cron, dashboard load, Retry button) */
async function retryPending({ force = false, id = null, customer = false, limit = 10 } = {}) {
  if (customer && id) {
    const r = await query('SELECT * FROM sb_inquiries WHERE id = $1', [id]);
    if (!r.rows.length) throw err(404, 'Inquiry not found.');
    return { retried: 1, sent: (await notifyCustomer(r.rows[0])) === 'sent' ? 1 : 0 };
  }
  const r = await query(`SELECT * FROM sb_inquiries WHERE notify_status <> 'sent'
    ${id ? 'AND id = $1' : `AND notify_attempts < ${MAX_ATTEMPTS} ${force ? '' : 'AND (notify_next_at IS NULL OR notify_next_at <= now())'}`}
    ORDER BY id LIMIT ${id ? 1 : Math.min(limit, 25)}`, id ? [id] : []);
  const results = [];
  for (const row of r.rows) results.push({ ref: row.ref, status: await notifyAdmin(row).catch(() => 'failed') });
  return { retried: results.length, sent: results.filter(x => x.status === 'sent').length, results };
}

/* ---------- admin ---------- */
async function stats() {
  const r = await query(`SELECT count(*) FILTER (WHERE NOT is_read)::int AS unread,
    count(*) FILTER (WHERE status = 'new')::int AS new,
    count(*) FILTER (WHERE status IN ('contacted','quote_sent','awaiting_confirmation'))::int AS open,
    count(*) FILTER (WHERE status = 'booked')::int AS booked,
    count(*) FILTER (WHERE notify_status IN ('failed','not_configured') OR customer_email_status IN ('failed','not_configured'))::int AS failed,
    count(*)::int AS total FROM sb_inquiries`);
  return r.rows[0];
}
function filters(f) {
  const where = [], p = [];
  if (f.status && STATUSES.includes(f.status)) { p.push(f.status); where.push(`status = $${p.length}`); }
  if (f.eventType && EVENT_TYPES.includes(f.eventType)) { p.push(f.eventType); where.push(`event_type = $${p.length}`); }
  if (f.unread) where.push('NOT is_read');
  if (f.from && validDate(f.from)) { p.push(f.from); where.push(`event_date >= $${p.length}`); }
  if (f.to && validDate(f.to)) { p.push(f.to); where.push(`event_date <= $${p.length}`); }
  if (f.q) {
    p.push('%' + String(f.q).slice(0, 80).replace(/[%_\\]/g, m => '\\' + m) + '%');
    const n = p.length;
    where.push(`(ref ILIKE $${n} OR name ILIKE $${n} OR email ILIKE $${n} OR phone ILIKE $${n} OR organization ILIKE $${n} OR location ILIKE $${n} OR event_type ILIKE $${n} OR details ILIKE $${n} OR admin_notes ILIKE $${n})`);
  }
  return { where: where.length ? 'WHERE ' + where.join(' AND ') : '', p };
}
async function list(f = {}) {
  const { where, p } = filters(f);
  const order = f.sort === 'event' ? 'event_date ASC, id DESC' : 'created_at DESC';
  const off = (Math.max(1, +f.page || 1) - 1) * 100;
  const rows = (await query(`SELECT id, ref, created_at, status, is_read, name, organization, email, phone, event_type, event_date, start_time, end_time, location, guests, beverages,
    notify_status, customer_email_status, (SELECT count(*)::int FROM sb_comms c WHERE c.inquiry_id = i.id) AS comms
    FROM sb_inquiries i ${where} ORDER BY ${order} LIMIT 100 OFFSET ${off}`, p)).rows;
  rows.forEach(r => { r.event_date = isoDate(r.event_date); });
  return { rows, stats: await stats() };
}
async function get(id) {
  const r = await query('SELECT * FROM sb_inquiries WHERE id = $1', [id]);
  if (!r.rows.length) throw err(404, 'Inquiry not found.');
  const row = r.rows[0];
  delete row.ip_hash; delete row.idempotency_key;
  row.event_date = isoDate(row.event_date); row.alt_date = isoDate(row.alt_date);
  row.comms = (await query('SELECT id, created_at, author, method, note FROM sb_comms WHERE inquiry_id = $1 ORDER BY created_at DESC, id DESC', [id])).rows;
  row.emails = (await query('SELECT created_at, kind, recipients, subject, status, error, attempt FROM sb_email_log WHERE inquiry_id = $1 ORDER BY id DESC', [id])).rows;
  return row;
}
async function update(id, f, who) {
  const sets = [], p = [id];
  let old = null;
  if (f.status !== undefined) {
    if (!STATUSES.includes(f.status)) throw err(400, 'Unknown status.');
    old = (await query('SELECT status FROM sb_inquiries WHERE id = $1', [id])).rows[0];
    p.push(f.status); sets.push(`status = $${p.length}`);
  }
  if (f.is_read !== undefined) { p.push(!!f.is_read); sets.push(`is_read = $${p.length}`); }
  if (f.admin_notes !== undefined) { p.push(clean(f.admin_notes, 8000)); sets.push(`admin_notes = $${p.length}`); }
  if (!sets.length) throw err(400, 'Nothing to update.');
  const r = await query(`UPDATE sb_inquiries SET ${sets.join(', ')}, updated_at = now() WHERE id = $1 RETURNING id`, p);
  if (!r.rows.length) throw err(404, 'Inquiry not found.');
  if (old && old.status !== f.status) // status changes are recorded in the communication history
    await query('INSERT INTO sb_comms (inquiry_id, author, method, note) VALUES ($1,$2,$3,$4)', [id, clean(who, 60) || null, 'Status change', `${STATUS_LABELS[old.status]} → ${STATUS_LABELS[f.status]}`]);
  return { ok: true };
}
async function addComm(id, c, who) {
  const method = pick(c.method, COMM_METHODS), note = clean(c.note, 4000);
  if (!method) throw err(400, 'Choose how you contacted them.');
  if (!note) throw err(400, 'Add a short note.');
  const ex = await query('SELECT id FROM sb_inquiries WHERE id = $1', [id]);
  if (!ex.rows.length) throw err(404, 'Inquiry not found.');
  await query('INSERT INTO sb_comms (inquiry_id, author, method, note) VALUES ($1,$2,$3,$4)', [id, clean(who, 60) || null, method, note]);
  await query('UPDATE sb_inquiries SET updated_at = now(), is_read = TRUE WHERE id = $1', [id]);
  return { ok: true };
}
async function emailLog() {
  return { rows: (await query(`SELECT l.created_at, l.kind, l.recipients, l.subject, l.status, l.error, l.attempt, i.ref, i.id AS inquiry_id
    FROM sb_email_log l LEFT JOIN sb_inquiries i ON i.id = l.inquiry_id ORDER BY l.id DESC LIMIT 200`)).rows };
}
async function exportCsv(f = {}) {
  const { where, p } = filters(f);
  const r = await query(`SELECT ref, created_at, status, name, organization, email, phone, event_type, event_date, alt_date, start_time, end_time, location, guests, beverages, budget, setting,
    details, contact_method, admin_notes, notify_status, customer_email_status FROM sb_inquiries ${where} ORDER BY created_at DESC`, p);
  const cols = r.fields.map(x => x.name);
  const cell = (v, k) => {
    let s = v instanceof Date ? (/date$/.test(k) ? isoDate(v) : v.toISOString()) : k === 'status' ? (STATUS_LABELS[v] || v) : String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // spreadsheet formula injection guard
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '﻿' + [cols.join(','), ...r.rows.map(row => cols.map(k => cell(row[k], k)).join(','))].join('\r\n');
}

module.exports = { BRAND, EVENT_TYPES, BEVERAGES, SETTINGS, CONTACT, STATUSES, STATUS_LABELS, COMM_METHODS, newRef, validate, create, retryPending,
  stats, list, get, update, addComm, emailLog, exportCsv, getSettings, saveSettings, adminMessage, customerMessage };
