/* Swift Brew landing page: mobile menu, gentle scroll reveal, event inquiry form. */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };

  /* mobile menu */
  var burger = $('#burger'), menu = $('#menu');
  function setMenu(open) { menu.classList.toggle('open', open); burger.setAttribute('aria-expanded', String(open)); burger.setAttribute('aria-label', open ? 'Close menu' : 'Open menu'); }
  burger.addEventListener('click', function () { setMenu(!menu.classList.contains('open')); });
  menu.addEventListener('click', function (e) { if (e.target.closest('a')) setMenu(false); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && menu.classList.contains('open')) { setMenu(false); burger.focus(); } });

  /* scroll reveal — elements already on screen are shown immediately so nothing flickers */
  var rv = [].slice.call(document.querySelectorAll('.rv'));
  if ('IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    rv.forEach(function (el) { if (el.getBoundingClientRect().top < innerHeight) el.classList.add('in'); });
    document.documentElement.classList.add('js');
    var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }); }, { rootMargin: '0px 0px -8% 0px' });
    rv.forEach(function (el) { if (!el.classList.contains('in')) io.observe(el); });
  }

  /* ---------- inquiry form ---------- */
  var form = $('#sbForm'); if (!form) return;
  var started = Date.now(), sending = false;
  var key = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2);
  var today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  $('#eventDate').min = today; $('#altDate').min = today;

  var errBox = $('#formErr'), btn = $('#sbSubmit');
  function val(n) { var el = form.elements[n]; return el ? String(el.value || '').trim() : ''; }
  function checked(n) { return [].slice.call(form.querySelectorAll('input[name="' + n + '"]:checked')).map(function (i) { return i.value; }); }
  function mark(el, bad) { if (el.tagName === 'FIELDSET') el.classList.toggle('fieldset-invalid', bad); else el.setAttribute('aria-invalid', bad ? 'true' : 'false'); }

  function check() {
    var problems = [], first = null;
    function need(ok, el, msg) { mark(el, !ok); if (!ok) { problems.push(msg); if (!first) first = el; } }
    need(val('name').length >= 2, $('#name'), 'your full name');
    need(/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]{2,}$/.test(val('email')), $('#email'), 'a valid email address');
    var d = val('phone').replace(/\D/g, '');
    need(d.length >= 10 && d.length <= 15, $('#phone'), 'a valid phone number');
    need(!!val('eventType'), $('#eventType'), 'the event type');
    need(!!val('eventDate') && val('eventDate') >= today, $('#eventDate'), 'a preferred event date (today or later)');
    need(!val('altDate') || val('altDate') >= today, $('#altDate'), 'an alternative date that is not in the past');
    need(!!val('startTime'), $('#startTime'), 'the start time');
    need(!!val('endTime') && val('endTime') !== val('startTime'), $('#endTime'), 'the end time');
    need(val('location').length >= 3, $('#location'), 'the event location');
    var g = Number(val('guests'));
    need(Number.isInteger(g) && g >= 1 && g <= 100000, $('#guests'), 'the estimated number of guests');
    need(checked('beverages').length > 0, $('#bevSet'), 'at least one beverage preference');
    need(checked('setting').length > 0, $('#setSet'), 'indoor or outdoor');
    need(checked('contactMethod').length > 0, $('#contactSet'), 'your preferred contact method');
    return { problems: problems, first: first };
  }
  function showErr(html) { errBox.innerHTML = html; errBox.hidden = false; errBox.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
  form.addEventListener('change', function (e) { var f = e.target.closest('fieldset'); if (f) f.classList.remove('fieldset-invalid'); else if (e.target.getAttribute('aria-invalid') === 'true' && e.target.value) e.target.setAttribute('aria-invalid', 'false'); });

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (sending) return; // duplicate-click guard
    errBox.hidden = true;
    var c = check();
    if (c.problems.length) { showErr('Please add ' + c.problems.join(', ') + '.'); var f = c.first.querySelector ? (c.first.querySelector('input') || c.first) : c.first; f.focus({ preventScroll: true }); return; }
    var body = {
      name: val('name'), organization: val('organization'), email: val('email'), phone: val('phone'), eventType: val('eventType'),
      eventDate: val('eventDate'), altDate: val('altDate'), startTime: val('startTime'), endTime: val('endTime'), location: val('location'),
      guests: Number(val('guests')), budget: val('budget'), beverages: checked('beverages'), setting: checked('setting')[0], details: val('details'),
      contactMethod: checked('contactMethod')[0], website: val('website'), sourcePage: '/swift-brew', idempotencyKey: key, elapsedMs: Date.now() - started
    };
    sending = true; btn.disabled = true; btn.textContent = 'Sending…';
    fetch('/api/swift-brew/submit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { status: r.status, j: j }; }); })
      .then(function (res) {
        if (res.status === 200 && res.j.ok) {
          $('#sbRef').textContent = res.j.ref;
          form.hidden = true; var done = $('#sbDone'); done.hidden = false;
          $('#formCard').scrollIntoView({ block: 'start' }); done.focus({ preventScroll: true });
          return;
        }
        fail(res.j.error || 'Something went wrong.', res.status >= 500);
      })
      .catch(function () { fail('We could not reach our inquiry system.', true); });
  });
  function fail(msg, offerBackup) {
    sending = false; btn.disabled = false; btn.textContent = 'Request Event Availability & Quote';
    var esc = function (s) { return String(s).replace(/[&<>"]/g, function (ch) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]; }); };
    var html = esc(msg);
    if (offerBackup) {
      var lines = ['Swift Brew event inquiry', 'Name: ' + val('name'), 'Organization: ' + val('organization'), 'Email: ' + val('email'), 'Phone: ' + val('phone'),
        'Event type: ' + val('eventType'), 'Preferred date: ' + val('eventDate'), 'Alternative date: ' + val('altDate'), 'Time: ' + val('startTime') + ' – ' + val('endTime'),
        'Location: ' + val('location'), 'Guests: ' + val('guests'), 'Beverages: ' + checked('beverages').join(', '), 'Budget: ' + val('budget'),
        'Indoor/outdoor: ' + checked('setting').join(''), 'Preferred contact: ' + checked('contactMethod').join(''), 'Details: ' + val('details')];
      var mail = 'mailto:nelsonnile@gmail.com?subject=' + encodeURIComponent('Swift Brew event inquiry — ' + val('name')) + '&body=' + encodeURIComponent(lines.join('\n'));
      html += ' Your details are still here — you can <a href="' + mail + '">send them by email</a> or call/text <a href="tel:+16265370765">(626) 537-0765</a>.';
    }
    showErr(html);
  }
})();
