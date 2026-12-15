/* Delivery driver page: read-only view + "Delivered" button. The private key is in the link after "#". */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const K = decodeURIComponent((location.hash || '').replace(/^#k?=?/, '')) || new URLSearchParams(location.search).get('k') || '';
  const API = '/api/trees/driver?k=' + encodeURIComponent(K);
  const tel = p => 'tel:' + String(p || '').replace(/[^\d+]/g, '');
  const fmt = d => d ? new Date(d).toLocaleString('en-US', { timeZone: 'America/Los_Angeles', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
  let data = null, dTab = 'todo', cTab = 'all', msgT;

  function toast(t, err) { const m = $('msg'); m.textContent = t; m.className = 'msg' + (err ? ' e' : ''); m.hidden = false; clearTimeout(msgT); msgT = setTimeout(() => { m.hidden = true; }, 5000); }

  async function load(manual) {
    if (!K) return bad('This page needs the private delivery link. Ask the admin to send it to you.');
    try {
      const r = await fetch(API, { cache: 'no-store' });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) return bad(j.error || 'Could not load the delivery list.');
      data = j; $('bad').hidden = true; $('app').hidden = false; render();
      $('upd').textContent = 'Updated ' + new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', second: '2-digit' });
      if (manual) toast('✅ List updated');
    } catch { toast('No connection — try Refresh again.', true); }
  }
  function bad(t) { $('app').hidden = true; $('bad').hidden = false; $('bad').textContent = t; $('upd').textContent = ''; }

  function render() {
    const s = data.stats;
    const tiles = [['Total tree inventory', s.totalInventory, 'hl'], ['Reserved', s.confirmed], ['Remaining', s.remaining, 'hl'], ['Completed pickups', s.completedPickups],
      ['Delivery requests', s.deliveryRequests], ['Delivered', s.completedDeliveries], ['“Tree is ready” emails sent', s.readyEmailsSent]];
    $('stats').innerHTML = tiles.map(([l, n, c]) => `<div class="stat ${c || ''}"><div class="n">${esc(n)}</div><div class="l">${esc(l)}</div></div>`).join('');
    $('everyoneMsg').textContent = '📣 ' + (data.messages.everyone || '');
    renderDeliveries(); renderCustomers();
  }

  function renderDeliveries() {
    const all = data.registrations.filter(r => r.method === 'delivery');
    const list = all.filter(r => dTab === 'all' || (dTab === 'done' ? r.status === 'delivered' : r.status !== 'delivered'));
    $('dCount').textContent = `(${all.filter(r => r.status !== 'delivered').length} to deliver, ${all.filter(r => r.status === 'delivered').length} delivered)`;
    $('deliveries').innerHTML = list.length ? list.map(r => {
      const done = r.status === 'delivered';
      return `<div class="dl${done ? ' done' : ''}">
        <div class="nm">${esc(r.name)} <span class="pill ${done ? 'p-done' : r.status === 'delivery_scheduled' ? 'p-sch' : 'p-req'}">${esc(r.statusLabel)}</span></div>
        <div class="ad">📍 <a href="${esc(r.mapsLink)}" target="_blank" rel="noopener noreferrer">${esc(r.address)}</a>${r.distance != null ? ` <span class="muted">(${esc(r.distance)} mi)</span>` : ''}</div>
        <div>📞 <a href="${esc(tel(r.phone))}">${esc(r.phone)}</a> <span class="muted">· ${esc(r.confirmation)}</span></div>
        ${r.needsStand ? `<div><span class="stand">🎄 ${r.standBowl ? 'Bring a stand + water bowl — collect $15' : 'Bring a tree stand — collect $10'}</span></div>` : ''}
        ${r.scheduledFor ? `<div class="muted">🕑 Scheduled: ${esc(r.scheduledFor)}</div>` : ''}
        ${done ? `<div class="muted">Delivered ${esc(fmt(r.fulfilledAt))}</div>` : ''}
        <div class="row">${done
          ? `<button class="btn sm" type="button" data-undo="${r.id}">Undo delivered</button>`
          : `<button class="btn p" type="button" data-del="${r.id}">✅ Mark delivered</button><a class="btn sm" href="${esc(r.mapsLink)}" target="_blank" rel="noopener noreferrer">🗺️ Directions</a><a class="btn sm" href="${esc(tel(r.phone))}">📞 Call</a>`}</div>
      </div>`;
    }).join('') : `<p class="muted">${dTab === 'done' ? 'No deliveries completed yet.' : dTab === 'todo' ? 'No deliveries waiting right now. Tap Refresh to check for new ones.' : 'No delivery requests yet.'}</p>`;
  }

  function renderCustomers() {
    const q = $('q').value.trim().toLowerCase(), qd = q.replace(/\D/g, '');
    let list = data.registrations;
    if (cTab === 'ready') list = list.filter(r => r.readySentAt);
    if (q) list = list.filter(r => { const h = [r.name, r.phone, r.zip, r.confirmation, r.address].join(' ').toLowerCase(); return q.split(/\s+/).every(w => h.includes(w)) || (qd.length >= 3 && String(r.phone).replace(/\D/g, '').includes(qd)); });
    $('customers').innerHTML = list.length ? list.map(r => `<div class="cl"><div><b>${esc(r.name)}</b><br><span class="muted">${esc(r.confirmation)} · ZIP ${esc(r.zip)}</span>
      ${r.readySentAt ? `<br><span class="rdy">✉ “Tree is ready” email sent ${esc(fmt(r.readySentAt))}</span>` : ''}</div>
      <div style="text-align:right"><a href="${esc(tel(r.phone))}">${esc(r.phone)}</a><br><span class="pill ${r.method === 'delivery' ? (r.status === 'delivered' ? 'p-done' : 'p-req') : (r.status === 'picked_up' ? 'p-done' : 'p-pick')}">${r.method === 'delivery' ? '🚚' : '🎄'} ${esc(r.statusLabel)}</span></div></div>`).join('')
      : `<p class="muted">${q ? 'No one matches.' : cTab === 'ready' ? 'No “tree is ready” emails sent yet.' : 'No registrations yet.'}</p>`;
  }

  async function mark(id, undo) {
    const r = data.registrations.find(x => x.id === id); if (!r) return;
    if (!confirm(undo ? `Undo — mark ${r.name} as NOT delivered?` : `Mark ${r.name}'s tree as DELIVERED?\n${r.address}`)) return;
    try {
      const res = await fetch('/api/trees/driver', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ k: K, action: 'delivered', id, undo }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || 'Could not save. Try again.');
      toast(undo ? `${r.name} marked not delivered` : `✅ Saved — ${r.name}: Delivered. Admin notified.`);
      await load();
    } catch (e) { toast(e.message, true); }
  }

  $('deliveries').addEventListener('click', e => { const b = e.target.closest('[data-del],[data-undo]'); if (b) mark(+(b.dataset.del || b.dataset.undo), !!b.dataset.undo); });
  $('dTabs').addEventListener('click', e => { const b = e.target.closest('button[data-t]'); if (!b) return; dTab = b.dataset.t; $('dTabs').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); renderDeliveries(); });
  $('cTabs').addEventListener('click', e => { const b = e.target.closest('button[data-t]'); if (!b) return; cTab = b.dataset.t; $('cTabs').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); renderCustomers(); });
  $('q').addEventListener('input', () => data && renderCustomers());
  $('refresh').onclick = () => load(true);
  $('csv').href = API + '&csv=1';
  $('pvUpdate').href = API + '&preview=update';
  $('pvReady').href = API + '&preview=ready';
  $('share').onclick = async () => {
    const url = 'https://waynesfashion.com/trees';
    if (navigator.share) { try { await navigator.share({ title: 'Christmas in DENA — Free Christmas Trees', url }); return; } catch { return; } }
    try { await navigator.clipboard.writeText(url); toast('Copied ' + url); } catch { prompt('Copy this link:', url); }
  };
  setInterval(() => { if (!document.hidden) load(); }, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
  load();
})();
