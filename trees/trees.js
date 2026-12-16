/* Christmas in DENA — registration page. The server decides everything (availability, validation, inventory);
   this script only shows the right state and submits the form. No inventory numbers are ever shown. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const form = $('regForm'), btn = $('submitBtn');
  const STATES = ['stLoading', 'stUnavailable', 'stClosed', 'stForm', 'stDone'];
  const URL_PUBLIC = 'https://waynesfashion.com/trees';
  const store = { get: (s, k) => { try { return window[s].getItem(k); } catch { return null; } }, set: (s, k, v) => { try { window[s].setItem(k, v); } catch {} }, del: (s, k) => { try { window[s].removeItem(k); } catch {} } };
  let shownAt = 0, turnstileToken = '', siteKey = null;

  function show(id) { STATES.forEach(s => { $(s).hidden = s !== id; }); }
  function setCta(open) { $('ctaGroup').hidden = !open; $('ctaBtn').hidden = !open; }

  /* ---------- Directions: open the visitor's maps app ---------- */
  const ADDR = '2308 N Lincoln Ave, Altadena, CA 91001';
  const ua = navigator.userAgent || '';
  const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  document.querySelectorAll('.dir-link').forEach(a => {
    if (isIOS) { a.href = 'https://maps.apple.com/?daddr=' + encodeURIComponent(ADDR) + '&dirflg=d'; a.removeAttribute('target'); }
    else if (isAndroid) { a.href = 'geo:0,0?q=' + encodeURIComponent(ADDR); a.removeAttribute('target'); }
  });

  /* ---------- Share / copy ---------- */
  $('copyBtn').onclick = async () => {
    let ok = false;
    try { await navigator.clipboard.writeText(URL_PUBLIC); ok = true; }
    catch { const t = document.createElement('textarea'); t.value = URL_PUBLIC; t.setAttribute('readonly', ''); t.style.position = 'fixed'; t.style.opacity = '0'; document.body.appendChild(t); t.select(); try { ok = document.execCommand('copy'); } catch {} t.remove(); }
    $('copyMsg').textContent = ok ? 'Link copied: waynesfashion.com/trees' : 'Copy this link: ' + URL_PUBLIC;
  };
  $('shareBtn').onclick = async () => {
    const data = { title: 'Christmas in DENA — Free Christmas Trees', text: 'Free Christmas trees for DENA residents from My TRIBE Rise & Wayne’s Fashion. One per household — register here:', url: URL_PUBLIC };
    if (navigator.share) { try { await navigator.share(data); } catch {} return; }
    $('copyBtn').click();
  };

  /* ---------- Status ---------- */
  async function loadStatus() {
    show('stLoading');
    const saved = store.get('localStorage', 'dena_confirmation');
    try {
      const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 9000);
      const r = await fetch('/api/trees/status', { cache: 'no-store', signal: ctl.signal });
      clearTimeout(t);
      const j = await r.json();
      if (!r.ok || typeof j.open !== 'boolean') throw new Error('status');
      siteKey = j.turnstileSiteKey;
      setCta(j.open && !saved);
      if (saved) { try { return renderDone(JSON.parse(saved), null); } catch { store.del('localStorage', 'dena_confirmation'); } }
      if (j.open) openForm(); else show('stClosed');
    } catch {
      setCta(false);
      if (saved) { try { return renderDone(JSON.parse(saved), null); } catch {} }
      show('stUnavailable');
    }
  }
  $('retryBtn').onclick = loadStatus;

  function openForm() {
    show('stForm');
    shownAt = Date.now();
    if (!store.get('sessionStorage', 'dena_idem')) store.set('sessionStorage', 'dena_idem', newKey());
    if (siteKey && !window.turnstile) {
      window.denaTs = () => window.turnstile.render('#turnstile', { sitekey: siteKey, callback: t => { turnstileToken = t; }, 'expired-callback': () => { turnstileToken = ''; } });
      const s = document.createElement('script'); s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?onload=denaTs'; s.async = true; document.head.appendChild(s);
    }
  }
  function newKey() { return (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12)); }

  /* ---------- Delivery toggle ---------- */
  function method() { return (form.querySelector('input[name=method]:checked') || {}).value || 'pickup'; }
  function syncMethod() {
    const d = method() === 'delivery';
    $('deliveryBox').hidden = !d;
    ['street', 'city', 'state', 'deliveryZip'].forEach(n => { form[n].required = d; });
    if (d && !form.deliveryZip.value && /^\d{5}$/.test(form.zip.value.trim())) form.deliveryZip.value = form.zip.value.trim();
    if (!d) $('areaAlert').textContent = '';
  }
  form.querySelectorAll('input[name=method]').forEach(r => r.addEventListener('change', syncMethod));
  function stand() { return (form.querySelector('input[name=needsStand]:checked') || {}).value || ''; }
  function syncStand() { const y = stand() === 'yes' || stand() === 'bowl';
    $('standAckText').innerHTML = stand() === 'bowl' ? 'I understand that I will pay <b>$15</b> for the tree stand + water bowl upon delivery.' : 'I understand that I will pay <b>$10</b> for the tree stand upon delivery.'; $('standAckBox').hidden = !y; form.standAck.required = y && method() === 'delivery'; if (!y) form.standAck.checked = false; }
  form.querySelectorAll('input[name=needsStand]').forEach(r => r.addEventListener('change', syncStand));
  syncMethod();

  /* ---------- Phone formatting (as you type) ---------- */
  form.phone.addEventListener('input', () => {
    let d = form.phone.value.replace(/\D/g, ''); if (d.length === 11 && d[0] === '1') d = d.slice(1);
    if (d.length > 10) return;
    const f = d.length > 6 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : d.length > 3 ? `(${d.slice(0, 3)}) ${d.slice(3)}` : d;
    if (f !== form.phone.value && document.activeElement === form.phone && form.phone.selectionStart === form.phone.value.length) form.phone.value = f;
  });

  /* ---------- Validation messages ---------- */
  const FIELDS = ['firstName', 'lastName', 'email', 'phone', 'zip', 'method', 'street', 'unit', 'city', 'state', 'deliveryZip', 'needsStand', 'standAck', 'acknowledged'];
  function clearErrors() {
    FIELDS.forEach(f => { const e = $('e-' + f); if (e) e.textContent = ''; const el = form[f]; if (el && el.setAttribute) el.removeAttribute('aria-invalid'); });
    $('formAlert').textContent = ''; $('areaAlert').textContent = '';
  }
  function showErrors(errors) {
    let first = null;
    for (const [f, msg] of Object.entries(errors)) {
      const e = $('e-' + f); if (e) e.textContent = msg;
      const el = form[f]; if (el && el.setAttribute) { el.setAttribute('aria-invalid', 'true'); first = first || el; }
    }
    if (first && first.focus) first.focus({ preventScroll: false });
  }
  function clientCheck(d) {
    const e = {};
    if (!d.firstName) e.firstName = 'Please enter your first name.';
    if (!d.lastName) e.lastName = 'Please enter your last name.';
    if (!d.email) e.email = 'Please enter your email address.'; else if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(d.email)) e.email = 'Please enter a valid email address (example: name@email.com).';
    const ph = d.phone.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
    if (!d.phone) e.phone = 'Please enter your phone number.'; else if (ph.length !== 10) e.phone = 'Please enter a valid 10-digit U.S. phone number.';
    if (!d.zip) e.zip = 'Please enter your ZIP code.'; else if (!/^\d{5}(-\d{4})?$/.test(d.zip)) e.zip = 'Please enter a valid 5-digit ZIP code.';
    if (d.method === 'delivery') {
      if (!d.street) e.street = 'Please enter your street address.';
      if (!d.city) e.city = 'Please enter your city.';
      if (!d.state) e.state = 'Please enter your state.';
      if (!d.deliveryZip) e.deliveryZip = 'Please enter the delivery ZIP code.'; else if (!/^\d{5}(-\d{4})?$/.test(d.deliveryZip)) e.deliveryZip = 'Please enter a valid 5-digit ZIP code.';
      if (!d.needsStand) e.needsStand = 'Please tell us if you need a tree stand.';
      else if (d.needsStand !== 'no' && !d.standAck) e.standAck = `Please check the box to confirm you will pay ${d.needsStand === 'bowl' ? '$15 for the stand + water bowl' : '$10 for the stand'} upon delivery.`;
    }
    if (!d.acknowledged) e.acknowledged = 'Please check the box to confirm you understand the giveaway terms.';
    return e;
  }

  /* ---------- Submit ---------- */
  let busy = false;
  form.addEventListener('submit', async ev => {
    ev.preventDefault();
    if (busy) return;
    clearErrors();
    const v = n => (form[n].value || '').trim();
    const d = { firstName: v('firstName'), lastName: v('lastName'), email: v('email'), phone: v('phone'), zip: v('zip'), method: method(),
      street: v('street'), unit: v('unit'), city: v('city'), state: v('state'), deliveryZip: v('deliveryZip'), needsStand: stand(), standAck: form.standAck.checked, acknowledged: form.acknowledged.checked,
      website: form.website.value, elapsedMs: Date.now() - shownAt, idempotencyKey: store.get('sessionStorage', 'dena_idem') || newKey(), turnstileToken };
    const errs = clientCheck(d);
    if (Object.keys(errs).length) { $('formAlert').textContent = 'Please correct the highlighted fields.'; return showErrors(errs); }
    if (siteKey && !turnstileToken) { $('formAlert').textContent = 'Please complete the “verify you are human” check below.'; return; }
    if (d.elapsedMs < 2600) { await new Promise(r => setTimeout(r, 2600 - d.elapsedMs)); d.elapsedMs = Date.now() - shownAt; }

    busy = true; btn.disabled = true; btn.classList.add('busy'); btn.querySelector('.lbl').textContent = 'Reserving your tree…';
    let r, j = {};
    try {
      const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 30000);
      r = await fetch('/api/trees/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d), signal: ctl.signal });
      clearTimeout(t);
      try { j = await r.json(); } catch {}
    } catch {
      r = null;
    } finally {
      busy = false; btn.disabled = false; btn.classList.remove('busy'); btn.querySelector('.lbl').textContent = 'CLAIM MY FREE CHRISTMAS TREE';
      if (window.turnstile && siteKey) { try { window.turnstile.reset('#turnstile'); } catch {} turnstileToken = ''; }
    }
    if (!r) { $('formAlert').textContent = 'We couldn’t reach the server. Please check your connection and press the button again — your information is still filled in.'; return focusAlert(); }
    if (r.ok && j.ok) {
      store.del('sessionStorage', 'dena_idem');
      const rec = Object.assign({}, j.registration);
      store.set('localStorage', 'dena_confirmation', JSON.stringify(rec));
      setCta(false);
      return renderDone(rec, j.emailStatus, d.email);
    }
    switch (j.code) {
      case 'INVALID': $('formAlert').textContent = j.error || 'Please correct the highlighted fields.'; return showErrors(j.errors || {});
      case 'OUTSIDE_AREA': {
        const a = $('areaAlert');
        a.innerHTML = '';
        a.append(document.createTextNode('We’re sorry, your address is outside our current delivery area. You may still register for pickup.'));
        const b = document.createElement('button'); b.type = 'button'; b.className = 'btn btn-green'; b.textContent = 'Switch to Pickup';
        b.onclick = () => { form.querySelector('input[value=pickup]').checked = true; syncMethod(); form.querySelector('input[value=pickup]').focus(); };
        a.append(document.createElement('br'), b);
        return a.scrollIntoView({ block: 'center' });
      }
      case 'ADDRESS_NOT_FOUND': $('areaAlert').textContent = j.error; return showErrors(j.errors || {});
      case 'CLOSED': setCta(false); show('stClosed'); return $('register').scrollIntoView();
      default:
        $('formAlert').textContent = j.error || 'Something went wrong and nothing was reserved. Please try again, or call or text 310-936-1893.';
        return focusAlert();
    }
  });
  function focusAlert() { $('formAlert').scrollIntoView({ block: 'center' }); }

  /* ---------- Confirmation ---------- */
  function renderDone(rec, emailStatus, email) {
    $('dName').textContent = rec.firstName + ' ' + rec.lastName;
    $('dConf').textContent = rec.confirmation;
    $('dStatus').textContent = rec.status || 'Reserved';
    $('dMethod').textContent = rec.method === 'delivery' ? 'Delivery (we will contact you)' : 'Pickup';
    $('dPickup').hidden = rec.method !== 'pickup';
    $('dDelivery').hidden = rec.method !== 'delivery';
    $('dGot').innerHTML = rec.method === 'delivery' ? '✅ <b>We got your reservation!</b> Our delivery driver will contact you to schedule your delivery date and time.'
      : '✅ <b>We got your reservation!</b> We will contact you once your tree is available for pickup. Please wait to hear from us before coming to pick it up.';
    $('dStand').hidden = !(rec.method === 'delivery' && rec.needsStand);
    $('dStand').innerHTML = rec.standBowl ? '<b>🎄 Tree stand + water bowl requested: $15, paid upon delivery.</b>' : '<b>🎄 Tree stand requested: $10, paid upon delivery.</b>';
    $('dEmail').textContent = emailStatus === 'sent' ? `A confirmation email has been sent to ${email}.`
      : emailStatus ? 'Your reservation is confirmed. If you don’t receive a confirmation email, this page is your confirmation.' : '';
    show('stDone');
    if (emailStatus !== null) requestAnimationFrame(() => { $('register').scrollIntoView({ block: 'start', behavior: 'instant' }); $('doneTitle').focus({ preventScroll: true }); });
  }
  $('newReg').onclick = () => {
    if (!confirm('Start a new registration for a different household? (One Christmas tree per household.)')) return;
    store.del('localStorage', 'dena_confirmation'); form.reset(); syncMethod(); loadStatus();
  };

  loadStatus();
})();
