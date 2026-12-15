/* Wayne's Fashion — customer inquiries dashboard. Every action is checked by /api/inquiries/admin on the server. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const KIND = { availability: 'Availability', 'special-order': 'Special order', quote: 'Custom quote', general: 'Message' };
  const STAT = { new: 'New', in_progress: 'In progress', responded: 'Responded', closed: 'Closed', spam: 'Spam' };
  const NOTE = { sent: 'Sent', failed: 'Failed', pending: 'Pending', not_configured: 'Email not set up' };
  const when = d => d ? new Date(d).toLocaleString('en-US', { timeZone: 'America/Los_Angeles', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
  let openId = null, t;

  function toast(m, e) { const x = $('msg'); x.textContent = m; x.className = 'msg' + (e ? ' e' : ''); x.hidden = false; clearTimeout(t); t = setTimeout(() => { x.hidden = true; }, e ? 6000 : 2500); }
  async function api(action, body = {}) {
    let r, j = {};
    try { r = await fetch('/api/inquiries/admin', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...body }) }); j = await r.json().catch(() => ({})); }
    catch { throw new Error('Network error — check your connection.'); }
    if (r.status === 401 && action !== 'login') { showLogin(); throw new Error(j.error || 'Please sign in.'); }
    if (!r.ok) throw new Error(j.error || 'Request failed.');
    return j;
  }
  function showLogin() { $('appView').hidden = true; $('loginView').hidden = false; $('lpw').focus(); }
  $('loginForm').onsubmit = async e => {
    e.preventDefault(); $('loginErr').textContent = '';
    try { await api('login', { password: $('lpw').value, name: $('lname').value }); $('lpw').value = ''; start(); } catch (er) { $('loginErr').textContent = er.message; }
  };
  $('logout').onclick = async () => { await api('logout').catch(() => {}); showLogin(); };

  async function start() {
    try { const me = await api('me'); $('who').textContent = 'Signed in as ' + me.name; } catch { return; }
    $('loginView').hidden = true; $('appView').hidden = false;
    const id = +new URLSearchParams(location.search).get('id'); if (id) openId = id;
    load();
  }
  async function load() {
    let d;
    try { d = await api('list', { q: $('q').value.trim(), status: $('fStatus').value, kind: $('fKind').value, unread: $('fUnread').checked }); }
    catch (e) { toast(e.message, true); return; }
    const s = d.stats;
    document.title = (s.unread ? `(${s.unread}) ` : '') + "Customer Inquiries — Wayne's Fashion";
    $('stats').innerHTML = [['unread', s.unread, 'Unread', 'hl'], ['new', s.new, 'New'], ['quotes', s.quotes, 'Quote requests'], ['total', s.total, 'All inquiries'], ['failed', s.failed, 'Email alerts failed', s.failed ? 'warn' : '']]
      .map(([k, n, l, c]) => `<button class="stat ${c || ''}" data-stat="${k}"><div class="n">${n}</div><div class="l">${l}</div></button>`).join('');
    $('failAlert').innerHTML = s.failed ? `<div class="alert">⚠️ <b>${s.failed} email alert${s.failed === 1 ? '' : 's'} could not be delivered.</b> The inquiries are saved below. <button class="btn sm" id="retryAll">Retry sending now</button></div>` : '';
    if ($('retryAll')) $('retryAll').onclick = async () => { try { const r = await api('retry'); toast(`Retried ${r.retried} — ${r.sent} sent`); load(); } catch (e) { toast(e.message, true); } };
    document.querySelectorAll('[data-stat]').forEach(b => b.onclick = () => {
      const k = b.dataset.stat; $('fUnread').checked = k === 'unread'; $('fStatus').value = k === 'new' ? 'new' : ''; $('fKind').value = k === 'quotes' ? 'quote' : '';
      if (k === 'failed') $('q').value = ''; load();
    });
    $('rows').innerHTML = d.rows.map(r => `<tr class="row ${r.is_read ? '' : 'unread'}" data-id="${r.id}">
      <td>${esc(when(r.created_at))}</td><td>${esc(r.ref)}</td><td>${esc(KIND[r.kind] || r.kind)}${r.files ? ' 📎' : ''}</td>
      <td>${esc(r.name)}<br><small>${esc(r.phone || r.email)}</small></td><td>${esc(r.item || '—')}<br><small>${esc(r.category || '')}${r.quantity > 1 ? ' • qty ' + r.quantity : ''}</small></td>
      <td class="hide-sm"><span class="pill ${r.status}">${STAT[r.status]}</span></td><td class="hide-sm"><span class="pill ${r.notify_status}">${NOTE[r.notify_status] || r.notify_status}</span></td></tr>`).join('');
    $('empty').hidden = d.rows.length > 0;
    document.querySelectorAll('tr.row').forEach(tr => tr.onclick = () => open(+tr.dataset.id));
    if (openId) open(openId, true);
  }
  async function open(id, quiet) {
    openId = id;
    let r; try { r = await api('get', { id }); } catch (e) { if (!quiet) toast(e.message, true); return; }
    if (!r.is_read) { api('update', { id, fields: { is_read: true } }).then(() => { const tr = document.querySelector(`tr[data-id="${id}"]`); if (tr) tr.classList.remove('unread'); }).catch(() => {}); }
    const rows = [['Reference #', r.ref], ['Received', when(r.created_at)], ['Type', KIND[r.kind]], ['Department', r.category], ['Item / service', r.item], ['Brand preference', r.brand], ['Size / color', r.size_color],
      ['Quantity', r.quantity], ['Needed by', r.needed_by], ['Budget', r.budget], ['Customization', r.customization], ['Message', r.message], ['Pickup / delivery', r.delivery_pref], ['This is for', r.use_type],
      ['Name', r.name], ['Email', r.email], ['Phone', r.phone], ['Best way to reach', r.reach_by], ['Sent from page', r.source_page]].filter(([, v]) => v !== null && v !== '' && v !== undefined);
    const subj = encodeURIComponent(`Re: your request ${r.ref} — Wayne's Fashion`), tel = String(r.phone || '').replace(/[^\d+]/g, '');
    $('detail').innerHTML = `<div class="card detail"><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap"><h2 style="margin:0">${esc(r.ref)} — ${esc(r.name)}</h2><button class="btn sm" id="closeD">✕ Close</button></div>
      <p><a class="btn sm p" href="mailto:${esc(r.email)}?subject=${subj}">✉️ Reply by email</a> ${tel ? `<a class="btn sm" href="tel:${tel}">📞 Call</a> <a class="btn sm" href="sms:${tel}">💬 Text</a>` : ''}</p>
      <dl>${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${k === 'Sent from page' ? `<a href="${esc(v)}" target="_blank" rel="noopener">${esc(v)}</a>` : esc(v)}</dd>`).join('')}</dl>
      ${r.files.length ? `<h3>Artwork / photos</h3><div class="files">${r.files.map(f => `<a href="/api/inquiries/admin?file=${f.id}" target="_blank" rel="noopener">${/^image\/(jpeg|png|webp|gif)$/.test(f.mime) ? `<img src="/api/inquiries/admin?file=${f.id}" alt="${esc(f.filename)}">` : '📄'} ${esc(f.filename)}</a> <a class="btn sm" href="/api/inquiries/admin?file=${f.id}&dl=1">Download</a>`).join('')}</div>` : ''}
      <h3>Update</h3><div class="filters"><select id="dStatus">${Object.entries(STAT).map(([k, v]) => `<option value="${k}" ${k === r.status ? 'selected' : ''}>${v}</option>`).join('')}</select>
      <button class="btn sm" id="dUnread">Mark unread</button></div>
      <label for="dNotes"><b>Notes (only admins see these)</b></label><textarea id="dNotes" style="width:100%;min-height:80px;margin:6px 0">${esc(r.admin_notes || '')}</textarea>
      <button class="btn sm p" id="dSave">Save</button>
      <h3>Email notifications</h3><p>Store alert: <span class="pill ${r.notify_status}">${NOTE[r.notify_status] || r.notify_status}</span> (${r.notify_attempts} attempt${r.notify_attempts === 1 ? '' : 's'}) • Customer confirmation: <span class="pill ${r.customer_email_status}">${NOTE[r.customer_email_status] || r.customer_email_status}</span>
      ${r.notify_status !== 'sent' ? ' <button class="btn sm" id="dRetry">Retry store alert</button>' : ''}</p>
      ${r.emails.length ? `<div class="scroll"><table><tr><th>When</th><th>To</th><th>Result</th></tr>${r.emails.map(e => `<tr><td>${esc(when(e.created_at))}</td><td>${esc(e.kind)}: ${esc(e.recipients)}</td><td><span class="pill ${e.status}">${esc(NOTE[e.status] || e.status)}</span> ${esc(e.error || '')}</td></tr>`).join('')}</table></div>` : ''}</div>`;
    $('closeD').onclick = () => { openId = null; $('detail').innerHTML = ''; };
    $('dSave').onclick = async () => { try { await api('update', { id, fields: { status: $('dStatus').value, admin_notes: $('dNotes').value } }); toast('Saved'); load(); } catch (e) { toast(e.message, true); } };
    $('dUnread').onclick = async () => { await api('update', { id, fields: { is_read: false } }).catch(() => {}); openId = null; $('detail').innerHTML = ''; load(); };
    if ($('dRetry')) $('dRetry').onclick = async () => { try { const x = await api('retry', { id }); toast(x.sent ? 'Alert sent' : 'Still failing — check the email setup in Vercel', !x.sent); open(id); load(); } catch (e) { toast(e.message, true); } };
    if (!quiet) $('detail').scrollIntoView({ behavior: 'smooth' });
  }
  async function emails() {
    try { const d = await api('emails'); $('erows').innerHTML = d.rows.map(e => `<tr><td>${esc(when(e.created_at))}</td><td>${esc(e.ref || '')}</td><td>${esc(e.recipients)}</td><td>${esc(e.kind)}</td><td>${esc(e.subject)}</td><td><span class="pill ${e.status}">${esc(NOTE[e.status] || e.status)}</span> ${esc(e.error || '')}</td></tr>`).join('') || '<tr><td colspan="6">No emails yet.</td></tr>'; }
    catch (e) { toast(e.message, true); }
  }
  document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => {
    document.querySelectorAll('[data-tab]').forEach(x => x.classList.toggle('on', x === b));
    $('inbox').hidden = b.dataset.tab !== 'inbox'; $('emails').hidden = b.dataset.tab !== 'emails';
    if (b.dataset.tab === 'emails') emails();
  });
  let qt; $('q').oninput = () => { clearTimeout(qt); qt = setTimeout(load, 300); };
  ['fStatus', 'fKind', 'fUnread'].forEach(id => $(id).onchange = load);
  setInterval(() => { if (!$('appView').hidden && !document.hidden) load(); }, 60000);
  start();
})();
