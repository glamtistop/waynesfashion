/* Input validation, normalization (duplicate detection) and delivery-radius geocoding. */
const { EVENT } = require('./config');

const clean = (v, max = 120) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

function normEmail(e) {
  let [local, domain] = String(e).trim().toLowerCase().split('@');
  if (!domain) return String(e).trim().toLowerCase();
  local = local.split('+')[0];
  if (domain === 'googlemail.com') domain = 'gmail.com';
  if (domain === 'gmail.com') local = local.replace(/\./g, '');
  return local + '@' + domain;
}

function normPhone(p) {
  let d = String(p).replace(/\D/g, '');
  if (d.length === 11 && d[0] === '1') d = d.slice(1);
  return d;
}
const fmtPhone = d => `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;

const ABBR = { street: 'st', avenue: 'ave', av: 'ave', boulevard: 'blvd', road: 'rd', drive: 'dr', lane: 'ln', court: 'ct', place: 'pl',
  terrace: 'ter', circle: 'cir', highway: 'hwy', parkway: 'pkwy', way: 'way', north: 'n', south: 's', east: 'e', west: 'w',
  apartment: '', apt: '', unit: '', suite: '', ste: '', number: '', no: '' };
function normAddress(street, unit, zip) {
  const words = s => String(s || '').toLowerCase().replace(/#/g, ' ').replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean).map(w => (w in ABBR ? ABBR[w] : w)).filter(Boolean);
  return [...words(street), '|', ...words(unit), '|', String(zip || '').slice(0, 5)].join(' ');
}

const EMAIL_RE = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[a-z]{2,}$/i;
const NAME_RE = /^[\p{L}\p{M}' .\-]{1,50}$/u;

/* Returns { ok, errors, value } — errors keyed by form field name. */
function validateRegistration(b) {
  const errors = {};
  const v = {
    firstName: clean(b.firstName, 50), lastName: clean(b.lastName, 50), email: clean(b.email, 254).toLowerCase(),
    phoneRaw: clean(b.phone, 30), zip: clean(b.zip, 10), method: b.method === 'delivery' ? 'delivery' : 'pickup',
    street: clean(b.street, 120), unit: clean(b.unit, 30), city: clean(b.city, 60), state: clean(b.state, 30), deliveryZip: clean(b.deliveryZip, 10),
    needsStand: b.needsStand === 'yes' || b.needsStand === 'bowl' || b.needsStand === true, standBowl: b.needsStand === 'bowl', standAck: b.standAck === true || b.standAck === 'true' || b.standAck === 'on',
    acknowledged: b.acknowledged === true || b.acknowledged === 'true' || b.acknowledged === 'on'
  };
  if (!v.firstName) errors.firstName = 'Please enter your first name.';
  else if (!NAME_RE.test(v.firstName)) errors.firstName = 'Please use letters only.';
  if (!v.lastName) errors.lastName = 'Please enter your last name.';
  else if (!NAME_RE.test(v.lastName)) errors.lastName = 'Please use letters only.';
  if (!v.email) errors.email = 'Please enter your email address.';
  else if (!EMAIL_RE.test(v.email)) errors.email = 'Please enter a valid email address (example: name@email.com).';
  const ph = normPhone(v.phoneRaw);
  if (!v.phoneRaw) errors.phone = 'Please enter your phone number.';
  else if (ph.length !== 10 || /^[01]/.test(ph)) errors.phone = 'Please enter a valid 10-digit U.S. phone number.';
  if (!v.zip) errors.zip = 'Please enter your ZIP code.';
  else if (!/^\d{5}(-\d{4})?$/.test(v.zip)) errors.zip = 'Please enter a valid 5-digit ZIP code.';
  if (b.method !== 'pickup' && b.method !== 'delivery') errors.method = 'Please choose pickup or delivery.';
  if (v.method === 'delivery') {
    if (!v.street) errors.street = 'Please enter your street address.';
    else if (!/\d/.test(v.street) || v.street.length < 5) errors.street = 'Please enter your full street address, including the house number.';
    if (!v.city) errors.city = 'Please enter your city.';
    if (!v.state) errors.state = 'Please enter your state.';
    else if (!/^(ca|calif\.?|california)$/i.test(v.state)) errors.state = 'Delivery is only available in Altadena and nearby California communities.';
    if (!v.deliveryZip) errors.deliveryZip = 'Please enter the delivery ZIP code.';
    else if (!/^\d{5}(-\d{4})?$/.test(v.deliveryZip)) errors.deliveryZip = 'Please enter a valid 5-digit ZIP code.';
    if (!['yes', 'bowl', 'no'].includes(b.needsStand) && typeof b.needsStand !== 'boolean') errors.needsStand = 'Please tell us if you need a tree stand.';
    else if (v.needsStand && !v.standAck) errors.standAck = `Please check the box to confirm you will pay ${v.standBowl ? '$15 for the stand + water bowl' : '$10 for the stand'} upon delivery.`;
  } else { v.needsStand = false; v.standBowl = false; }
  if (!v.acknowledged) errors.acknowledged = 'Please check the box to confirm you understand the giveaway terms.';
  v.zip = v.zip.slice(0, 5); v.deliveryZip = v.deliveryZip.slice(0, 5);
  if (v.method === 'delivery') v.state = 'CA';
  v.phoneNorm = ph; v.phone = ph.length === 10 ? fmtPhone(ph) : v.phoneRaw;
  v.emailNorm = normEmail(v.email);
  v.addressNorm = v.method === 'delivery' ? normAddress(v.street, v.unit, v.deliveryZip) : null;
  return { ok: Object.keys(errors).length === 0, errors, value: v };
}

function milesBetween(lat1, lng1, lat2, lng2) {
  const R = 3958.7613, rad = x => x * Math.PI / 180;
  const dLat = rad(lat2 - lat1), dLng = rad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

async function fetchJson(url, ms, headers = {}) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctl.signal, headers });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}

/* -> {status:'found', lat, lng, source, matched} | {status:'not_found'} | {status:'unavailable'} */
async function geocode(street, city, state, zip, fetcher = fetchJson) {
  const one = `${street}, ${city}, ${state} ${zip}`;
  let answered = false;
  try {
    const j = await fetcher((process.env.CENSUS_GEOCODER_URL || 'https://geocoding.geo.census.gov/geocoder/locations/onelineaddress') + '?benchmark=Public_AR_Current&format=json&address=' + encodeURIComponent(one), 6000);
    answered = true;
    const m = j && j.result && j.result.addressMatches && j.result.addressMatches[0];
    if (m) return { status: 'found', lat: +m.coordinates.y, lng: +m.coordinates.x, source: 'census', matched: m.matchedAddress };
  } catch (e) { /* fall through to OSM */ }
  try {
    const j = await fetcher((process.env.NOMINATIM_URL || 'https://nominatim.openstreetmap.org/search') + '?format=jsonv2&limit=1&countrycodes=us&addressdetails=0&q=' + encodeURIComponent(one), 5000,
      { 'User-Agent': 'WaynesFashion-ChristmasInDena/1.0 (orders@waynesfashion.com)', 'Accept-Language': 'en' });
    answered = true;
    if (Array.isArray(j) && j[0] && j[0].lat) return { status: 'found', lat: +j[0].lat, lng: +j[0].lon, source: 'osm', matched: j[0].display_name };
  } catch (e) { /* unavailable */ }
  return { status: answered ? 'not_found' : 'unavailable' };
}

function checkRadius(geo) {
  const miles = milesBetween(EVENT.pickupLat, EVENT.pickupLng, geo.lat, geo.lng);
  return { miles: Math.round(miles * 100) / 100, inside: miles <= EVENT.deliveryRadiusMiles };
}

/* Can this email address receive mail? Looks up the domain's mail servers (MX, then A records).
   Returns false only when the domain definitely can't receive mail; DNS trouble never blocks a registration. */
async function emailDomainOk(email, resolver) {
  const domain = String(email || '').split('@')[1];
  if (!domain) return false;
  const dns = resolver || require('dns').promises;
  const withTimeout = p => Promise.race([p, new Promise((_, j) => setTimeout(() => j(Object.assign(new Error('timeout'), { code: 'ETIMEOUT' })), 3000))]);
  const dead = e => e && (e.code === 'ENOTFOUND' || e.code === 'ENODATA' || e.code === 'NXDOMAIN');
  try {
    const mx = await withTimeout(dns.resolveMx(domain));
    if (mx.length && mx.every(m => !m.exchange || m.exchange === '.')) return false; // "null MX": domain says it takes no mail
    if (mx.length) return true;
  } catch (e) { if (!dead(e)) return true; }
  try { const a = await withTimeout(dns.resolve4(domain)); return a.length > 0; }
  catch (e) { return !dead(e); }
}
module.exports = { emailDomainOk, clean, normEmail, normPhone, fmtPhone, normAddress, validateRegistration, milesBetween, geocode, checkRadius };
