/* Christmas in DENA — admin dashboard. Every action is authorized and validated by /api/trees/admin on the server. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const FUL = { awaiting_pickup: 'Awaiting Pickup', delivery_requested: 'Delivery Requested', delivery_scheduled: 'Delivery Scheduled', picked_up: 'Picked Up', delivered: 'Delivered' };
  const ORN = { none: '—', selected: 'Selected', contacted: 'Contacted', personalization_received: 'Personalization received', in_production: 'In production', completed: 'Completed / delivered' };
  const LINK = 'https://waynesfashion.com/trees';
  let data = null, sortK = 'id', sortDir = 1, openId = null;
  const selected = new Set(); // ids ticked for the "ready for pickup" email

  const fmtDate = d => d ? new Date(d).toLocaleString('en-US', { timeZone: 'America/Los_Angeles', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
  const addr = r => [r.street, r.unit, r.city && `${r.city}, ${r.state || 'CA'} ${r.delivery_zip || ''}`].filter(Boolean).join(', ');
  const mapUrl = r => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(addr(r));
  const tel = p => 'tel:' + String(p || '').replace(/[^\d+]/g, '');

  let msgT;
  function toast(t, isErr, ok) { const m = $('msg'); m.textContent = t; m.className = 'msg' + (isErr ? ' e' : ok ? ' ok' : ''); m.hidden = false; clearTimeout(msgT); msgT = setTimeout(() => { m.hidden = true; }, isErr || ok ? 6000 : 2800); }
  /* message after saving a fulfillment change; pickups/deliveries email the admins automatically */
  function savedMsg(r, status, j) {
    const name = `${r.first_name} ${r.last_name}`, done = status === 'picked_up' || status === 'delivered';
    const mail = '';
    toast(`✅ Changes saved — ${name}: ${FUL[status]}.${mail}`, false, true);
  }

  async function api(action, body = {}) {
    let r, j = {};
    try {
      r = await fetch('/api/trees/admin', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...body }) });
      try { j = await r.json(); } catch {}
    } catch { throw new Error('Network error — check your connection and try again.'); }
    if (r.status === 401 && action !== 'login') { showLogin(); throw new Error(j.error || 'Please sign in again.'); }
    if (!r.ok) throw new Error(j.error || 'Request failed.');
    return j;
  }
  async function act(action, body, okMsg) {
    try { const j = await api(action, body); if (okMsg) toast(okMsg); await load(); return j; }
    catch (e) { toast(e.message, true); throw e; }
  }

  /* ---------- Auth ---------- */
  function showLogin() { $('appView').hidden = true; $('loginView').hidden = false; $('lpw').focus(); }
  $('loginForm').onsubmit = async e => {
    e.preventDefault(); $('loginErr').textContent = '';
    try { await api('login', { password: $('lpw').value, name: $('lname').value }); $('lpw').value = ''; start(); }
    catch (er) { $('loginErr').textContent = er.message; }
  };
  $('logoutBtn').onclick = async () => { try { await api('logout'); } catch {} location.reload(); };

  async function start() {
    try { const me = await api('me'); $('who').textContent = 'Signed in as ' + me.name; $('loginView').hidden = true; $('appView').hidden = false; await load(); driverLink(false); }
    catch (e) { if (!$('loginView').hidden) return; showLogin(); if (!/sign in/i.test(e.message)) $('loginErr').textContent = e.message; }
  }

  /* ---------- Load + render ---------- */
  async function load() {
    data = await api('list');
    render();
    if (openId != null && $('dlg').open) detail(openId);
  }
  $('refreshBtn').onclick = () => load().then(() => toast('Updated')).catch(e => toast(e.message, true));
  setInterval(() => { if (!document.hidden && !$('appView').hidden && !$('dlg').open) load().catch(() => {}); }, 30000);
  /* coming back to the tab/app: show the latest right away */
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !$('appView').hidden && !$('dlg').open) load().catch(() => {}); });

  function render() {
    const s = data.stats, st = data.settings;
    const tiles = [
      ['Total Christmas tree inventory', s.totalInventory, 'hl'], ['Confirmed reservations', s.confirmed],
      ['Delivery requests', s.deliveryRequests], ['Completed pickups', s.completedPickups], ['Completed deliveries', s.completedDeliveries],
      ['Custom ornament recipients selected', `${s.ornamentsSelected} of ${s.ornamentLimit}`]
    ];
    if (s.emailFailures) tiles.push(['Confirmation emails failed — tap to see who', s.emailFailures, 'warn tap', 'failed']);
    $('retryBar').hidden = !s.emailFailures;
    $('retryBtn').textContent = `📧 Retry all ${s.emailFailures} failed confirmation email${s.emailFailures === 1 ? '' : 's'}`;
    $('stats').innerHTML = tiles.map(([l, n, c, k]) => `<div class="stat ${c || ''}" ${k ? `data-show="${k}" role="button" tabindex="0"` : ''}><div class="n">${esc(n)}</div><div class="l">${esc(l)}</div></div>`).join('');
    $('openPill').textContent = st.open ? 'OPEN' : 'CLOSED'; $('openPill').className = 'pill ' + (st.open ? 'open' : 'closed');
    $('openWhy').textContent = st.open ? '' : (!st.registrationOpen ? '(closed manually)' : '(all trees claimed)');
    $('toggleOpen').textContent = st.registrationOpen ? 'Close registration manually' : 'Reopen registration';
    $('toggleOpen').className = 'btn ' + (st.registrationOpen ? 'r' : 'p');
    $('toggleBanner').textContent = st.bannerEnabled ? 'Hide homepage banner' : 'Show homepage banner';
    if (document.activeElement !== $('invTotal')) $('invTotal').value = s.totalInventory;
    const nu = s.updateNotSent || 0;
    $('updSend').textContent = nu ? `Send to ${nu} ${nu === 1 ? 'person' : 'people'} who haven't gotten it` : '✅ Everyone has been emailed';
    $('updSend').disabled = !nu;
    renderRows();
    $('audit').innerHTML = data.audit.length ? data.audit.map(a => `<div><b>${esc(fmtDate(a.created_at))}</b> · ${esc(a.actor)} · ${esc(a.action.replace(/_/g, ' '))}${a.inventory_before != null ? ` · remaining ${esc(a.inventory_before)} → ${esc(a.inventory_after)}` : ''}${a.details ? ` · <span class="muted">${esc(a.details)}</span>` : ''}</div>`).join('') : '<p class="muted">No activity yet.</p>';
  }

  function filtered() {
    const q = $('q').value.trim().toLowerCase(), m = $('fMethod').value, rs = $('fRes').value, f = $('fFul').value, o = $('fOrn').value, em = $('fEm').value;
    const qd = q.replace(/\D/g, '');
    return data.registrations.filter(r => {
      if (m && r.method !== m) return false;
      if (rs && r.reservation_status !== rs) return false;
      if (f && r.fulfillment_status !== f) return false;
      if (em === 'failed' && !(r.email_status === 'failed' && !r.no_email)) return false;
      if (em === 'never' && !r.no_email) return false;
      if (o === 'yes' && !r.ornament_selected) return false;
      if (o === 'no' && r.ornament_selected) return false;
      if (!q) return true;
      const hay = [r.id, r.confirmation, r.first_name, r.last_name, r.first_name + ' ' + r.last_name, r.email, r.phone, r.zip, addr(r), r.notes].join(' ').toLowerCase();
      /* every word must match, so "smith john" or "jo smi" finds John Smith */
      return q.split(/\s+/).every(w => hay.includes(w)) || (qd.length >= 3 && String(r.phone).replace(/\D/g, '').includes(qd));
    }).sort((a, b) => {
      let x = a[sortK], y = b[sortK];
      if (sortK === 'street') { x = addr(a); y = addr(b); }
      x = x == null ? '' : x; y = y == null ? '' : y;
      return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true })) * sortDir;
    });
  }
  function renderRows() {
    const list = filtered();
    $('count').textContent = `${list.length} of ${data.registrations.length} registration${data.registrations.length === 1 ? '' : 's'}`;
    const vis = list.filter(canReady);
    $('selAll').checked = vis.length > 0 && vis.every(r => selected.has(r.id));
    $('selAll').indeterminate = !$('selAll').checked && vis.some(r => selected.has(r.id));
    selBar();
    $('rows').innerHTML = list.length ? list.map(r => `<tr data-id="${r.id}" class="${r.reservation_status === 'canceled' ? 'cx' : ''}${selected.has(r.id) ? ' sel' : ''}" tabindex="0">
      <td class="selc" onclick="event.stopPropagation()">${canReady(r) ? `<input type="checkbox" data-sel="${r.id}" ${selected.has(r.id) ? 'checked' : ''} aria-label="Select ${esc(r.first_name + ' ' + r.last_name)}">` : ''}</td>
      <td><b>${esc(r.first_name)} ${esc(r.last_name)}</b>${r.no_email ? '<br><span class="nomail">📵 Never email</span>' : r.email_status === 'failed' ? `<br><span class="efail" title="${esc(r.email_error || '')}">⚠ Email failed to ${esc(r.email)}</span>` : ''}${r.pickup_urgent_sent_at ? `<br><span class="rdy">🚨 Urgent 3 PM email sent ${esc(fmtDate(r.pickup_urgent_sent_at))}</span>` : ''}${r.pickup_now_sent_at ? `<br><span class="rdy">✉ Pickup-now email sent ${esc(fmtDate(r.pickup_now_sent_at))}</span>` : ''}${r.pickup_today_sent_at ? `<br><span class="rdy">✉ Today pickup email sent ${esc(fmtDate(r.pickup_today_sent_at))}</span>` : ''}${r.pickup_tomorrow_sent_at ? `<br><span class="rdy">✉ Tomorrow 12 PM email sent ${esc(fmtDate(r.pickup_tomorrow_sent_at))}</span>` : ''}${r.ready_sent_at ? `<br><span class="rdy" title="Ready-for-pickup email sent ${esc(fmtDate(r.ready_sent_at))}">✉ Ready email sent ${esc(fmtDate(r.ready_sent_at))}</span>` : ''}</td>
      <td class="nw">${pickedCell(r)}</td>
      <td class="nw"><b>${r.id}</b><br><span class="muted">${esc(r.confirmation)}</span></td>
      <td class="nw">${esc(fmtDate(r.created_at))}</td>
      <td><a href="mailto:${esc(r.email)}" onclick="event.stopPropagation()">${esc(r.email)}</a></td>
      <td class="nw"><a href="${esc(tel(r.phone))}" onclick="event.stopPropagation()">${esc(r.phone)}</a></td>
      <td>${esc(r.zip)}</td>
      <td>${r.method === 'delivery' ? '🚚 Delivery' + (r.needs_stand ? `<br><b class="stand">${r.stand_bowl ? '+ Stand & bowl $15' : '+ Stand $10'}</b>` : '') : '🎄 Pickup'}</td>
      <td>${r.method === 'delivery' ? `<a href="${esc(mapUrl(r))}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()">${esc(addr(r))}</a>${r.distance_miles != null ? ` <span class="muted">(${esc(r.distance_miles)} mi)</span>` : ''}${r.address_verified === false ? ' <span class="pill closed" title="Could not be verified automatically">verify</span>' : ''}` : ''}</td>
      <td><span class="pill ${r.reservation_status === 'active' ? 's-reserved' : 's-canceled'}">${r.reservation_status === 'active' ? 'Reserved' : 'Canceled'}</span>${r.reservation_status === 'canceled' ? `<br><span class="muted" style="font-size:.8rem">by ${esc(r.canceled_by || 'unknown')}</span>` : ''}${r.contacted_at ? '<br><span class="muted" style="font-size:.8rem">contacted</span>' : ''}</td>
      <td><span class="pill f-${esc(r.fulfillment_status)}">${esc(FUL[r.fulfillment_status])}</span>${r.delivery_scheduled_for ? `<br><span class="muted" style="font-size:.8rem">${esc(r.delivery_scheduled_for)}</span>` : ''}</td>
      <td>${r.ornament_selected ? `<span class="pill o-yes">✨ ${esc(ORN[r.ornament_status])}</span>` : ''}</td>
      <td style="max-width:220px">${esc((r.notes || '').slice(0, 120))}</td></tr>`).join('') : '<tr><td colspan="14" class="muted" style="padding:18px">No registrations match.</td></tr>';
  }
  $('syncBtn').onclick = async () => {
    const b = $('syncBtn'); b.disabled = true; const t = b.textContent; b.textContent = 'Checking the email log…';
    try { const j = await api('email_sync', {});
      toast(j.cleared ? `✅ Cleared ${j.cleared}: ${j.names.slice(0, 8).join(', ')}${j.cleared > 8 ? '…' : ''}` : 'Nothing to clear — no delivered emails found for the people marked failed.', false, !!j.cleared);
      await load();
    } catch (e) { toast(e.message, true); } finally { b.disabled = false; b.textContent = t; }
  };
  $('retryBtn').onclick = async () => {
    const b = $('retryBtn'); if (!confirm('Resend the confirmation email to everyone whose email failed?')) return;
    b.disabled = true; const t = b.textContent; b.textContent = 'Sending… please wait';
    try { const j = await api('retry_failed', {});
      toast(j.failed ? `Sent ${j.sent}; ${j.failed} still failed${j.error ? ' — ' + j.error : ''}` : `✅ Confirmation email sent to ${j.sent} ${j.sent === 1 ? 'person' : 'people'}`, !!j.failed, !j.failed);
      await load();
    } catch (e) { toast(e.message, true); } finally { b.disabled = false; if (b.textContent === 'Sending… please wait') b.textContent = t; }
  };
  $('stats').addEventListener('click', e => {
    const t = e.target.closest('[data-show]'); if (!t) return;
    $('q').value = ''; $('fMethod').value = ''; $('fFul').value = ''; $('fOrn').value = '';
    if (t.dataset.show === 'canceled') { $('fRes').value = 'canceled'; $('fEm').value = ''; } else { $('fRes').value = 'active'; $('fEm').value = 'failed'; }
    renderRows(); $('rows').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  ['q', 'fMethod', 'fRes', 'fFul', 'fOrn', 'fEm'].forEach(id => $(id).addEventListener('input', renderRows));

  /* ---------- Select names → "your tree is ready for pickup" email ---------- */
  function canReady(r) { return r.reservation_status === 'active' && !r.no_email; }  // selectable; the ready email itself goes to pickups only
  function selBar() {
    const valid = new Set(data.registrations.filter(canReady).map(r => r.id));
    [...selected].forEach(id => { if (!valid.has(id)) selected.delete(id); });
    const n = selected.size;
    $('selCount').textContent = n ? `${n} selected` : 'Tick the box next to names to select them';
    const np = [...selected].filter(id => (data.registrations.find(r => r.id === id) || {}).method === 'pickup').length;
    $('readyBtn').disabled = !np;
    $('todayBtn').disabled = !np; $('tomorrowBtn').disabled = !np; $('nowBtn').disabled = !np; $('urgentBtn').disabled = !np;
    $('urgentBtn').textContent = np ? `🚨 Email ${np} selected: URGENT — confirm by 3 PM` : '🚨 Email selected: URGENT — confirm by 3 PM';
    $('nowBtn').textContent = np ? `✅ Email ${np} selected: tree ready for pickup NOW` : '✅ Email selected: tree ready for pickup NOW';
    $('todayBtn').textContent = np ? `🕐 Email ${np} selected: pickup TODAY after 12:00 PM (confirm by 4 PM)` : '🕐 Email selected: pickup TODAY after 12:00 PM (confirm by 4 PM)';
    $('tomorrowBtn').textContent = np ? `📅 Email ${np} selected: pickup TOMORROW at 12 PM (high demand)` : '📅 Email selected: pickup TOMORROW at 12 PM (high demand)';
    $('readyBtn').textContent = np ? `📧 Email ${np} selected: tree ready for pickup` : '📧 Email selected: tree ready for pickup';
    $('recvBtn').disabled = !n;
    $('recvBtn').textContent = n ? `✉️ Send ${n} selected “we received your reservation” email` : '✉️ Send “we received your reservation” email';
    $('selClear').hidden = !n;
  }
  $('rows').addEventListener('change', e => {
    const cb = e.target.closest('input[data-sel]'); if (!cb) return;
    e.stopPropagation();
    const id = +cb.dataset.sel; cb.checked ? selected.add(id) : selected.delete(id);
    cb.closest('tr').classList.toggle('sel', cb.checked); renderRows();
  });
  $('selAll').onchange = () => { filtered().filter(canReady).forEach(r => $('selAll').checked ? selected.add(r.id) : selected.delete(r.id)); renderRows(); };
  $('selClear').onclick = () => { selected.clear(); renderRows(); };
  $('recvBtn').onclick = async () => {
    const people = data.registrations.filter(r => selected.has(r.id));
    if (!people.length) return;
    const names = people.slice(0, 12).map(r => '• ' + r.first_name + ' ' + r.last_name).join('\n') + (people.length > 12 ? `\n…and ${people.length - 12} more` : '');
    if (!confirm(`Email ${people.length} ${people.length === 1 ? 'person' : 'people'}: “We got your reservation! We will contact you once your tree is available for pickup.”\n(includes pickup details, stand prices and 310-936-1893)\n\n${names}\n\nSend now?`)) return;
    $('recvBtn').disabled = true; $('recvBtn').textContent = 'Sending…';
    try {
      const j = await api('send_received', { ids: people.map(r => r.id) });
      if (j.sent) selected.clear();
      toast(j.failed ? `Sent ${j.sent}; ${j.failed} could not be sent${j.error ? ' — ' + j.error : ''}` : `✅ “We received your reservation” email sent to ${j.sent} ${j.sent === 1 ? 'person' : 'people'}`, !!j.failed, !j.failed);
    } catch (er) { toast(er.message, true); }
    await load().catch(() => {});
  };
  $('readyBtn').onclick = async () => {
    const people = data.registrations.filter(r => selected.has(r.id) && r.method === 'pickup');
    if (!people.length) return;
    const again = people.filter(r => r.ready_sent_at).length;
    const names = people.slice(0, 12).map(r => '• ' + r.first_name + ' ' + r.last_name).join('\n') + (people.length > 12 ? `\n…and ${people.length - 12} more` : '');
    if (!confirm(`Email ${people.length} ${people.length === 1 ? 'person' : 'people'}: “Your Christmas tree is ready for pickup!”\n\n${names}${again ? `\n\n(${again} already got this email — they'll get it again.)` : ''}\n\nSend now?`)) return;
    $('readyBtn').disabled = true; $('readyBtn').textContent = 'Sending…';
    try {
      const j = await api('send_ready', { ids: people.map(r => r.id) });
      if (j.sent) selected.clear();
      toast(j.failed ? `Sent ${j.sent}; ${j.failed} could not be sent${j.error ? ' — ' + j.error : ''}` : `✅ “Ready for pickup” email sent to ${j.sent} ${j.sent === 1 ? 'person' : 'people'}`, !!j.failed, !j.failed);
    } catch (er) { toast(er.message, true); }
    await load().catch(() => {});
  };

  async function sendPickup(kind, btn, label, field) {
    const people = data.registrations.filter(r => selected.has(r.id) && r.method === 'pickup');
    if (!people.length) return;
    const again = people.filter(r => r[field]).length;
    const names = people.slice(0, 12).map(r => '• ' + r.first_name + ' ' + r.last_name).join('\n') + (people.length > 12 ? `\n…and ${people.length - 12} more` : '');
    if (!confirm(`Email ${people.length} ${people.length === 1 ? 'person' : 'people'}: ${label}\n(includes stand info, text 310-936-1893, and “Trees sponsored by My TRIBE Rise”)\n\n${names}${again ? `\n\n(${again} already got this email — they'll get it again.)` : ''}\n\nSend now?`)) return;
    $(btn).disabled = true; $(btn).textContent = 'Sending…';
    try {
      const j = await api('send_pickup', { kind, ids: people.map(r => r.id) });
      if (j.sent) selected.clear();
      toast(j.failed ? `Sent ${j.sent}; ${j.failed} could not be sent${j.error ? ' — ' + j.error : ''}` : `✅ ${label} email sent to ${j.sent} ${j.sent === 1 ? 'person' : 'people'}`, !!j.failed, !j.failed);
    } catch (er) { toast(er.message, true); }
    await load().catch(() => {});
  }
  $('urgentBtn').onclick = () => sendPickup('urgent', 'urgentBtn', '“URGENT: confirm your pickup by 3 PM today or the tree goes to a family in need”', 'pickup_urgent_sent_at');
  $('nowBtn').onclick = () => sendPickup('now', 'nowBtn', '“Your tree is ready for pickup now”', 'pickup_now_sent_at');
  $('todayBtn').onclick = () => sendPickup('today', 'todayBtn', '“Pickup today after 12:00 PM — text to confirm by 4 PM”', 'pickup_today_sent_at');
  $('tomorrowBtn').onclick = () => sendPickup('tomorrow', 'tomorrowBtn', '“Pickup tomorrow at 12:00 PM (high demand)”', 'pickup_tomorrow_sent_at');

  /* ---------- Picked up / delivered check-off ---------- */
  function pickedCell(r) {
    if (r.reservation_status !== 'active') return '';
    const done = r.method === 'delivery' ? 'delivered' : 'picked_up', on = r.fulfillment_status === done;
    return `<label class="pk${on ? ' on' : ''}" onclick="event.stopPropagation()"><input type="checkbox" data-pick="${r.id}" ${on ? 'checked' : ''} aria-label="${esc(r.first_name + ' ' + r.last_name)} ${r.method === 'delivery' ? 'delivered' : 'picked up'}"> ${r.method === 'delivery' ? 'Delivered' : 'Picked up'}</label>`;
  }
  $('rows').addEventListener('change', async e => {
    const cb = e.target.closest('input[data-pick]'); if (!cb) return;
    e.stopPropagation();
    const r = data.registrations.find(x => x.id === +cb.dataset.pick); if (!r) return;
    const word = r.method === 'delivery' ? 'delivered' : 'picked up', name = `${r.first_name} ${r.last_name}`;
    const status = cb.checked ? (r.method === 'delivery' ? 'delivered' : 'picked_up')
      : (r.method === 'delivery' ? (r.delivery_scheduled_for ? 'delivery_scheduled' : 'delivery_requested') : 'awaiting_pickup');
    if (!confirm(cb.checked ? `Mark ${name} (${r.confirmation}) as ${word}?` : `Undo — mark ${name} as NOT ${word}?`)) { cb.checked = !cb.checked; return; }
    cb.disabled = true;
    try {
      const j = await api('fulfillment', { id: r.id, status });
      savedMsg(r, status, j);
      await load();
    } catch (er) { cb.checked = !cb.checked; cb.disabled = false; toast(er.message, true); }
  });
  document.querySelectorAll('th[data-k]').forEach(th => th.onclick = () => {
    const k = th.dataset.k; sortDir = sortK === k ? -sortDir : 1; sortK = k;
    document.querySelectorAll('th[data-k]').forEach(t => t.removeAttribute('aria-sort')); th.setAttribute('aria-sort', sortDir > 0 ? 'ascending' : 'descending'); renderRows();
  });
  $('rows').addEventListener('click', e => { const tr = e.target.closest('tr[data-id]'); if (tr) detail(+tr.dataset.id); });
  $('rows').addEventListener('keydown', e => { if (e.key === 'Enter') { const tr = e.target.closest('tr[data-id]'); if (tr) detail(+tr.dataset.id); } });

  /* ---------- Settings, inventory, purge ---------- */
  $('toggleOpen').onclick = () => {
    const v = !data.settings.registrationOpen;
    if (!v && !confirm('Close registration now? The public form will be hidden until you reopen it.')) return;
    act('setting', { key: 'registrationOpen', value: v }, v ? 'Registration reopened' : 'Registration closed').catch(() => {});
  };
  $('toggleBanner').onclick = () => act('setting', { key: 'bannerEnabled', value: !data.settings.bannerEnabled }, 'Homepage banner updated').catch(() => {});
  $('invForm').onsubmit = e => { e.preventDefault(); act('inventory', { total: +$('invTotal').value, reason: $('invReason').value }, 'Inventory updated').then(() => { $('invReason').value = ''; }).catch(() => {}); };
  $('purgeForm').onsubmit = e => {
    e.preventDefault();
    if (!confirm('This permanently deletes ALL registration data. Continue?')) return;
    act('purge', { confirm: $('purgeTxt').value, launchReset: $('purgeLaunch').checked }, 'Registration data deleted').then(() => { $('purgeTxt').value = ''; $('purgeLaunch').checked = false; }).catch(() => {});
  };
  async function sendUpdate(resend) {
    const n = resend ? data.stats.confirmed : data.stats.updateNotSent;
    if (!n) return toast('Everyone has already been emailed.');
    if (!confirm(`Email ${n} ${n === 1 ? 'person' : 'people'} now:\n“We will contact you once your tree is available for pickup.”\n\nSend?`)) return;
    $('updSend').disabled = true; $('updSend').textContent = 'Sending…';
    try {
      const j = await api('send_update', { resend });
      toast(j.failed ? `Sent ${j.sent}; ${j.failed} could not be sent${j.error ? ' — ' + j.error : ''}` : `✅ Email sent to ${j.sent} ${j.sent === 1 ? 'person' : 'people'}`, !!j.failed, !j.failed);
    } catch (e) { toast(e.message, true); }
    await load().catch(() => {});
  }
  $('updSend').onclick = () => sendUpdate(false);
  $('updAll').onclick = () => sendUpdate(true);
  /* ---------- Delivery driver link ---------- */
  let drvUrl = '';
  async function driverLink(regenerate) {
    try {
      const j = await api('driver_link', { regenerate });
      drvUrl = location.origin + '/delivery/#' + j.token;
      $('drvLink').value = drvUrl; $('drvOpen').href = drvUrl;
      if (regenerate) toast('New driver link made — send it to your driver. The old link no longer works.', false, true);
    } catch (e) { toast(e.message, true); }
  }
  $('drvCopy').onclick = async () => { try { await navigator.clipboard.writeText(drvUrl); toast('Driver link copied'); } catch { $('drvLink').select(); prompt('Copy this link:', drvUrl); } };
  $('drvShare').onclick = async () => { if (navigator.share) { try { await navigator.share({ title: 'Christmas in DENA — Deliveries', text: 'Delivery list (tap Refresh for new orders):', url: drvUrl }); } catch {} } else $('drvCopy').click(); };
  $('drvNew').onclick = () => { if (confirm('Make a new driver link? The current link will stop working right away.')) driverLink(true); };
  $('copyLink').onclick = async () => { try { await navigator.clipboard.writeText(LINK); toast('Copied ' + LINK); } catch { prompt('Copy this link:', LINK); } };
  $('shareLink').onclick = async () => { if (navigator.share) { try { await navigator.share({ title: 'Christmas in DENA — Free Christmas Trees', url: LINK }); } catch {} } else $('copyLink').click(); };

  /* ---------- Detail dialog ---------- */
  const inp = (id, label, val, type = 'text', extra = '') => `<div><label class="lb" for="${id}">${label}</label><input type="${type}" id="${id}" value="${esc(val)}" ${extra}></div>`;
  function detail(id) {
    const r = data.registrations.find(x => x.id === id); if (!r) return;
    openId = id;
    const active = r.reservation_status === 'active', del = r.method === 'delivery';
    const statuses = del ? ['delivery_requested', 'delivery_scheduled', 'delivered'] : ['awaiting_pickup', 'picked_up'];
    $('dTitle').textContent = `#${r.id} · ${r.confirmation} · ${r.first_name} ${r.last_name}`;
    $('dBody').innerHTML = `
      <div class="row" style="margin:0 0 12px">
        <span class="pill ${active ? 's-reserved' : 's-canceled'}">${active ? 'Reserved' : 'Canceled'}</span>
        <span class="pill f-${esc(r.fulfillment_status)}">${esc(FUL[r.fulfillment_status])}</span>
        ${del && r.needs_stand ? `<span class="pill stand">🎄 ${r.stand_bowl ? 'Stand + water bowl $15' : 'Stand $10'} (collect on delivery)</span>` : ''}
        ${r.ornament_selected ? `<span class="pill o-yes">✨ Ornament: ${esc(ORN[r.ornament_status])}</span>` : ''}
        <span class="muted" style="font-size:.85rem">Registered ${esc(fmtDate(r.created_at))}</span>
      </div>
      <div class="sec" style="padding-top:0"><b>Confirmation email:</b> ${r.no_email ? '📵 never email this customer' : r.email_status === 'sent' ? `✅ sent to ${esc(r.email)}` : r.email_status === 'failed'
        ? `<span style="color:var(--err)">⚠ failed — to ${esc(r.email)}${r.email_error ? `<br><span class="muted">Reason: ${esc(r.email_error)}</span>` : ''}</span>` : `${esc(r.email_status)} (${esc(r.email)})`}
        ${!r.no_email && r.email_status !== 'sent' ? `<div style="margin-top:8px"><button class="btn sm" type="button" id="xEmailOk">✓ Mark email as received (clear “failed”)</button></div>` : ''}
        <label style="display:flex;gap:8px;align-items:center;margin-top:8px"><input type="checkbox" id="xNoEmail" ${r.no_email ? 'checked' : ''}> Never send emails to this customer (skipped by every email button)</label></div>
      <div class="row" style="margin:0 0 12px">
        <a class="btn sm" href="${esc(tel(r.phone))}">📞 Call ${esc(r.phone)}</a>
        <a class="btn sm" href="sms:${esc(String(r.phone).replace(/[^\d+]/g, ''))}">💬 Text</a>
        <a class="btn sm" href="mailto:${esc(r.email)}?subject=${encodeURIComponent('Your Christmas in DENA tree reservation ' + r.confirmation)}">✉️ Email</a>
        ${del ? `<a class="btn sm" href="${esc(mapUrl(r))}" target="_blank" rel="noopener noreferrer">🗺️ Open address in Maps</a>` : ''}
        <button class="btn sm" id="xResend" type="button">Resend confirmation email</button>
      </div>
      ${!active ? `<div class="sec danger"><b>Canceled</b> ${esc(fmtDate(r.canceled_at))} by <b>${esc(r.canceled_by || 'unknown')}</b>${r.cancel_reason ? ' — ' + esc(r.cancel_reason) : ''}<div style="margin-top:8px"><button class="btn p sm" id="xRestore" type="button">Restore reservation (uses 1 tree)</button></div></div>` : ''}
      ${active ? `<div class="sec"><h3>Fulfillment</h3>
        <div class="row">${statuses.map(s => `<button type="button" class="btn sm ${r.fulfillment_status === s ? 'p' : ''}" data-ful="${s}">${FUL[s]}</button>`).join('')}</div>
        ${del ? `<div class="row" style="margin-top:10px"><div style="flex:1 1 240px"><label class="lb" for="xSched">Delivery date &amp; time</label><input type="text" id="xSched" value="${esc(r.delivery_scheduled_for || '')}" placeholder="e.g. Tue Dec 15, 2–4 PM" style="width:100%"></div>
          <button class="btn p" type="button" id="xSchedBtn" style="align-self:flex-end">Schedule delivery</button></div>
          ${r.address_verified === false ? '<p style="color:var(--err);margin:8px 0 0">⚠ This address could not be verified automatically — confirm it is within 5 miles before scheduling.</p>' : ''}
          ${r.distance_miles != null ? `<p class="muted" style="margin:8px 0 0">${esc(r.distance_miles)} miles from 2308 N. Lincoln Ave.</p>` : ''}` : ''}
        <div class="row" style="margin-top:10px"><label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="xContacted" ${r.contacted_at ? 'checked' : ''}> Customer contacted ${r.contacted_at ? `<span class="muted">(${esc(fmtDate(r.contacted_at))})</span>` : ''}</label></div>
      </div>` : ''}
      <div class="sec"><h3>Customer information</h3>
        <form id="xEdit"><div class="g2">
          ${inp('eFirst', 'First name', r.first_name)}${inp('eLast', 'Last name', r.last_name)}
          ${inp('eEmail', 'Email', r.email, 'email')}${inp('ePhone', 'Phone', r.phone, 'tel')}
          ${inp('eZip', 'ZIP code', r.zip, 'text', 'inputmode="numeric" maxlength="5"')}
          <div><label class="lb" for="eMethod">Pickup or delivery</label><select id="eMethod"><option value="pickup" ${!del ? 'selected' : ''}>Pickup</option><option value="delivery" ${del ? 'selected' : ''}>Delivery</option></select></div>
        </div>
        <div class="g2" id="eAddr" style="margin-top:10px" ${del ? '' : 'hidden'}>
          ${inp('eStreet', 'Street address', r.street || '')}${inp('eUnit', 'Apt / unit', r.unit || '')}
          ${inp('eCity', 'City', r.city || 'Altadena')}${inp('eState', 'State', r.state || 'CA')}${inp('eDZip', 'Delivery ZIP', r.delivery_zip || '', 'text', 'inputmode="numeric" maxlength="5"')}
          <div style="grid-column:1/-1"><label class="lb" for="eStand">Tree stand (paid upon delivery)</label><select id="eStand"><option value="none" ${!r.needs_stand ? 'selected' : ''}>No stand</option><option value="stand" ${r.needs_stand && !r.stand_bowl ? 'selected' : ''}>Tree stand — $10</option><option value="bowl" ${r.stand_bowl ? 'selected' : ''}>Stand + water bowl — $15</option></select></div>
        </div>
        <div style="margin-top:10px"><label class="lb" for="eNotes">Internal notes (never shown to the customer)</label><textarea id="eNotes" maxlength="2000">${esc(r.notes || '')}</textarea></div>
        <div style="margin-top:10px"><button class="btn p" type="submit">Save changes</button></div></form>
      </div>
      <div class="sec"><h3>✨ Custom ornament (Print Queen 3D)</h3>
        ${r.ornament_selected ? `<div class="g2">
            <div><label class="lb" for="oStatus">Ornament status</label><select id="oStatus">${['selected', 'contacted', 'personalization_received', 'in_production', 'completed'].map(s => `<option value="${s}" ${r.ornament_status === s ? 'selected' : ''}>${ORN[s]}</option>`).join('')}</select></div>
          </div>
          <div style="margin-top:10px"><label class="lb" for="oPers">Personalization details</label><textarea id="oPers" maxlength="500">${esc(r.ornament_personalization || '')}</textarea></div>
          <div class="row" style="margin-top:10px"><button class="btn p" type="button" id="oSave">Save ornament details</button><button class="btn r" type="button" id="oUnsel">Remove as recipient</button></div>`
        : active ? `<p class="muted" style="margin:0 0 8px">${data.stats.ornamentsSelected} of ${data.stats.ornamentLimit} recipients selected.</p><button class="btn g" type="button" id="oSel" ${data.stats.ornamentsSelected >= data.stats.ornamentLimit ? 'disabled' : ''}>Select as ornament recipient</button>` : '<p class="muted">Canceled reservations can’t be selected.</p>'}
      </div>
      ${active ? `<div class="sec"><h3>🔁 Move this tree to a new customer</h3><p class="muted" style="margin:0 0 8px">Marks this entry as <b>TEST</b> and adds the new customer as the newest registration (next #, signed up now) for <b>pickup</b>. <b>No emails are sent</b> — not to the customer, not to admins.</p>
        <form id="xRep"><div class="g2">${inp('rFirst', 'First name', '')}${inp('rLast', 'Last name', '')}${inp('rEmail', 'Email', '', 'email')}${inp('rPhone', 'Phone', '', 'tel')}${inp('rZip', 'ZIP code', r.zip, 'text', 'inputmode="numeric" maxlength="5"')}</div>
        <div style="margin-top:10px"><button class="btn p" type="submit">Move tree to new customer</button></div></form></div>` : ''}
      ${active ? `<div class="sec danger"><h3>Cancel reservation</h3><p class="muted" style="margin:0 0 8px">For duplicate or invalid reservations. The tree returns to inventory.</p>
        <div class="row"><input type="text" id="xReason" placeholder="Reason (e.g. duplicate household)" maxlength="300" style="flex:1 1 220px"><button class="btn rr" type="button" id="xCancel">Cancel reservation</button></div></div>` : ''}
      <div class="sec danger"><h3>Delete test entry</h3><p class="muted" style="margin:0 0 8px">Permanently removes this registration (for test or junk entries). Real customers should be canceled instead.</p>
        <button class="btn rr sm" type="button" id="xDelete">Delete permanently</button></div>`;
    const D = $('dBody'), q = s => D.querySelector(s);
    D.querySelectorAll('[data-ful]').forEach(b => b.onclick = () => {
      const s = b.dataset.ful;
      if (s === 'delivery_scheduled' && !q('#xSched').value.trim()) { toast('Enter the delivery date & time first.', true); return q('#xSched').focus(); }
      if ((s === 'picked_up' || s === 'delivered') && r.fulfillment_status !== s && !confirm(`Mark ${r.first_name} ${r.last_name} as ${FUL[s].toLowerCase()}?`)) return;
      api('fulfillment', { id, status: s, scheduledFor: q('#xSched') ? q('#xSched').value : undefined })
        .then(j => { savedMsg(r, s, j); return load(); }).catch(e => toast(e.message, true));
    });
    if (q('#xSchedBtn')) q('#xSchedBtn').onclick = () => act('fulfillment', { id, status: 'delivery_scheduled', scheduledFor: q('#xSched').value }, 'Delivery scheduled').catch(() => {});
    if (q('#xContacted')) q('#xContacted').onchange = e => act('contacted', { id, contacted: e.target.checked }, e.target.checked ? 'Marked as contacted' : 'Contacted mark removed').catch(() => {});
    q('#eMethod').onchange = e => { q('#eAddr').hidden = e.target.value !== 'delivery'; };
    q('#xEdit').onsubmit = e => {
      e.preventDefault();
      const delv = q('#eMethod').value === 'delivery';
      act('update', { id, fields: { firstName: q('#eFirst').value, lastName: q('#eLast').value, email: q('#eEmail').value, phone: q('#ePhone').value, zip: q('#eZip').value,
        method: q('#eMethod').value, street: delv ? q('#eStreet').value : '', unit: delv ? q('#eUnit').value : '', city: delv ? q('#eCity').value : '', state: delv ? q('#eState').value : '',
        deliveryZip: delv ? q('#eDZip').value : '', stand: delv ? q('#eStand').value : 'none', notes: q('#eNotes').value } }, 'Saved').catch(() => {});
    };
    if (q('#xRep')) q('#xRep').onsubmit = e => {
      e.preventDefault();
      const nf = { firstName: q('#rFirst').value, lastName: q('#rLast').value, email: q('#rEmail').value, phone: q('#rPhone').value, zip: q('#rZip').value };
      if (!confirm(`Move this tree from #${r.id} ${r.first_name} ${r.last_name} to ${nf.firstName} ${nf.lastName}?\n#${r.id} will be marked TEST. No emails will be sent.`)) return;
      api('replace', { id, fields: nf }).then(j => { toast(`✅ Changes saved — ${j.registration.first_name} ${j.registration.last_name} added as #${j.registration.id} (pickup). #${r.id} marked TEST. No emails sent.`); $('dlg').close(); return load(); }).catch(err => toast(err.message, true));
    };
    if (q('#xEmailOk')) q('#xEmailOk').onclick = () => act('email_ok', { id }, `${r.first_name} ${r.last_name}: email marked as received`).catch(() => {});
    q('#xNoEmail').onchange = e => act('no_email', { id, on: e.target.checked }, e.target.checked ? `${r.first_name} ${r.last_name} will never be emailed` : 'Emails allowed again').catch(() => {});
    if (q('#xCancel')) q('#xCancel').onclick = () => { if (confirm(`Cancel reservation ${r.confirmation} for ${r.first_name} ${r.last_name}? The tree returns to inventory.`)) act('cancel', { id, reason: q('#xReason').value }, 'Reservation canceled — 1 tree returned to inventory').catch(() => {}); };
    q('#xDelete').onclick = () => {
      const t = prompt(`Permanently delete ${r.first_name} ${r.last_name} (${r.confirmation})?\nUse this only for test or junk entries — it can't be undone.\n\nType ${r.confirmation} to confirm:`);
      if (t == null) return;
      act('delete', { id, confirm: t }, `Deleted ${r.first_name} ${r.last_name}`).then(() => $('dlg').close()).catch(() => {});
    };
    if (q('#xRestore')) q('#xRestore').onclick = () => act('restore', { id }, 'Reservation restored').catch(() => {});
    if (q('#oSel')) q('#oSel').onclick = () => act('ornament_select', { id, selected: true }, 'Selected as ornament recipient').catch(() => {});
    if (q('#oUnsel')) q('#oUnsel').onclick = () => { if (confirm('Remove this person as an ornament recipient?')) act('ornament_select', { id, selected: false }, 'Removed as ornament recipient').catch(() => {}); };
    if (q('#oSave')) q('#oSave').onclick = () => act('ornament_update', { id, status: q('#oStatus').value, personalization: q('#oPers').value }, 'Ornament details saved').catch(() => {});
    q('#xResend').onclick = async () => { try { const j = await api('resend', { id }); toast(j.ok ? 'Confirmation email sent' : 'Email not sent (' + j.emailStatus + ')', !j.ok); await load(); } catch (e) { toast(e.message, true); } };
    if (!$('dlg').open) $('dlg').showModal();
  }
  $('dClose').onclick = () => $('dlg').close();
  $('dlg').addEventListener('close', () => { openId = null; });

  start();
})();
