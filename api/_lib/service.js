/* Christmas in DENA — reservation logic. Every inventory-changing operation locks the single settings row
   (SELECT … FOR UPDATE) inside a transaction, so concurrent requests are serialized and active reservations
   can never exceed the authorized inventory. Partial unique indexes are a second guard against duplicates. */
const crypto = require('crypto');
const { EVENT, config } = require('./config');
const { tx, query } = require('./db');
const V = require('./validate');
const mail = require('./email');

const ALPH = 'ACDEFGHJKMNPQRTUVWXY3479';
const newConfirmation = () => { const b = crypto.randomBytes(6); let s = ''; for (const x of b) s += ALPH[x % ALPH.length]; return 'DENA-' + s; };

const FULFILL_LABEL = { awaiting_pickup: 'Awaiting Pickup', delivery_requested: 'Delivery Requested', delivery_scheduled: 'Delivery Scheduled', picked_up: 'Picked Up', delivered: 'Delivered' };
const ORNAMENT_STATUSES = ['none', 'selected', 'contacted', 'personalization_received', 'in_production', 'completed'];
const err = (status, body) => ({ status, body });

function publicView(r) {
  return {
    confirmation: r.confirmation, firstName: r.first_name, lastName: r.last_name, method: r.method, needsStand: !!r.needs_stand, standBowl: !!r.stand_bowl,
    status: r.reservation_status === 'active' ? 'Reserved' : 'Canceled',
    fulfillment: FULFILL_LABEL[r.fulfillment_status]
  };
}

async function lockSettings(c) {
  const s = (await c.query('SELECT * FROM dena_settings WHERE id = 1 FOR UPDATE')).rows[0];
  const active = +(await c.query(`SELECT count(*) AS n FROM dena_registrations WHERE reservation_status = 'active'`)).rows[0].n;
  return { s, active, remaining: s.total_inventory - active };
}

/* Keeps the one-time notification flags in step with the remaining count; returns the notifications to send. */
async function applyFlags(c, s, remaining) {
  const out = [];
  let low = s.low_stock_notified, full = s.full_notified;
  if (remaining <= 0 && !full) { full = true; out.push({ type: 'full', total: s.total_inventory }); }
  else if (remaining > 0 && full) full = false;
  if (remaining > 0 && remaining <= EVENT.lowStockThreshold && !low) { low = true; out.push({ type: 'low', remaining }); }
  else if (remaining > EVENT.lowStockThreshold && low) low = false;
  if (remaining <= 0 && !low) low = true; // went straight to zero: the "full" message covers it
  if (low !== s.low_stock_notified || full !== s.full_notified)
    await c.query('UPDATE dena_settings SET low_stock_notified = $1, full_notified = $2, updated_at = now() WHERE id = 1', [low, full]);
  return out;
}

async function audit(c, actor, action, regId, before, after, details) {
  await c.query('INSERT INTO dena_audit (actor, action, registration_id, inventory_before, inventory_after, details) VALUES ($1,$2,$3,$4,$5,$6)',
    [actor, action, regId ?? null, before ?? null, after ?? null, details ?? null]);
}

async function sendInventoryNotices(list) {
  await Promise.allSettled(list.map(n => mail.sendAdmin(n.type === 'full' ? mail.adminFull(n.total) : mail.adminLowStock(n.remaining))));
}

/* ---------------- Public ---------------- */

async function publicStatus() {
  const r = await query(`SELECT s.registration_open, s.banner_enabled, s.total_inventory,
    (SELECT count(*) FROM dena_registrations WHERE reservation_status = 'active') AS active FROM dena_settings s WHERE id = 1`);
  const s = r.rows[0];
  return { open: s.registration_open && +s.active < s.total_inventory, bannerEnabled: s.banner_enabled };
}

async function verifyTurnstile(token, ip) {
  const secret = config().turnstileSecret;
  if (!secret) return true;
  if (!token) return false;
  try {
    const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ secret, response: String(token), remoteip: ip }) });
    return !!(await r.json()).success;
  } catch { return false; }
}

async function register(body, ctx = {}) {
  const geocode = ctx.geocode || V.geocode;
  // Spam protection: hidden honeypot field + minimum fill time + optional Cloudflare Turnstile + per-IP rate limits
  if (body.website) return err(400, { code: 'SPAM', error: 'We could not submit your registration. Please refresh the page and try again.' });
  if (ctx.ipHash) { // every attempt counts, valid or not
    const { rateLimit } = require('./http');
    const okShort = await rateLimit('reg10:' + ctx.ipHash, 10, 600), okDay = await rateLimit('regday:' + ctx.ipHash, 60, 86400);
    if (!okShort || !okDay) return err(429, { code: 'RATE_LIMIT', error: 'Too many attempts from this connection. Please wait a few minutes and try again, or call or text ' + EVENT.phone + '.' });
  }
  if (!(Number(body.elapsedMs) >= 2500)) return err(400, { code: 'TOO_FAST', error: 'Please take a moment to review your information, then press the button again.' });
  if (!(await verifyTurnstile(body.turnstileToken, ctx.ip))) return err(400, { code: 'CAPTCHA', error: 'Please complete the “verify you are human” check and try again.' });

  const { ok, errors, value: v } = V.validateRegistration(body);
  if (!ok) return err(422, { code: 'INVALID', error: 'Please correct the highlighted fields.', errors });
  const BAD_EMAIL = 'This email address can’t receive email. Please check it for typos (example: name@gmail.com).';
  if (process.env.EMAIL_DNS_CHECK !== 'off' && !(await (ctx.emailCheck || V.emailDomainOk)(v.email)))
    return err(422, { code: 'INVALID', error: 'Please correct the highlighted fields.', errors: { email: BAD_EMAIL } });

  let geo = null;
  if (v.method === 'delivery') {
    geo = config().geocodeDisabled ? { status: 'unavailable' } : await geocode(v.street, v.city, v.state, v.deliveryZip);
    if (geo.status === 'not_found')
      return err(422, { code: 'ADDRESS_NOT_FOUND', error: 'We couldn’t find that address. Please check the street address, city and ZIP code — or register for pickup.', errors: { street: 'We couldn’t find this address. Please double-check it.' } });
    if (geo.status === 'found') {
      const rad = V.checkRadius(geo);
      geo.miles = rad.miles;
      if (!rad.inside) return err(422, { code: 'OUTSIDE_AREA', error: 'We’re sorry, your address is outside our current delivery area. You may still register for pickup.' });
    }
  }

  const key = /^[A-Za-z0-9-]{8,64}$/.test(String(body.idempotencyKey || '')) ? String(body.idempotencyKey) : null;
  let result;
  try {
    result = await tx(async c => {
      if (key) {
        const prev = (await c.query('SELECT * FROM dena_registrations WHERE idempotency_key = $1', [key])).rows[0];
        if (prev && prev.email_norm === v.emailNorm) return { replay: true, row: prev };
        if (prev) return { conflict: true };
      }
      const { s, active } = await lockSettings(c);
      if (!s.registration_open || active >= s.total_inventory) return { closed: true };
      const dup = (await c.query(`SELECT id FROM dena_registrations WHERE reservation_status = 'active'
        AND (email_norm = $1 OR phone_norm = $2 OR ($3::text IS NOT NULL AND address_norm = $3)) LIMIT 1`, [v.emailNorm, v.phoneNorm, v.addressNorm])).rows[0];
      if (dup) return { duplicate: true };
      let conf;
      do { conf = newConfirmation(); } while ((await c.query('SELECT 1 FROM dena_registrations WHERE confirmation = $1', [conf])).rowCount);
      const row = (await c.query(`INSERT INTO dena_registrations
        (confirmation, first_name, last_name, email, email_norm, phone, phone_norm, zip, method, street, unit, city, state, delivery_zip, address_norm,
         lat, lng, distance_miles, address_verified, geocode_source, fulfillment_status, idempotency_key, ip_hash, needs_stand, stand_bowl)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25) RETURNING *`,
        [conf, v.firstName, v.lastName, v.email, v.emailNorm, v.phone, v.phoneNorm, v.zip, v.method,
         v.method === 'delivery' ? v.street : null, v.method === 'delivery' ? (v.unit || null) : null, v.method === 'delivery' ? v.city : null,
         v.method === 'delivery' ? v.state : null, v.method === 'delivery' ? v.deliveryZip : null, v.addressNorm,
         geo && geo.status === 'found' ? geo.lat : null, geo && geo.status === 'found' ? geo.lng : null, geo && geo.miles != null ? geo.miles : null,
         geo ? geo.status === 'found' : null, geo ? (geo.source || geo.status) : null,
         v.method === 'delivery' ? 'delivery_requested' : 'awaiting_pickup', key, ctx.ipHash || null, v.method === 'delivery' && v.needsStand, v.method === 'delivery' && v.needsStand && v.standBowl])).rows[0];
      const remaining = s.total_inventory - active - 1;
      await audit(c, 'public', 'reserve', row.id, remaining + 1, remaining, row.confirmation + (v.method === 'delivery' ? ' (delivery)' : ' (pickup)'));
      const notices = await applyFlags(c, s, remaining);
      return { row, remaining, notices };
    });
  } catch (e) {
    if (e.code === '23505') return err(409, { code: 'DUPLICATE', error: dupMessage() });
    throw e;
  }
  if (result.conflict) return err(409, { code: 'RETRY', error: 'Please refresh the page and submit again.' });
  if (result.closed) return err(409, { code: 'CLOSED', error: 'All Christmas trees have been claimed.' });
  if (result.duplicate) return err(409, { code: 'DUPLICATE', error: dupMessage() });
  if (result.replay) return err(200, { ok: true, replay: true, registration: publicView(result.row), emailStatus: result.row.email_status });

  // One email, to the customer only (no admin/staff copies). It goes out after the reservation is committed;
  // a failed email never cancels or duplicates the reservation.
  const r = result.row;
  const [cust] = await Promise.allSettled([mail.send(r.email, mail.customerConfirmation(r))]);
  const emailStatus = cust.status === 'fulfilled' ? cust.value.status : 'failed';
  const emailError = cust.status === 'fulfilled' ? (cust.value.error || null) : String(cust.reason && cust.reason.message || cust.reason).slice(0, 300);
  // The email provider rejected the address itself (HTTP 422): the order is not processed — the tree goes back and the person is asked to fix their email.
  if (emailStatus === 'failed' && /^HTTP 422/.test(emailError || '') && /email|to/i.test(emailError)) {
    await tx(async c => {
      const { s, remaining } = await lockSettings(c);
      await c.query('DELETE FROM dena_registrations WHERE id = $1', [r.id]);
      await audit(c, 'system', 'invalid_email', null, remaining, remaining + 1, `Not processed — invalid email ${r.email} (${r.confirmation}, ${r.first_name} ${r.last_name})`);
      await applyFlags(c, s, remaining + 1); await resetOrnamentFlag(c);
    }).catch(e => console.error('[dena] invalid-email cleanup failed', e.message));
    return err(422, { code: 'INVALID', error: 'Please correct the highlighted fields.', errors: { email: BAD_EMAIL } });
  }
  // new confirmations already say "we will contact you when your tree is available", so they count as updated
  await query(`UPDATE dena_registrations SET email_status = $1, email_error = $3, update_sent_at = CASE WHEN $1 = 'sent' THEN now() ELSE update_sent_at END WHERE id = $2`, [emailStatus, r.id, emailStatus === 'sent' ? null : emailError]).catch(() => {});
  return err(201, { ok: true, registration: publicView(r), emailStatus });
}
const dupMessage = () => `Our records show this household has already reserved a Christmas tree (one tree per household). If you think this is a mistake, please call or text ${EVENT.phone}.`;

/* ---------------- Admin ---------------- */

async function adminList() {
  const [regs, settings, auditRows] = await Promise.all([
    query('SELECT * FROM dena_registrations ORDER BY id'),
    query('SELECT * FROM dena_settings WHERE id = 1'),
    query('SELECT * FROM dena_audit ORDER BY id DESC LIMIT 500')
  ]);
  const s = settings.rows[0], R = regs.rows, act = R.filter(r => r.reservation_status === 'active');
  const stats = {
    totalInventory: s.total_inventory, confirmed: act.length, remaining: s.total_inventory - act.length,
    pickupRequests: act.filter(r => r.method === 'pickup').length, deliveryRequests: act.filter(r => r.method === 'delivery').length,
    completedPickups: act.filter(r => r.fulfillment_status === 'picked_up').length, completedDeliveries: act.filter(r => r.fulfillment_status === 'delivered').length,
    ornamentsSelected: act.filter(r => r.ornament_selected).length, ornamentLimit: EVENT.ornamentLimit,
    canceled: R.length - act.length, emailFailures: act.filter(r => r.email_status === 'failed' && !r.no_email).length,
    updateNotSent: act.filter(r => !r.update_sent_at && !r.no_email).length
  };
  return { stats, settings: { registrationOpen: s.registration_open, bannerEnabled: s.banner_enabled, open: s.registration_open && act.length < s.total_inventory },
    registrations: R.map(adminRow), audit: auditRows.rows };
}
function adminRow(r) {
  const { ip_hash, idempotency_key, email_norm, address_norm, ...rest } = r;
  return rest;
}

async function getRow(c, id, lock = true) {
  const r = (await c.query(`SELECT * FROM dena_registrations WHERE id = $1 ${lock ? 'FOR UPDATE' : ''}`, [+id])).rows[0];
  if (!r) throw Object.assign(new Error('Registration not found.'), { status: 404 });
  return r;
}

const EDITABLE = { firstName: 'first_name', lastName: 'last_name', email: 'email', phone: 'phone', zip: 'zip', method: 'method', street: 'street', unit: 'unit',
  city: 'city', state: 'state', deliveryZip: 'delivery_zip', notes: 'notes', deliveryScheduledFor: 'delivery_scheduled_for' };

async function adminUpdate(id, f, actor) {
  try {
    return await tx(async c => {
      const r = await getRow(c, id);
      const n = { ...r };
      for (const [k, col] of Object.entries(EDITABLE)) if (f[k] !== undefined) n[col] = V.clean(f[k], k === 'notes' ? 2000 : 160) || null;
      if (!n.first_name || !n.last_name) throw Object.assign(new Error('First and last name are required.'), { status: 422 });
      n.email = String(n.email || '').toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(n.email)) throw Object.assign(new Error('Please enter a valid email.'), { status: 422 });
      const ph = V.normPhone(n.phone || '');
      if (ph.length !== 10) throw Object.assign(new Error('Please enter a valid 10-digit phone number.'), { status: 422 });
      if (!/^\d{5}$/.test(n.zip || '')) throw Object.assign(new Error('Please enter a valid 5-digit ZIP.'), { status: 422 });
      if (!['pickup', 'delivery'].includes(n.method)) n.method = r.method;
      n.phone = V.fmtPhone(ph); n.phone_norm = ph; n.email_norm = V.normEmail(n.email);
      if (n.method === 'delivery') {
        if (!n.street || !n.city) throw Object.assign(new Error('Delivery needs a street address and city.'), { status: 422 });
        n.state = n.state || 'CA'; n.delivery_zip = n.delivery_zip || n.zip;
        n.address_norm = V.normAddress(n.street, n.unit, n.delivery_zip);
        if (n.address_norm !== r.address_norm) { n.address_verified = null; n.geocode_source = 'admin'; n.lat = n.lng = n.distance_miles = null; }
        if (n.fulfillment_status === 'awaiting_pickup') n.fulfillment_status = 'delivery_requested';
        if (n.delivery_scheduled_for && n.fulfillment_status === 'delivery_requested') n.fulfillment_status = 'delivery_scheduled';
        if (!n.delivery_scheduled_for && n.fulfillment_status === 'delivery_scheduled') n.fulfillment_status = 'delivery_requested';
      } else {
        n.address_norm = null; n.delivery_scheduled_for = null;
        if (['delivery_requested', 'delivery_scheduled'].includes(n.fulfillment_status)) n.fulfillment_status = 'awaiting_pickup';
        if (n.fulfillment_status === 'delivered') n.fulfillment_status = 'picked_up';
      }
      const changed_extra = [];
      const so = f.stand !== undefined ? f.stand : f.needsStand !== undefined ? (f.needsStand ? 'stand' : 'none') : (r.needs_stand ? (r.stand_bowl ? 'bowl' : 'stand') : 'none');
      n.needs_stand = n.method === 'delivery' && (so === 'stand' || so === 'bowl');
      n.stand_bowl = n.needs_stand && so === 'bowl';
      if (n.stand_bowl !== !!r.stand_bowl) changed_extra.push('stand_bowl');
      const changed = [...changed_extra, ...Object.values(EDITABLE).filter(col => (r[col] ?? null) !== (n[col] ?? null))];
      if (n.needs_stand !== !!r.needs_stand) changed.push('needs_stand');
      const row = (await c.query(`UPDATE dena_registrations SET first_name=$2,last_name=$3,email=$4,email_norm=$5,phone=$6,phone_norm=$7,zip=$8,method=$9,
        street=$10,unit=$11,city=$12,state=$13,delivery_zip=$14,address_norm=$15,notes=$16,delivery_scheduled_for=$17,fulfillment_status=$18,
        address_verified=$19,geocode_source=$20,lat=$21,lng=$22,distance_miles=$23,needs_stand=$24,stand_bowl=$25,updated_at=now() WHERE id=$1 RETURNING *`,
        [r.id, n.first_name, n.last_name, n.email, n.email_norm, n.phone, n.phone_norm, n.zip, n.method,
         n.method === 'delivery' ? n.street : null, n.method === 'delivery' ? n.unit : null, n.method === 'delivery' ? n.city : null,
         n.method === 'delivery' ? n.state : null, n.method === 'delivery' ? n.delivery_zip : null, n.address_norm, n.notes, n.delivery_scheduled_for,
         n.fulfillment_status, n.method === 'delivery' ? n.address_verified : null, n.method === 'delivery' ? n.geocode_source : null,
         n.method === 'delivery' ? n.lat : null, n.method === 'delivery' ? n.lng : null, n.method === 'delivery' ? n.distance_miles : null, n.needs_stand, n.stand_bowl])).rows[0];
      if (changed.length) await audit(c, actor, 'edit', r.id, null, null, `${r.confirmation}: ${changed.join(', ')}`);
      return { ok: true, registration: adminRow(row) };
    });
  } catch (e) {
    if (e.code === '23505') throw Object.assign(new Error('Another active reservation already uses this email, phone number or delivery address.'), { status: 409 });
    throw e;
  }
}

const VALID_FOR = { pickup: ['awaiting_pickup', 'picked_up'], delivery: ['delivery_requested', 'delivery_scheduled', 'delivered'] };
async function adminSetFulfillment(id, status, actor, scheduledFor) {
  let before = null;
  const out = await tx(async c => {
    const r = await getRow(c, id);
    if (r.reservation_status !== 'active') throw Object.assign(new Error('This reservation is canceled. Restore it first.'), { status: 409 });
    if (!VALID_FOR[r.method].includes(status)) throw Object.assign(new Error(`“${FULFILL_LABEL[status] || status}” does not apply to a ${r.method} reservation.`), { status: 422 });
    const sched = status === 'delivery_scheduled' ? (V.clean(scheduledFor, 120) || r.delivery_scheduled_for) : r.delivery_scheduled_for;
    if (status === 'delivery_scheduled' && !sched) throw Object.assign(new Error('Enter the delivery date and time to schedule it.'), { status: 422 });
    before = r.fulfillment_status;
    const row = (await c.query(`UPDATE dena_registrations SET fulfillment_status=$2, delivery_scheduled_for=$3,
      fulfilled_at = CASE WHEN $2 IN ('picked_up','delivered') THEN now() ELSE NULL END, updated_at=now() WHERE id=$1 RETURNING *`, [r.id, status, sched])).rows[0];
    await audit(c, actor, 'status', r.id, null, null, `${r.confirmation}: ${FULFILL_LABEL[r.fulfillment_status]} → ${FULFILL_LABEL[status]}${status === 'delivery_scheduled' ? ' (' + sched + ')' : ''}`);
    return { ok: true, registration: adminRow(row), row };
  });
  // Picked up / delivered is recorded on the admin page only — no emails are sent.
  return { ok: true, registration: out.registration, email: null };
}

async function adminContacted(id, contacted, actor) {
  return tx(async c => {
    const r = await getRow(c, id);
    const row = (await c.query(`UPDATE dena_registrations SET contacted_at = ${contacted ? 'now()' : 'NULL'}, updated_at=now() WHERE id=$1 RETURNING *`, [r.id])).rows[0];
    await audit(c, actor, contacted ? 'contacted' : 'uncontacted', r.id, null, null, r.confirmation);
    return { ok: true, registration: adminRow(row) };
  });
}

async function adminCancel(id, reason, actor) {
  const out = await tx(async c => {
    const { s, remaining } = await lockSettings(c);
    const r = await getRow(c, id);
    if (r.reservation_status !== 'active') throw Object.assign(new Error('This reservation is already canceled.'), { status: 409 });
    const row = (await c.query(`UPDATE dena_registrations SET reservation_status='canceled', canceled_at=now(), cancel_reason=$2, canceled_by=$3,
      ornament_selected=false, ornament_status='none', updated_at=now() WHERE id=$1 RETURNING *`, [r.id, V.clean(reason, 300) || null, actor])).rows[0];
    await audit(c, actor, 'cancel', r.id, remaining, remaining + 1, `${r.confirmation}${reason ? ': ' + V.clean(reason, 300) : ''}`);
    await applyFlags(c, s, remaining + 1);
    await resetOrnamentFlag(c);
    return { row, remaining: remaining + 1 };
  });
  await mail.sendAdmin(mail.adminCanceled(out.row, actor, out.row.cancel_reason, out.remaining)).catch(() => {});
  return { ok: true, registration: adminRow(out.row), remaining: out.remaining };
}

/* Give a reservation's tree to a new customer: the old entry is canceled and marked TEST, and the new customer
   is added as the newest registration (next #, signed up now). Sends no emails to anyone. */
async function adminReplace(id, f, actor) {
  const bad = m => Object.assign(new Error(m), { status: 422 });
  const v = { firstName: V.clean(f.firstName, 80), lastName: V.clean(f.lastName, 80), email: String(V.clean(f.email, 160) || '').toLowerCase(),
    phoneNorm: V.normPhone(f.phone || ''), zip: V.clean(f.zip, 5) };
  if (!v.firstName || !v.lastName) throw bad('First and last name are required.');
  if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(v.email)) throw bad('Please enter a valid email.');
  if (v.phoneNorm.length !== 10) throw bad('Please enter a valid 10-digit phone number.');
  if (!/^\d{5}$/.test(v.zip || '')) throw bad('Please enter a valid 5-digit ZIP.');
  v.emailNorm = V.normEmail(v.email); v.phone = V.fmtPhone(v.phoneNorm);
  try {
    return await tx(async c => {
      await lockSettings(c);
      const r = await getRow(c, id);
      if (r.reservation_status !== 'active') throw Object.assign(new Error('This reservation is canceled — it has no tree to move.'), { status: 409 });
      const dup = (await c.query(`SELECT id FROM dena_registrations WHERE reservation_status = 'active' AND id <> $3 AND (email_norm = $1 OR phone_norm = $2) LIMIT 1`,
        [v.emailNorm, v.phoneNorm, r.id])).rows[0];
      if (dup) throw Object.assign(new Error(`Another active reservation (#${dup.id}) already uses this email or phone number.`), { status: 409 });
      let conf;
      do { conf = newConfirmation(); } while ((await c.query('SELECT 1 FROM dena_registrations WHERE confirmation = $1', [conf])).rowCount);
      await c.query(`UPDATE dena_registrations SET reservation_status='canceled', canceled_at=now(), cancel_reason=$2, notes=$3, canceled_by=$4,
        ornament_selected=false, ornament_status='none', updated_at=now() WHERE id=$1`,
        [r.id, `TEST — tree moved to #new ${conf}`, 'TEST' + (r.notes ? ' — ' + r.notes : ''), actor]);
      const row = (await c.query(`INSERT INTO dena_registrations (confirmation, first_name, last_name, email, email_norm, phone, phone_norm, zip, method,
        fulfillment_status, email_status, update_sent_at, notes, no_email) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'pickup','awaiting_pickup','not sent (added by admin)',now(),$9,TRUE) RETURNING *`,
        [conf, v.firstName, v.lastName, v.email, v.emailNorm, v.phone, v.phoneNorm, v.zip, `Added by admin; took the tree from #${r.id} (${r.confirmation})`])).rows[0];
      await c.query(`UPDATE dena_registrations SET cancel_reason=$2 WHERE id=$1`, [r.id, `TEST — tree moved to #${row.id} (${row.confirmation})`]);
      await audit(c, actor, 'replace', row.id, null, null, `#${r.id} ${r.confirmation} marked TEST; tree moved to #${row.id} ${row.confirmation} (no emails sent)`);
      return { ok: true, registration: adminRow(row), oldId: r.id };
    });
  } catch (e) {
    if (e.code === '23505') throw Object.assign(new Error('Another active reservation already uses this email or phone number.'), { status: 409 });
    throw e;
  }
}

async function adminNoEmail(id, on, actor) {
  return tx(async c => {
    const r = await getRow(c, id);
    const row = (await c.query('UPDATE dena_registrations SET no_email=$2, updated_at=now() WHERE id=$1 RETURNING *', [r.id, !!on])).rows[0];
    await audit(c, actor, on ? 'no_email_on' : 'no_email_off', r.id, null, null, `${r.confirmation}: ${on ? 'never email' : 'emails allowed'}`);
    return { ok: true, registration: adminRow(row) };
  });
}

/* Permanently delete one registration (e.g. a test entry). Type the confirmation # to confirm. */
async function adminDelete(id, confirmText, actor) {
  return tx(async c => {
    const { s, remaining } = await lockSettings(c);
    const r = await getRow(c, id);
    if (String(confirmText || '').trim().toUpperCase() !== r.confirmation) throw Object.assign(new Error(`Type ${r.confirmation} to confirm.`), { status: 422 });
    await c.query('DELETE FROM dena_registrations WHERE id = $1', [r.id]);
    const after = r.reservation_status === 'active' ? remaining + 1 : remaining;
    await audit(c, actor, 'delete', null, remaining, after, `Deleted ${r.confirmation} — ${r.first_name} ${r.last_name}`);
    if (r.reservation_status === 'active') { await applyFlags(c, s, after); await resetOrnamentFlag(c); }
    return { ok: true, deleted: r.confirmation, remaining: after };
  });
}

/* Email every active reservation "we will contact you when your tree is available for pickup" (delivery: "...to schedule delivery").
   Skips people already emailed unless resend is true. */
async function adminSendUpdate(resend, actor) {
  const rows = (await query(`SELECT * FROM dena_registrations WHERE reservation_status = 'active' AND NOT no_email ${resend ? '' : 'AND update_sent_at IS NULL'} ORDER BY id`)).rows;
  let sent = 0, failed = 0, lastError = null;
  for (let i = 0; i < rows.length; i += 100) {
    const chunk = rows.slice(i, i + 100);
    const res = await mail.sendBatch(chunk.map(r => ({ to: r.email, msg: mail.reservationUpdate(r) })));
    if (res.status === 'sent') {
      sent += chunk.length;
      await query('UPDATE dena_registrations SET update_sent_at = now() WHERE id = ANY($1::int[])', [chunk.map(r => r.id)]);
    } else { failed += chunk.length; lastError = res.status === 'not_configured' ? 'Email is not set up (RESEND_API_KEY).' : res.error; }
  }
  await tx(c => audit(c, actor, 'update_email', null, null, null, `Pickup/delivery contact email: ${sent} sent${failed ? ', ' + failed + ' failed' : ''}`));
  return { ok: !failed, sent, failed, error: lastError };
}

/* Email the selected people that their tree is ready for pickup (active pickup reservations only). */
/* Selected people get the "We got your reservation — we'll email you when your tree is ready" email (pickup and delivery). */
async function adminSendReceived(ids, actor) {
  const list = (Array.isArray(ids) ? ids : []).map(Number).filter(Number.isInteger).slice(0, 500);
  if (!list.length) throw Object.assign(new Error('Select at least one person.'), { status: 422 });
  const rows = (await query('SELECT * FROM dena_registrations WHERE id = ANY($1::int[]) ORDER BY id', [list])).rows;
  const ok = rows.filter(r => r.reservation_status === 'active' && !r.no_email);
  const skipped = rows.length - ok.length;
  let sent = 0, failed = 0, error = null;
  for (let i = 0; i < ok.length; i += 100) {
    const chunk = ok.slice(i, i + 100);
    const res = await mail.sendBatch(chunk.map(r => ({ to: r.email, msg: mail.reservationUpdate(r) })));
    if (res.status === 'sent') { sent += chunk.length; await query('UPDATE dena_registrations SET update_sent_at = now() WHERE id = ANY($1::int[])', [chunk.map(r => r.id)]); }
    else { failed += chunk.length; error = res.status === 'not_configured' ? 'Email is not set up (RESEND_API_KEY).' : res.error; }
  }
  if (sent || failed) await tx(c => audit(c, actor, 'received_email', null, null, null,
    `"We got your reservation" email: ${sent} sent${failed ? ', ' + failed + ' failed' : ''} — ${ok.map(r => r.confirmation).join(', ')}`.slice(0, 2000)));
  return { ok: !failed, sent, failed, skipped, error };
}

async function adminSendReady(ids, actor) {
  const list = (Array.isArray(ids) ? ids : []).map(Number).filter(Number.isInteger).slice(0, 500);
  if (!list.length) throw Object.assign(new Error('Select at least one person.'), { status: 422 });
  const rows = (await query('SELECT * FROM dena_registrations WHERE id = ANY($1::int[]) ORDER BY id', [list])).rows;
  const ok = rows.filter(r => r.reservation_status === 'active' && r.method === 'pickup' && !r.no_email);
  const skipped = rows.length - ok.length;
  let sent = 0, failed = 0, error = null;
  for (let i = 0; i < ok.length; i += 100) {
    const chunk = ok.slice(i, i + 100);
    const res = await mail.sendBatch(chunk.map(r => ({ to: r.email, msg: mail.readyForPickup(r) })));
    if (res.status === 'sent') { sent += chunk.length; await query('UPDATE dena_registrations SET ready_sent_at = now() WHERE id = ANY($1::int[])', [chunk.map(r => r.id)]); }
    else { failed += chunk.length; error = res.status === 'not_configured' ? 'Email is not set up (RESEND_API_KEY).' : res.error; }
  }
  if (sent || failed) await tx(c => audit(c, actor, 'ready_email', null, null, null,
    `"Ready for pickup" email: ${sent} sent${failed ? ', ' + failed + ' failed' : ''} — ${ok.map(r => r.confirmation).join(', ')}`.slice(0, 2000)));
  return { ok: !failed, sent, failed, skipped, error };
}

/* "Pickup today after 12:00 PM (confirm by 4 PM)" / "tomorrow at 12:00 PM (high demand)" — selected pickups only */
async function adminSendPickupNotice(ids, kind, actor) {
  if (!mail.PICKUP_NOTICE[kind]) throw Object.assign(new Error('Unknown email type.'), { status: 422 });
  const list = (Array.isArray(ids) ? ids : []).map(Number).filter(Number.isInteger).slice(0, 500);
  if (!list.length) throw Object.assign(new Error('Select at least one person.'), { status: 422 });
  const col = { urgent: 'pickup_urgent_sent_at', now: 'pickup_now_sent_at', today: 'pickup_today_sent_at', tomorrow: 'pickup_tomorrow_sent_at' }[kind];
  const rows = (await query('SELECT * FROM dena_registrations WHERE id = ANY($1::int[]) ORDER BY id', [list])).rows;
  const ok = rows.filter(r => r.reservation_status === 'active' && r.method === 'pickup' && !r.no_email);
  const skipped = rows.length - ok.length, now = new Date();
  let sent = 0, failed = 0, error = null;
  for (let i = 0; i < ok.length; i += 100) {
    const chunk = ok.slice(i, i + 100);
    const res = await mail.sendBatch(chunk.map(r => ({ to: r.email, msg: mail.pickupNotice(r, kind, now) })));
    if (res.status === 'sent') { sent += chunk.length; await query(`UPDATE dena_registrations SET ${col} = now() WHERE id = ANY($1::int[])`, [chunk.map(r => r.id)]); }
    else { failed += chunk.length; error = res.status === 'not_configured' ? 'Email is not set up (RESEND_API_KEY).' : res.error; }
  }
  const label = { urgent: '"URGENT: confirm pickup by 3 PM"', now: '"Ready for pickup now"', today: '"Pickup today after 12:00 PM (confirm by 4 PM)"', tomorrow: '"Pickup tomorrow at 12:00 PM (high demand)"' }[kind];
  if (sent || failed) await tx(c => audit(c, actor, 'pickup_' + kind + '_email', null, null, null,
    `${label} email: ${sent} sent${failed ? ', ' + failed + ' failed' : ''} — ${ok.map(r => r.confirmation).join(', ')}`.slice(0, 2000)));
  return { ok: !failed, sent, failed, skipped, error };
}

async function adminRestore(id, actor) {
  let out;
  try {
    out = await tx(async c => {
      const { s, remaining } = await lockSettings(c);
      const r = await getRow(c, id);
      if (r.reservation_status === 'active') throw Object.assign(new Error('This reservation is already active.'), { status: 409 });
      if (remaining <= 0) throw Object.assign(new Error('No trees are available to restore this reservation. Increase the inventory first.'), { status: 409 });
      const row = (await c.query(`UPDATE dena_registrations SET reservation_status='active', canceled_at=NULL, cancel_reason=NULL, canceled_by=NULL, updated_at=now() WHERE id=$1 RETURNING *`, [r.id])).rows[0];
      await audit(c, actor, 'restore', r.id, remaining, remaining - 1, r.confirmation);
      return { row, notices: await applyFlags(c, s, remaining - 1) };
    });
  } catch (e) {
    if (e.code === '23505') throw Object.assign(new Error('Another active reservation already uses this email, phone number or address.'), { status: 409 });
    throw e;
  }
  await sendInventoryNotices(out.notices);
  return { ok: true, registration: adminRow(out.row) };
}

async function adminSetInventory(total, reason, actor) {
  total = Number(total);
  if (!Number.isInteger(total) || total < 0 || total > 5000) throw Object.assign(new Error('Inventory must be a whole number.'), { status: 422 });
  if (!V.clean(reason)) throw Object.assign(new Error('Please enter a reason for the inventory change (it is recorded in the audit history).'), { status: 422 });
  const out = await tx(async c => {
    const { s, active, remaining } = await lockSettings(c);
    if (total < active) throw Object.assign(new Error(`Inventory can’t be lower than the ${active} active reservations. Cancel reservations first.`), { status: 409 });
    await c.query('UPDATE dena_settings SET total_inventory=$1, updated_at=now() WHERE id=1', [total]);
    const after = total - active;
    await audit(c, actor, 'inventory', null, remaining, after, `Total ${s.total_inventory} → ${total}: ${V.clean(reason, 300)}`);
    return { notices: await applyFlags(c, { ...s, total_inventory: total }, after) };
  });
  await sendInventoryNotices(out.notices);
  return { ok: true };
}

async function adminSetting(key, value, actor) {
  const col = { registrationOpen: 'registration_open', bannerEnabled: 'banner_enabled' }[key];
  if (!col) throw Object.assign(new Error('Unknown setting.'), { status: 422 });
  return tx(async c => {
    const { remaining } = await lockSettings(c);
    await c.query(`UPDATE dena_settings SET ${col}=$1, updated_at=now() WHERE id=1`, [!!value]);
    await audit(c, actor, key === 'registrationOpen' ? (value ? 'registration_reopened' : 'registration_closed') : (value ? 'banner_on' : 'banner_off'), null, remaining, remaining, null);
    return { ok: true };
  });
}

async function resetOrnamentFlag(c) {
  const n = +(await c.query(`SELECT count(*) n FROM dena_registrations WHERE ornament_selected AND reservation_status='active'`)).rows[0].n;
  if (n < EVENT.ornamentLimit) await c.query('UPDATE dena_settings SET ornaments_full_notified=false WHERE id=1 AND ornaments_full_notified');
  return n;
}

async function adminOrnamentSelect(id, selected, actor) {
  const out = await tx(async c => {
    const { s } = await lockSettings(c);
    const r = await getRow(c, id);
    if (selected) {
      if (r.reservation_status !== 'active') throw Object.assign(new Error('Only active reservations can receive an ornament.'), { status: 409 });
      if (r.ornament_selected) return { row: r };
      const n = +(await c.query(`SELECT count(*) n FROM dena_registrations WHERE ornament_selected AND reservation_status='active'`)).rows[0].n;
      if (n >= EVENT.ornamentLimit) throw Object.assign(new Error(`All ${EVENT.ornamentLimit} ornament recipients are already selected.`), { status: 409 });
      const row = (await c.query(`UPDATE dena_registrations SET ornament_selected=true, ornament_status='selected', updated_at=now() WHERE id=$1 RETURNING *`, [r.id])).rows[0];
      await audit(c, actor, 'ornament_select', r.id, null, null, `${r.confirmation} (${n + 1} of ${EVENT.ornamentLimit})`);
      let full = null;
      if (n + 1 >= EVENT.ornamentLimit && !s.ornaments_full_notified) {
        await c.query('UPDATE dena_settings SET ornaments_full_notified=true WHERE id=1');
        full = (await c.query(`SELECT * FROM dena_registrations WHERE ornament_selected AND reservation_status='active' ORDER BY id`)).rows;
      }
      return { row, full };
    }
    const row = (await c.query(`UPDATE dena_registrations SET ornament_selected=false, ornament_status='none', updated_at=now() WHERE id=$1 RETURNING *`, [r.id])).rows[0];
    await audit(c, actor, 'ornament_unselect', r.id, null, null, r.confirmation);
    await resetOrnamentFlag(c);
    return { row };
  });
  if (out.full) await mail.sendAdmin(mail.adminOrnamentsFull(out.full)).catch(() => {});
  return { ok: true, registration: adminRow(out.row) };
}

async function adminOrnamentUpdate(id, status, personalization, actor) {
  if (!ORNAMENT_STATUSES.includes(status) || status === 'none') throw Object.assign(new Error('Unknown ornament status.'), { status: 422 });
  return tx(async c => {
    const r = await getRow(c, id);
    if (!r.ornament_selected) throw Object.assign(new Error('Select this person as an ornament recipient first.'), { status: 409 });
    const p = personalization === undefined ? r.ornament_personalization : (V.clean(personalization, 500) || null);
    const row = (await c.query(`UPDATE dena_registrations SET ornament_status=$2, ornament_personalization=$3, updated_at=now() WHERE id=$1 RETURNING *`, [r.id, status, p])).rows[0];
    await audit(c, actor, 'ornament_status', r.id, null, null, `${r.confirmation}: ${status}`);
    return { ok: true, registration: adminRow(row) };
  });
}

/* Resend the confirmation email to everyone whose confirmation failed (skips never-email and canceled). One at a time, under the provider's rate limit. */
async function adminRetryFailed(actor) {
  const rows = (await query(`SELECT * FROM dena_registrations WHERE reservation_status = 'active' AND NOT no_email AND email_status <> 'sent' AND email_status NOT LIKE 'not sent%' ORDER BY id`)).rows;
  let sent = 0, failed = 0, lastError = null;
  for (const r of rows) {
    const res = await mail.send(r.email, mail.customerConfirmation(r));
    await query(`UPDATE dena_registrations SET email_status=$2, email_error=$3, update_sent_at = CASE WHEN $2 = 'sent' THEN now() ELSE update_sent_at END WHERE id=$1`,
      [r.id, res.status, res.status === 'sent' ? null : (res.error || null)]);
    if (res.status === 'sent') sent++; else { failed++; lastError = res.status === 'not_configured' ? 'Email is not set up (RESEND_API_KEY).' : res.error; }
    await new Promise(x => setTimeout(x, 150));
  }
  await tx(c => audit(c, actor, 'retry_failed_emails', null, null, null, `Confirmation emails retried: ${sent} sent${failed ? ', ' + failed + ' still failed' : ''}`));
  return { ok: !failed, sent, failed, error: lastError };
}

/* Mark one customer's email as received (e.g. sent by hand or confirmed by phone) — clears the "failed" mark. */
async function adminEmailOk(id, actor) {
  return tx(async c => {
    const r = await getRow(c, id);
    const row = (await c.query(`UPDATE dena_registrations SET email_status='sent', email_error=NULL, update_sent_at=COALESCE(update_sent_at, now()), updated_at=now() WHERE id=$1 RETURNING *`, [r.id])).rows[0];
    await audit(c, actor, 'email_ok', r.id, null, null, `${r.confirmation}: email marked as received`);
    return { ok: true, registration: adminRow(row) };
  });
}

/* Clear "failed" marks for everyone the email service shows as delivered (any Christmas in DENA email to that address). */
async function adminSyncEmails(actor) {
  const c = config();
  if (!c.resendKey) throw Object.assign(new Error('Email is not set up (RESEND_API_KEY).'), { status: 409 });
  const delivered = new Set();
  let after = null;
  for (let page = 0; page < 10; page++) {
    const url = (process.env.RESEND_API_URL || 'https://api.resend.com/emails') + '?limit=100' + (after ? '&after=' + encodeURIComponent(after) : '');
    const res = await fetch(url, { headers: { Authorization: 'Bearer ' + c.resendKey } });
    if (!res.ok) throw Object.assign(new Error(`Could not read the email log (HTTP ${res.status}).`), { status: 502 });
    const j = await res.json();
    const list = Array.isArray(j.data) ? j.data : [];
    for (const e of list) if (['delivered', 'opened', 'clicked'].includes(String(e.last_event || '').toLowerCase())) (e.to || []).forEach(t => delivered.add(String(t).toLowerCase().trim()));
    if (!j.has_more || !list.length) break;
    after = list[list.length - 1].id;
  }
  const rows = (await query(`SELECT * FROM dena_registrations WHERE email_status <> 'sent' AND NOT no_email`)).rows.filter(r => delivered.has(String(r.email).toLowerCase()));
  if (rows.length) {
    await query(`UPDATE dena_registrations SET email_status='sent', email_error=NULL, update_sent_at=COALESCE(update_sent_at, now()), updated_at=now() WHERE id = ANY($1::int[])`, [rows.map(r => r.id)]);
    await tx(cn => audit(cn, actor, 'email_sync', null, null, null, `Failed marks cleared (delivered per email log): ${rows.map(r => r.confirmation).join(', ')}`.slice(0, 2000)));
  }
  return { ok: true, cleared: rows.length, names: rows.map(r => r.first_name + ' ' + r.last_name) };
}

async function adminResend(id, actor) {
  const r = (await query('SELECT * FROM dena_registrations WHERE id=$1', [+id])).rows[0];
  if (!r) throw Object.assign(new Error('Registration not found.'), { status: 404 });
  if (r.no_email) throw Object.assign(new Error('This customer is set to never receive emails. Turn that off in their details first.'), { status: 409 });
  const res = await mail.send(r.email, mail.customerConfirmation(r));
  await query('UPDATE dena_registrations SET email_status=$2, email_error=$3 WHERE id=$1', [r.id, res.status, res.status === 'sent' ? null : (res.error || null)]);
  await query('INSERT INTO dena_audit (actor, action, registration_id, details) VALUES ($1,$2,$3,$4)', [actor, 'resend_email', r.id, `${r.confirmation}: ${res.status}`]);
  return { ok: res.status === 'sent', emailStatus: res.status };
}

const PURGE_PHRASE = 'DELETE ALL REGISTRATIONS';
async function adminPurge(confirmText, opts, actor) {
  if (confirmText !== PURGE_PHRASE) throw Object.assign(new Error(`Type ${PURGE_PHRASE} to confirm.`), { status: 422 });
  return tx(async c => {
    await lockSettings(c);
    const n = +(await c.query('SELECT count(*) n FROM dena_registrations')).rows[0].n;
    await c.query('TRUNCATE dena_registrations RESTART IDENTITY');
    await c.query('DELETE FROM dena_rate_limits');
    if (opts.launchReset) {
      await c.query('TRUNCATE dena_audit RESTART IDENTITY');
      await c.query(`UPDATE dena_settings SET total_inventory=$1, registration_open=true, banner_enabled=true, low_stock_notified=false, full_notified=false,
        ornaments_full_notified=false, updated_at=now() WHERE id=1`, [EVENT.initialInventory]);
    } else {
      await c.query('UPDATE dena_settings SET low_stock_notified=false, full_notified=false, ornaments_full_notified=false, updated_at=now() WHERE id=1');
    }
    const t = (await c.query('SELECT total_inventory FROM dena_settings WHERE id=1')).rows[0].total_inventory;
    await audit(c, actor, opts.launchReset ? 'launch_reset' : 'purge', null, null, t, `Deleted ${n} registration record(s)` + (opts.launchReset ? `; inventory reset to ${EVENT.initialInventory}` : ''));
    return { ok: true, deleted: n };
  });
}

/* ---------------- Delivery driver page (private link, read-only + "Delivered") ---------------- */
async function driverToken(regenerate) {
  const cur = (await query('SELECT driver_token FROM dena_settings WHERE id = 1')).rows[0];
  if (cur && cur.driver_token && !regenerate) return cur.driver_token;
  const t = crypto.randomBytes(18).toString('base64url');
  await query('UPDATE dena_settings SET driver_token = $1, updated_at = now() WHERE id = 1', [t]);
  return t;
}
async function driverOk(token) {
  const t = String(token || '');
  if (t.length < 16) return false;
  const cur = (await query('SELECT driver_token FROM dena_settings WHERE id = 1')).rows[0];
  if (!cur || !cur.driver_token) return false;
  const a = crypto.createHash('sha256').update(t).digest(), b = crypto.createHash('sha256').update(cur.driver_token).digest();
  return crypto.timingSafeEqual(a, b);
}
async function driverData() {
  const [regs, settings] = await Promise.all([query(`SELECT * FROM dena_registrations WHERE reservation_status = 'active' ORDER BY id`), query('SELECT * FROM dena_settings WHERE id = 1')]);
  const s = settings.rows[0], act = regs.rows;
  return {
    stats: { totalInventory: s.total_inventory, confirmed: act.length,
      completedPickups: act.filter(r => r.fulfillment_status === 'picked_up').length,
      deliveryRequests: act.filter(r => r.method === 'delivery').length,
      completedDeliveries: act.filter(r => r.fulfillment_status === 'delivered').length },
    // Pickups: name, ZIP, confirmation # and status only. Full details are sent only for delivery orders (matched by deliveryId).
    customers: act.map(r => ({ name: `${r.first_name} ${r.last_name}`, zip: r.zip, confirmation: r.confirmation, status: r.fulfillment_status, statusLabel: FULFILL_LABEL[r.fulfillment_status], ...(r.method === 'delivery' ? { deliveryId: r.id } : {}) })),
    registrations: act.filter(r => r.method === 'delivery').map(r => ({ id: r.id, confirmation: r.confirmation, name: `${r.first_name} ${r.last_name}`, phone: r.phone, zip: r.zip, method: r.method,
      address: mail.fullAddress(r), mapsLink: mail.mapsLink(r),
      distance: r.distance_miles, needsStand: !!r.needs_stand, standBowl: !!r.stand_bowl, status: r.fulfillment_status, statusLabel: FULFILL_LABEL[r.fulfillment_status], scheduledFor: r.delivery_scheduled_for,
      fulfilledAt: r.fulfilled_at })),
    messages: { everyone: mail.PICKUP_CONTACT }
  };
}
async function driverDelivered(id, undo) {
  const r = (await query('SELECT method, delivery_scheduled_for FROM dena_registrations WHERE id = $1', [+id])).rows[0];
  if (!r) throw Object.assign(new Error('Registration not found.'), { status: 404 });
  if (r.method !== 'delivery') throw Object.assign(new Error('This is a pickup reservation.'), { status: 422 });
  return adminSetFulfillment(id, undo ? (r.delivery_scheduled_for ? 'delivery_scheduled' : 'delivery_requested') : 'delivered', 'Delivery driver');
}
async function driverCsv() {
  // Pickups: name, ZIP, confirmation # and status only. Deliveries: everything the driver needs.
  const R = (await query(`SELECT * FROM dena_registrations WHERE reservation_status = 'active' ORDER BY id`)).rows;
  const rows = R.map(r => { const name = `${r.first_name} ${r.last_name}`;
    return r.method !== 'delivery' ? [name, r.zip, r.confirmation, FULFILL_LABEL[r.fulfillment_status], '', '', '', '', '']
      : [name, r.zip, r.confirmation, FULFILL_LABEL[r.fulfillment_status], 'Delivery', r.phone, mail.fullAddress(r), r.needs_stand ? (r.stand_bowl ? 'Stand + water bowl - collect $15' : 'Stand - collect $10') : 'No', r.delivery_scheduled_for]; });
  return [['Full Name', 'ZIP', 'Confirmation #', 'Status', 'Delivery', 'Phone', 'Delivery Address', 'Tree Stand', 'Scheduled For'], ...rows].map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

/* ---------------- CSV exports ---------------- */
const csvCell = v => { let s = v == null ? '' : v instanceof Date ? v.toISOString() : String(v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
const la = d => d ? new Date(d).toLocaleString('en-US', { timeZone: 'America/Los_Angeles' }) : '';
function statusLabel(r) { return r.reservation_status === 'canceled' ? 'Canceled' : 'Reserved'; }

async function exportCsv(type) {
  const R = (await query('SELECT * FROM dena_registrations ORDER BY id')).rows;
  let cols, rows;
  if (type === 'delivery') {
    rows = R.filter(r => r.method === 'delivery' && r.reservation_status === 'active');
    cols = [['Registration #', r => r.id], ['Confirmation #', r => r.confirmation], ['First Name', r => r.first_name], ['Last Name', r => r.last_name],
      ['Phone', r => r.phone], ['Email', r => r.email], ['Street Address', r => r.street], ['Apt/Unit', r => r.unit], ['City', r => r.city], ['State', r => r.state],
      ['ZIP', r => r.delivery_zip], ['Distance (mi)', r => r.distance_miles], ['Address Verified', r => r.address_verified === true ? 'Yes' : r.address_verified === false ? 'NO - check' : 'Admin entered'],
      ['Tree Stand (collect on delivery)', r => r.needs_stand ? (r.stand_bowl ? 'Stand + water bowl - collect $15' : 'Stand - collect $10') : 'No'], ['Map Link', r => mail.mapsLink(r)], ['Fulfillment Status', r => FULFILL_LABEL[r.fulfillment_status]], ['Scheduled For', r => r.delivery_scheduled_for],
      ['Contacted', r => la(r.contacted_at)], ['Internal Notes', r => r.notes]];
  } else if (type === 'ornament') {
    rows = R.filter(r => r.ornament_selected && r.reservation_status === 'active');
    cols = [['Registration #', r => r.id], ['Confirmation #', r => r.confirmation], ['First Name', r => r.first_name], ['Last Name', r => r.last_name],
      ['Phone', r => r.phone], ['Email', r => r.email], ['ZIP', r => r.zip], ['Ornament Status', r => r.ornament_status], ['Personalization', r => r.ornament_personalization], ['Internal Notes', r => r.notes]];
  } else {
    rows = R;
    cols = [['Registration #', r => r.id], ['Registered (Pacific)', r => la(r.created_at)], ['Confirmation #', r => r.confirmation], ['First Name', r => r.first_name],
      ['Last Name', r => r.last_name], ['Email', r => r.email], ['Phone', r => r.phone], ['ZIP', r => r.zip], ['Pickup/Delivery', r => r.method === 'delivery' ? 'Delivery' : 'Pickup'],
      ['Delivery Address', r => r.method === 'delivery' ? mail.fullAddress(r) : ''], ['Tree Stand', r => r.needs_stand ? (r.stand_bowl ? 'Stand + bowl $15' : 'Stand $10') : ''], ['Reservation Status', statusLabel], ['Fulfillment Status', r => FULFILL_LABEL[r.fulfillment_status]],
      ['Delivery Scheduled For', r => r.delivery_scheduled_for], ['Contacted', r => la(r.contacted_at)], ['Ornament Recipient', r => r.ornament_selected ? 'Yes' : ''],
      ['Ornament Status', r => r.ornament_selected ? r.ornament_status : ''], ['Confirmation Email', r => r.no_email ? 'never email' : r.email_status], ['Email Error', r => r.email_error], ['Canceled', r => la(r.canceled_at)], ['Canceled By', r => r.canceled_by], ['Cancel Reason', r => r.cancel_reason], ['Internal Notes', r => r.notes]];
  }
  return '﻿' + [cols.map(c => csvCell(c[0])).join(','), ...rows.map(r => cols.map(c => csvCell(c[1](r))).join(','))].join('\r\n') + '\r\n';
}

module.exports = { register, publicStatus, adminList, adminUpdate, adminSetFulfillment, adminContacted, adminCancel, adminReplace, adminNoEmail, adminRetryFailed, adminEmailOk, adminSyncEmails, adminDelete, adminSendUpdate, adminSendReady, adminSendPickupNotice, adminSendReceived, adminRestore, adminSetInventory,
  adminSetting, adminOrnamentSelect, adminOrnamentUpdate, adminResend, adminPurge, exportCsv, driverToken, driverOk, driverData, driverDelivered, driverCsv, PURGE_PHRASE, FULFILL_LABEL, publicView };
