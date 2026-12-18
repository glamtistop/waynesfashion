/* Branded emails (customer confirmation + internal admin notifications), sent through Resend's HTTPS API. */
const { EVENT, config } = require('./config');

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const IMG = EVENT.siteUrl + '/images/dena/email/';
const RED = '#8e0b0b', GREEN = '#0f4d2a', GOLD = '#d4a017', CREAM = '#fff8ea';

const methodLabel = m => m === 'delivery' ? 'Delivery requested (we will contact you)' : 'Pickup';
const fullAddress = r => [r.street, r.unit, r.city && `${r.city}, ${r.state || 'CA'} ${r.delivery_zip || ''}`].filter(Boolean).join(', ');
const mapsLink = r => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(fullAddress(r));

function shell(inner, { preheader = '', center = true } = {}) {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(EVENT.name)}</title></head>
<body style="margin:0;padding:0;background:#f3ede2;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3ede2;"><tr><td align="center" style="padding:18px 10px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:14px;overflow:hidden;border:3px solid ${GOLD};font-family:Arial,Helvetica,sans-serif;color:#222;${center ? 'text-align:center;' : ''}">
<tr><td style="background:${RED};padding:16px 18px;" align="center">
  <table role="presentation" cellpadding="0" cellspacing="0" width="100%"><tr>
    <td align="center" width="45%"><a href="https://mytriberise.org"><img src="${IMG}mtr-gold.png" width="150" alt="My TRIBE Rise — MYTRIBERISE.ORG" style="display:block;border:0;width:100%;max-width:150px;height:auto;margin:0 auto;"></a></td>
    <td align="center" width="10%" style="color:${GOLD};font-size:28px;">|</td>
    <td align="center" width="45%"><a href="https://waynesfashion.com"><img src="${IMG}waynes-top.png" width="210" alt="Wayne's Fashion — WAYNESFASHION.COM" style="display:block;border:0;width:100%;max-width:210px;height:auto;margin:0 auto;"></a></td>
  </tr></table>
  <div style="color:#fff;letter-spacing:4px;font-size:12px;font-weight:bold;margin-top:10px;">IN PARTNERSHIP PRESENTS</div>
  <div style="color:${GOLD};font-family:Georgia,'Times New Roman',serif;font-size:30px;font-weight:bold;letter-spacing:1px;margin-top:4px;">CHRISTMAS IN DENA</div>
</td></tr>
${center ? `<tr><td style="background:${GREEN};padding:9px 16px;" align="center"><div style="color:${GOLD};font-weight:bold;font-size:14px;letter-spacing:1px;line-height:1.4;">🎄 TREES SPONSORED BY MY TRIBE RISE</div></td></tr>` : ''}
${inner}
<tr><td align="center" style="text-align:center;padding:18px 12px 8px;border-top:1px solid #eee;" align="center">
  <table role="presentation" cellpadding="0" cellspacing="0" width="100%"><tr>
    <td align="center" width="33%"><a href="https://mytriberise.org"><img src="${IMG}mtr-black.png" width="110" alt="My TRIBE Rise — MYTRIBERISE.ORG" style="display:block;border:0;width:100%;max-width:110px;height:auto;margin:0 auto;"></a></td>
    <td align="center" width="34%"><a href="https://waynesfashion.com"><img src="${IMG}waynes-bottom.png" width="150" alt="Wayne's Fashion — WAYNESFASHION.COM" style="display:block;border:0;width:100%;max-width:150px;height:auto;margin:0 auto;"></a></td>
    <td align="center" width="33%"><a href="https://printqueen3d.com"><img src="${IMG}pq3d.png" width="115" alt="Print Queen 3D — PRINTQUEEN3D.COM" style="display:block;border:0;width:100%;max-width:115px;height:auto;margin:0 auto;"></a></td>
  </tr></table>
</td></tr>
</table></td></tr></table></body></html>`;
}

const crow = (k, v) => `<tr><td align="center" style="padding:8px 10px;text-align:center;border-bottom:1px solid #f2f2f2;"><div style="color:#666;font-size:13px;">${esc(k)}</div><div style="font-size:16px;font-weight:bold;margin-top:2px;">${v}</div></td></tr>`;
const row = (k, v) => `<tr><td align="center" style="text-align:center;padding:7px 10px;color:#666;font-size:14px;white-space:nowrap;vertical-align:top;">${esc(k)}</td><td style="padding:7px 10px;font-size:15px;font-weight:bold;">${v}</td></tr>`;

const REPLY_PHONE = '310-936-1893', REPLY_SMS = '+13109361893';
const smsLink = body => `sms:${REPLY_SMS}?&body=${encodeURIComponent(body)}`;

/* "No longer need your tree?" — in every customer email: text us so the tree can go to another family; no reply in 24 hours = removed */
function releaseBlock(r) {
  const who = `${r.first_name} ${r.last_name} (${r.confirmation})`;
  const link = smsLink(`I no longer need my Christmas tree. Please donate it to another family and remove me from the list.\n${who}`);
  return `<tr><td align="center" style="text-align:center;padding:8px 24px;">
  <div style="background:#fff5f5;border:2px dashed ${RED};border-radius:12px;padding:14px 16px;font-size:15px;line-height:1.55;">
    <div style="font-weight:bold;color:${RED};font-size:16px;">❤️ No longer need your tree? Please let us know ASAP</div>
    <div style="margin:6px 0 10px;">If you no longer need your Christmas tree, please text us as soon as possible at <b>${esc(REPLY_PHONE)}</b> so your tree can be donated to another family and we can remove you from the donation list.
    <b>If we don’t hear from you within 24 hours, we will automatically remove you from the donation list.</b></div>
    <a href="${link}" style="display:inline-block;background:${RED};color:#fff;text-decoration:none;font-weight:bold;padding:10px 18px;border-radius:30px;">Text us: I no longer need my tree</a>
  </div></td></tr>`;
}
const releaseText = () => ['NO LONGER NEED YOUR TREE? PLEASE LET US KNOW ASAP',
  `If you no longer need your Christmas tree, please text us as soon as possible at ${REPLY_PHONE} so your tree can be donated to another family and we can remove you from the donation list. If we don't hear from you within 24 hours, we will automatically remove you from the donation list.`];

const standLine = r => r.stand_bowl ? 'Tree stand + water bowl requested: $15, paid upon delivery.' : 'Tree stand requested: $10, paid upon delivery.';
const standShort = r => r.stand_bowl ? 'Stand + water bowl — $15, paid upon delivery' : 'Stand — $10, paid upon delivery';
const ONSITE = 'Tree stand $10, or stand + water bowl $15 — available on-site, with installation if needed.';
const PICKUP_CONTACT = 'We got your reservation! We will contact you once your tree is available for pickup. Please wait to hear from us before coming to pick it up.';
const DELIVERY_CONTACT = 'We got your reservation! Our delivery driver will contact you to schedule your delivery date and time.';

/* Update sent to everyone with a reservation (admin button): we'll contact you when your tree is ready */
function reservationUpdate(r) {
  const pickup = r.method === 'pickup';
  const subject = pickup ? `We got your reservation — we'll contact you when your Christmas tree is ready for pickup — ${r.confirmation}` : `We got your reservation — our delivery driver will contact you — ${r.confirmation}`;
  const msg = pickup ? PICKUP_CONTACT : DELIVERY_CONTACT;
  const html = shell(`
<tr><td align="center" style="text-align:center;padding:22px 24px 6px;" align="center">
  <div style="font-family:Georgia,'Times New Roman',serif;font-size:23px;font-weight:bold;color:${GREEN};line-height:1.25;">🎄 Your Christmas tree is reserved</div>
  <p style="font-size:16px;line-height:1.5;margin:12px 0 4px;">Hi ${esc(r.first_name)}, thank you for registering for Christmas in DENA!</p>
</td></tr>
<tr><td align="center" style="text-align:center;padding:8px 24px;">
  <div style="background:${CREAM};border:2px solid ${GOLD};border-radius:12px;padding:16px;font-size:17px;line-height:1.5;font-weight:bold;color:${RED};">📣 ${esc(msg)}</div>
</td></tr>
<tr><td align="center" style="text-align:center;padding:8px 24px;">
  <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border:1px solid #eee;border-radius:10px;">
    ${crow('Name', esc(r.first_name + ' ' + r.last_name))}
    ${crow('Confirmation #', `<span style="color:${RED};font-size:18px;letter-spacing:1px;">${esc(r.confirmation)}</span>`)}
    ${crow('Method', esc(methodLabel(r.method)))}
    ${pickup ? crow('Pickup location', esc(EVENT.pickupAddress)) + crow('Pickup dates', esc(EVENT.pickupDates)) + crow('Pickup hours', esc(EVENT.pickupHours)) : crow('Delivery address', esc(fullAddress(r))) + (r.needs_stand ? crow('Tree stand', esc(standShort(r))) : '')}
  </table>
</td></tr>
<tr><td align="center" style="text-align:center;padding:10px 24px 4px;font-size:15px;line-height:1.5;">
  🎄 <b style="color:${GREEN};">Tree stand $10</b>, or <b style="color:${GREEN};">stand + water bowl $15</b>${pickup ? ' — available on-site, with installation if needed.' : ' — paid upon delivery. Need one? Call or text ' + esc(EVENT.phone) + '.'}
</td></tr>
${releaseBlock(r)}
<tr><td align="center" style="text-align:center;padding:10px 24px 18px;font-size:13px;color:#666;line-height:1.5;">
  Please keep your confirmation number. Questions? Call or text <a href="tel:+13109361893" style="color:${RED};">${esc(EVENT.phone)}</a>.<br>
  You received this email because you reserved a tree at waynesfashion.com/trees.
</td></tr>`, { preheader: msg });
  const text = [`Hi ${r.first_name}, thank you for registering for Christmas in DENA!`, '', msg, '', `Confirmation #: ${r.confirmation}`, `Method: ${methodLabel(r.method)}`,
    ...(pickup ? [`Pickup location: ${EVENT.pickupAddress}`, `Pickup dates: ${EVENT.pickupDates}`, `Pickup hours: ${EVENT.pickupHours}`] : [`Delivery address: ${fullAddress(r)}`, ...(r.needs_stand ? [standLine(r)] : [])]),
    '', pickup ? ONSITE : `Tree stand $10, or stand + water bowl $15 — paid upon delivery. Need one? Call or text ${EVENT.phone}.`,
    '', ...releaseText(), '', `Questions? Call or text ${EVENT.phone}.`, 'My TRIBE Rise • Wayne’s Fashion • Print Queen 3D'].join('\n');
  return { subject, html, text };
}

/* "Your tree is ready for pickup" — sent from the admin page to the people you select */
/* Text-back line for the "ready for pickup" email: 1 = needs a stand, 2 = doesn't, plus arrival time. */
function standReply(r) {
  const who = `${r.first_name} ${r.last_name} (${r.confirmation})`;
  const none = smsLink(`1 - I don't need a stand. Arriving around: \n${who}`);
  const stand = smsLink(`2 - I need a tree stand ($10). Arriving around: \n${who}`);
  const bowl = smsLink(`3 - I need a stand + water bowl ($15). Arriving around: \n${who}`);
  const btn = (href, label, solid) => `<a href="${href}" style="display:inline-block;${solid ? `background:${GREEN};color:#fff;padding:11px 18px;` : `background:#fff;color:${GREEN};border:2px solid ${GREEN};padding:9px 18px;`}text-decoration:none;font-weight:bold;border-radius:30px;margin:0 4px 8px;">${label}</a>`;
  const html = `<tr><td align="center" style="text-align:center;padding:8px 24px;" align="center">
  <div style="background:#fff;border:2px solid ${RED};border-radius:12px;padding:14px 16px;font-size:16px;line-height:1.5;text-align:center;">
    <div style="font-weight:bold;color:${GREEN};font-size:18px;">🎄 Tree stands</div>
    <div style="margin:6px 0;">Tree stand <b>$10</b>, or stand + water bowl <b>$15</b> — available on-site, with installation if needed.</div>
    <div style="margin:6px 0 12px;"><b style="color:${RED};">Please text ${esc(REPLY_PHONE)} before you arrive</b> so we can have it ready: reply <b>1</b> for no stand, <b>2</b> for a stand (<b>$10</b>), or <b>3</b> for a stand &amp; water bowl (<b>$15</b>), plus your <b>estimated arrival time</b>.</div>
    ${btn(none, '1 — I don’t need a stand', false)}
    ${btn(stand, '2 — Stand ($10)', true)}
    ${btn(bowl, '3 — Stand &amp; water bowl ($15)', true)}
    <div style="font-size:13px;color:#666;">Tapping a button opens a text to ${esc(REPLY_PHONE)} — add your arrival time and send.</div>
  </div></td></tr>`;
  const text = ['TREE STANDS: Tree stand $10, or stand + water bowl $15 — available on-site, with installation if needed.',
    `Please text ${REPLY_PHONE} before you arrive so we can have it ready: reply 1 for no stand, 2 for a stand ($10), or 3 for a stand & water bowl ($15), plus your estimated arrival time.`,
    `Example: "2 - arriving around 3 PM - ${who}"`];
  return { html, text };
}

/* Highlighted "text to confirm by 4 PM" block (today notice) */
function confirmBlock(r, by = '4:00 PM', urgent = false) {
  const who = `${r.first_name} ${r.last_name} (${r.confirmation})`;
  const link = smsLink(`CONFIRMING my tree pickup today.\nConf #: ${r.confirmation}\nName: ${r.first_name} ${r.last_name}\n${urgent ? 'Time for pickup' : 'ETA (arrival time)'}: \nStand needed? (1 = no stand, 2 = stand $10, 3 = stand + water bowl $15): \nConf #: ${r.confirmation}`);
  const html = `<tr><td align="center" style="text-align:center;padding:8px 24px;">
  <div style="background:#fff200;border:3px solid ${RED};border-radius:12px;padding:16px;font-size:17px;line-height:1.5;text-align:center;color:#222;">
    <div style="font-weight:bold;color:${RED};font-size:21px;letter-spacing:0.5px;">${urgent ? '🚨 URGENT: CONFIRM YOUR PICKUP BY ' + by + ' TODAY 🚨' : '⚠️ PLEASE TEXT TO CONFIRM YOUR PICKUP ⚠️'}</div>
    <div style="margin:8px 0;"><b>Text <a href="sms:${REPLY_SMS}" style="color:${RED};">${esc(REPLY_PHONE)}</a>${urgent ? ' right away' : ''}</b> with your:</div>
    <div style="margin:4px 0 10px;font-weight:bold;">${urgent ? '✅ Confirmation # &nbsp;•&nbsp; ' : ''}✅ Name &nbsp;•&nbsp; ✅ ${urgent ? 'Time for pickup' : 'ETA (arrival time)'} &nbsp;•&nbsp; ✅ If a stand is needed</div>
    <div style="margin:8px 0 12px;background:#fff;border-radius:8px;padding:10px 12px;font-weight:bold;color:${RED};">${urgent ? `If your pickup is not confirmed by ${by} today, your reservation will be canceled and your tree will be given to a family in need.` : `If we do not receive a response by ${by} today, your reservation will be canceled and your tree will be donated to another family.`}</div>
    <a href="${link}" style="display:inline-block;background:${RED};color:#fff;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:30px;font-size:16px;">📱 Text to confirm now</a>
  </div></td></tr>`;
  const text = urgent ? [`*** URGENT: CONFIRM YOUR PICKUP BY ${by} TODAY ***`,
    `Text ${REPLY_PHONE} RIGHT AWAY with your CONFIRMATION #, NAME, TIME FOR PICKUP, and IF A STAND IS NEEDED.`,
    `If your pickup is not confirmed by ${by} today, your reservation will be canceled and your tree will be given to a family in need.`,
    `Example: "${r.confirmation} - ${r.first_name} ${r.last_name} - picking up at 2 PM - 2 (stand)"`] : ['*** PLEASE TEXT TO CONFIRM YOUR PICKUP ***',
    `Text ${REPLY_PHONE} with your NAME, ETA (arrival time), and IF A STAND IS NEEDED.`,
    `If we do not receive a response by ${by} today, your reservation will be canceled and your tree will be donated to another family.`,
    `Example: "${r.first_name} ${r.last_name} - arriving around 2 PM - 2 (stand) - ${r.confirmation}"`];
  return { html, text };
}

/* "Can't make pickup? Switch to delivery" block (scheduled-pickup notices) */
function deliveryOption(r) {
  const who = `${r.first_name} ${r.last_name} (${r.confirmation})`;
  const link = smsLink(`DELIVERY - I can't pick up. Please switch my tree to delivery.\nMy address: \n${who}`);
  const html = `<tr><td align="center" style="text-align:center;padding:8px 24px;">
  <div style="background:${CREAM};border:2px solid ${GREEN};border-radius:12px;padding:14px 16px;font-size:16px;line-height:1.5;">
    <div style="font-weight:bold;color:${GREEN};font-size:17px;">🚚 Can’t make it to pickup? We offer FREE delivery!</div>
    <div style="margin:6px 0 10px;">If you aren’t available to pick up your tree, please text us right away at <b>${esc(REPLY_PHONE)}</b> to have your pickup switched to delivery — there is <b>no delivery charge</b>. Include your delivery address, and our driver will contact you to schedule a time.</div>
    <a href="${link}" style="display:inline-block;background:${GREEN};color:#fff;text-decoration:none;font-weight:bold;padding:11px 18px;border-radius:30px;">Text us: switch me to delivery</a>
  </div></td></tr>`;
  const text = ['CAN\'T MAKE IT TO PICKUP? WE OFFER FREE DELIVERY!', `If you aren't available to pick up your tree, please text us right away at ${REPLY_PHONE} to have your pickup switched to delivery. There is no delivery charge. Include your delivery address, and our driver will contact you to schedule a time.`];
  return { html, text };
}

function readyForPickup(r) {
  const reply = standReply(r);
  const subject = `🎄 Your Christmas tree is ready for pickup! ${r.confirmation} — Christmas in DENA`;
  const html = shell(`
<tr><td align="center" style="text-align:center;padding:22px 24px 6px;" align="center">
  <div style="font-family:Georgia,'Times New Roman',serif;font-size:25px;font-weight:bold;color:${GREEN};line-height:1.25;">🎄 YOUR CHRISTMAS TREE IS READY FOR PICKUP!</div>
  <p style="font-size:16px;line-height:1.5;margin:12px 0 4px;">Hi ${esc(r.first_name)}, great news — your Christmas tree is ready. Come pick it up during pickup hours.</p>
</td></tr>
${reply.html}
<tr><td align="center" style="text-align:center;padding:6px 24px 4px;">
  <div style="background:${CREAM};border:2px solid ${GOLD};border-radius:12px;padding:14px 16px;">
    <div style="font-weight:bold;color:${GREEN};font-size:15px;letter-spacing:1px;">📍 PICKUP LOCATION</div>
    <div style="font-size:16px;margin:4px 0 10px;">${esc(EVENT.pickupAddressLine1)}<br>${esc(EVENT.pickupAddressLine2)}</div>
    <div style="font-weight:bold;color:${GREEN};font-size:15px;letter-spacing:1px;">📅 PICKUP DATES</div>
    <div style="font-size:16px;margin:4px 0 10px;">${esc(EVENT.pickupDates)}</div>
    <div style="font-weight:bold;color:${GREEN};font-size:15px;letter-spacing:1px;">🕙 PICKUP HOURS</div>
    <div style="font-size:16px;margin:4px 0 14px;">${esc(EVENT.pickupHours)}</div>
    <a href="${EVENT.directionsUrl}" style="display:inline-block;background:${GREEN};color:#fff;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:30px;">Get Directions</a>
  </div></td></tr>
<tr><td align="center" style="text-align:center;padding:8px 24px;">
  <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border:1px solid #eee;border-radius:10px;">
    ${crow('Name', esc(r.first_name + ' ' + r.last_name))}
    ${crow('Confirmation #', `<span style="color:${RED};font-size:18px;letter-spacing:1px;">${esc(r.confirmation)}</span>`)}
  </table>
</td></tr>
<tr><td align="center" style="text-align:center;padding:12px 24px 6px;font-size:15px;line-height:1.5;">
  Please show your <b>confirmation number</b> when you arrive.
</td></tr>
${releaseBlock(r)}
<tr><td align="center" style="text-align:center;padding:4px 24px 18px;font-size:13px;color:#666;line-height:1.5;">
  Questions? Call or text <a href="tel:+13109361893" style="color:${RED};">${esc(EVENT.phone)}</a>.<br>
  You received this email because you reserved a tree at waynesfashion.com/trees.
</td></tr>`, { preheader: `Your tree is ready — pick it up at ${EVENT.pickupAddress}, ${EVENT.pickupHours}` });
  const text = ['YOUR CHRISTMAS TREE IS READY FOR PICKUP!', '', `Hi ${r.first_name}, great news — your Christmas tree is ready. Come pick it up during pickup hours.`, '',
    ...reply.text, '',
    `PICKUP LOCATION: ${EVENT.pickupAddress}`, `PICKUP DATES: ${EVENT.pickupDates}`, `PICKUP HOURS: ${EVENT.pickupHours}`, `Directions: ${EVENT.directionsUrl}`, '',
    `Confirmation #: ${r.confirmation} (please show it when you arrive)`, '',
    ...releaseText(), '', `Questions? Call or text ${EVENT.phone}.`, 'My TRIBE Rise • Wayne’s Fashion • Print Queen 3D'].join('\n');
  return { subject, html, text };
}

/* Scheduled-pickup notices sent from the admin page to the people you select:
   kind 'today'    -> "available for pickup today after 12:00 PM" + text-to-confirm by 4 PM
   kind 'tomorrow' -> "due to high demand, available tomorrow starting at 12:00 PM (noon)" */
const SPONSOR = 'Trees sponsored by My TRIBE Rise';
const laDate = (days = 0, now = new Date()) => new Date(now.getTime() + days * 86400000)
  .toLocaleDateString('en-US', { timeZone: 'America/Los_Angeles', weekday: 'long', month: 'long', day: 'numeric' });
const PICKUP_NOTICE = {
  urgent: { days: 0, time: 'today', when: 'today', after: `today until ${EVENT.pickupHours.split('–').pop().trim()}`, confirm: '3:00 PM', urgent: true,
    headline: '🚨 URGENT: PLEASE CONFIRM YOUR TREE PICKUP BY 3:00 PM TODAY',
    intro: d => `Your free Christmas tree is reserved and ready for pickup today, ${d} — but we have not received your pickup confirmation yet. If your pickup is not confirmed by 3:00 PM today, your reservation will be canceled and your tree will be given to a family in need. Please text 310-936-1893 right away with your confirmation number, time for pickup, and whether you need a stand.` },
  today: { days: 0, time: '12:00 PM', when: 'today', after: 'after 12:00 PM (noon)', confirm: '4:00 PM',
    headline: 'YOUR CHRISTMAS TREE IS READY FOR PICKUP TODAY!',
    intro: d => `Great news — your Christmas tree will be available for pickup today, ${d}, after 12:00 PM (noon).` },
  now: { days: 0, time: 'now', when: 'now', after: `available now until ${EVENT.pickupHours.split('–').pop().trim()}`,
    headline: 'YOUR CHRISTMAS TREE IS READY FOR PICKUP NOW!',
    intro: d => `Great news — your Christmas tree is ready and available to be picked up now (${d}). Please stop by before pickup hours end today at ${EVENT.pickupHours.split('–').pop().trim()}.` },
  tomorrow: { days: 1, time: '12:00 PM (noon)', when: 'tomorrow', after: 'starting at 12:00 PM (noon)',
    headline: 'UPDATE: YOUR TREE WILL BE READY TOMORROW',
    intro: d => `Thank you for your patience. Due to high demand, your Christmas tree will be available for pickup tomorrow, ${d}, starting at 12:00 PM (noon). We apologize for any inconvenience and appreciate your understanding.` }
};
function pickupNotice(r, kind, now = new Date()) {
  const k = PICKUP_NOTICE[kind];
  if (!k) throw new Error('Unknown pickup notice: ' + kind);
  const day = laDate(k.days, now);
  const reply = standReply(r), deliv = deliveryOption(r);
  const conf = k.confirm ? confirmBlock(r, k.confirm, !!k.urgent) : { html: '', text: [] };
  const subject = kind === 'urgent' ? `🚨 URGENT: Confirm your Christmas tree pickup by 3:00 PM today or it goes to a family in need — ${r.confirmation}`
    : kind === 'now' ? `🎄 Your Christmas tree is ready — pick it up now! — ${r.confirmation}`
    : kind === 'today'
    ? `🎄 Your Christmas tree is ready for pickup today after 12:00 PM — please text to confirm — ${r.confirmation}`
    : `🎄 Pickup update: your Christmas tree will be ready tomorrow at 12:00 PM — ${r.confirmation}`;
  const html = shell(`
<tr><td align="center" style="text-align:center;padding:22px 24px 6px;" align="center">
  <div style="font-family:Georgia,'Times New Roman',serif;font-size:24px;font-weight:bold;color:${GREEN};line-height:1.25;">${esc(k.headline)}</div>
  <p style="font-size:16px;line-height:1.5;margin:12px 0 4px;">Hi ${esc(r.first_name)},</p>
  <p style="font-size:16px;line-height:1.5;margin:4px 0;">${esc(k.intro(day))}</p>
</td></tr>
<tr><td align="center" style="text-align:center;padding:8px 24px;">
  <div style="background:${CREAM};border:2px solid ${GOLD};border-radius:12px;padding:14px 16px;">
    <div style="font-weight:bold;color:${GREEN};font-size:15px;letter-spacing:1px;">🕐 PICKUP TIME</div>
    <div style="font-size:18px;font-weight:bold;color:${RED};margin:4px 0 10px;">${esc(day)} — ${esc(k.after)}</div>
    <div style="font-weight:bold;color:${GREEN};font-size:15px;letter-spacing:1px;">📍 PICKUP LOCATION</div>
    <div style="font-size:16px;margin:4px 0 14px;">${esc(EVENT.pickupAddressLine1)}<br>${esc(EVENT.pickupAddressLine2)}</div>
    <a href="${EVENT.directionsUrl}" style="display:inline-block;background:${GREEN};color:#fff;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:30px;">Get Directions</a>
  </div></td></tr>
${conf.html}
${reply.html}
${deliv.html}
<tr><td align="center" style="text-align:center;padding:8px 24px;">
  <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border:1px solid #eee;border-radius:10px;">
    ${crow('Name', esc(r.first_name + ' ' + r.last_name))}
    ${crow('Confirmation #', `<span style="color:${RED};font-size:18px;letter-spacing:1px;">${esc(r.confirmation)}</span>`)}
  </table>
</td></tr>
<tr><td align="center" style="text-align:center;padding:12px 24px 4px;font-size:15px;line-height:1.5;">
  Please show your <b>confirmation number</b> when you arrive. If you have any questions, please call or text <a href="tel:${REPLY_SMS}" style="color:${RED};font-weight:bold;">${esc(REPLY_PHONE)}</a>.
</td></tr>
${releaseBlock(r)}
<tr><td align="center" style="text-align:center;padding:4px 24px 18px;font-size:13px;color:#666;line-height:1.5;">
  Happy holidays from all of us at Christmas in DENA!<br>
  You received this email because you reserved a tree at waynesfashion.com/trees.
</td></tr>`, { preheader: `${SPONSOR} — pickup ${k.when} (${day}) ${k.after} at ${EVENT.pickupAddress}` });
  const text = [SPONSOR.toUpperCase(), '', k.headline, '', `Hi ${r.first_name},`, '', k.intro(day), '',
    `PICKUP TIME: ${day} — ${k.after}`, `PICKUP LOCATION: ${EVENT.pickupAddress}`, `Directions: ${EVENT.directionsUrl}`, '',
    ...(conf.text.length ? [...conf.text, ''] : []), ...reply.text, '', ...deliv.text, '',
    `Confirmation #: ${r.confirmation} (please show it when you arrive)`, '',
    ...releaseText(), '', `Questions? Call or text ${REPLY_PHONE}.`, 'My TRIBE Rise • Wayne’s Fashion • Print Queen 3D'].join('\n');
  return { subject, html, text };
}

function customerConfirmation(r) {
  const pickup = r.method === 'pickup';
  const subject = `Your Christmas tree is reserved! Confirmation ${r.confirmation} — Christmas in DENA`;
  const details = pickup
    ? `<tr><td align="center" style="text-align:center;padding:6px 24px 4px;">
        <div style="background:${CREAM};border:2px solid ${GOLD};border-radius:12px;padding:14px 16px;">
          <div style="font-weight:bold;color:${GREEN};font-size:15px;letter-spacing:1px;">📍 PICKUP LOCATION</div>
          <div style="font-size:16px;margin:4px 0 10px;">${esc(EVENT.pickupAddressLine1)}<br>${esc(EVENT.pickupAddressLine2)}</div>
          <div style="font-weight:bold;color:${GREEN};font-size:15px;letter-spacing:1px;">📅 PICKUP DATES</div>
          <div style="font-size:16px;margin:4px 0 10px;">${esc(EVENT.pickupDates)}</div>
          <div style="font-weight:bold;color:${GREEN};font-size:15px;letter-spacing:1px;">🕙 PICKUP HOURS</div>
          <div style="font-size:16px;margin:4px 0 14px;">${esc(EVENT.pickupHours)}</div>
          <div style="background:#fff;border-left:4px solid ${RED};padding:10px 12px;margin:0 0 14px;font-size:16px;font-weight:bold;color:${RED};">📣 ${esc(PICKUP_CONTACT)}</div>
          <a href="${EVENT.directionsUrl}" style="display:inline-block;background:${GREEN};color:#fff;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:30px;">Get Directions</a>
        </div></td></tr>`
    : `<tr><td align="center" style="text-align:center;padding:6px 24px 4px;">
        <div style="background:${CREAM};border:2px solid ${GOLD};border-radius:12px;padding:14px 16px;font-size:16px;line-height:1.5;">
          <div style="font-weight:bold;color:${GREEN};font-size:15px;letter-spacing:1px;">🚚 DELIVERY</div>
          Our delivery driver will contact you to schedule your delivery date and time.
          <div style="margin-top:8px;color:#555;font-size:14px;">Delivery address on file: ${esc(fullAddress(r))}</div>
          ${r.needs_stand ? `<div style="margin-top:8px;font-weight:bold;color:${RED};">🎄 ${esc(standLine(r))}</div>` : ''}
        </div></td></tr>`;
  const html = shell(`
<tr><td align="center" style="text-align:center;padding:22px 24px 6px;" align="center">
  <div style="font-family:Georgia,'Times New Roman',serif;font-size:24px;font-weight:bold;color:${GREEN};line-height:1.25;">🎄 YOUR CHRISTMAS TREE HAS BEEN RESERVED!</div>
  <p style="font-size:16px;line-height:1.5;margin:12px 0 4px;">Thank you for registering for Christmas in DENA. We look forward to helping make your holiday season special!</p>
</td></tr>
<tr><td align="center" style="text-align:center;padding:8px 24px;">
  <div style="background:${CREAM};border:2px solid ${GOLD};border-radius:12px;padding:16px;font-size:17px;line-height:1.5;font-weight:bold;color:${RED};">✅ ${esc(pickup ? PICKUP_CONTACT : DELIVERY_CONTACT)}</div>
</td></tr>
<tr><td align="center" style="text-align:center;padding:8px 24px;">
  <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border:1px solid #eee;border-radius:10px;">
    ${crow('Name', esc(r.first_name + ' ' + r.last_name))}
    ${crow('Confirmation #', `<span style="color:${RED};font-size:18px;letter-spacing:1px;">${esc(r.confirmation)}</span>`)}
    ${crow('Status', 'Reserved ✅')}
    ${crow('Method', esc(methodLabel(r.method)))}
  </table>
</td></tr>
${details}
<tr><td align="center" style="text-align:center;padding:12px 24px 6px;font-size:15px;line-height:1.5;">
  🎄 <b style="color:${GREEN};">Tree stand $10</b>, or <b style="color:${GREEN};">stand + water bowl $15</b>${pickup ? ' — available on-site, with installation if needed.' : ' — paid upon delivery. Need one? Call or text ' + esc(EVENT.phone) + '.'}
</td></tr>
${releaseBlock(r)}
<tr><td align="center" style="text-align:center;padding:4px 24px 18px;font-size:13px;color:#666;line-height:1.5;">
  One Christmas tree per household. Please keep this email — show your confirmation number when you arrive.
  Questions? Call or text <a href="tel:+13109361893" style="color:${RED};">${esc(EVENT.phone)}</a>.<br>
  You received this email because you registered at waynesfashion.com/trees. We will only contact you about your Christmas tree reservation — you have not been added to any marketing list.
</td></tr>`, { preheader: `Confirmation ${r.confirmation} — ${pickup ? 'pickup Dec 15–18, 10 AM–5 PM' : 'we will contact you to schedule delivery'}` });
  const text = [
    'YOUR CHRISTMAS TREE HAS BEEN RESERVED!', '',
    'Thank you for registering for Christmas in DENA. We look forward to helping make your holiday season special!', '',
    pickup ? PICKUP_CONTACT : DELIVERY_CONTACT, '',
    `Name: ${r.first_name} ${r.last_name}`, `Confirmation #: ${r.confirmation}`, 'Status: Reserved', `Method: ${methodLabel(r.method)}`, '',
    ...(pickup
      ? [`PICKUP LOCATION: ${EVENT.pickupAddress}`, `PICKUP DATES: ${EVENT.pickupDates}`, `PICKUP HOURS: ${EVENT.pickupHours}`, '', PICKUP_CONTACT, `Directions: ${EVENT.directionsUrl}`]
      : ['Our delivery driver will contact you to schedule your delivery date and time.', `Delivery address: ${fullAddress(r)}`, ...(r.needs_stand ? [standLine(r)] : [])]),
    '', pickup ? ONSITE : `Tree stand $10, or stand + water bowl $15 — paid upon delivery. Need one? Call or text ${EVENT.phone}.`, '',
    ...releaseText(), '', `Questions? Call or text ${EVENT.phone}.`, 'My TRIBE Rise • Wayne’s Fashion • Print Queen 3D'
  ].join('\n');
  return { subject, html, text };
}

function adminCard(title, color, rowsHtml, note = '') {
  return shell(`<tr><td style="padding:18px 24px 6px;text-align:left;"><div style="font-size:20px;font-weight:bold;color:${color};">${title}</div>
    ${note ? `<p style="font-size:15px;line-height:1.5;margin:8px 0 0;">${note}</p>` : ''}</td></tr>
    ${rowsHtml ? `<tr><td style="padding:8px 24px;"><table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border:1px solid #eee;border-radius:10px;">${rowsHtml}</table></td></tr>` : ''}
    <tr><td style="padding:10px 24px 20px;"><a href="${EVENT.siteUrl}/admin/trees/" style="display:inline-block;background:${GREEN};color:#fff;text-decoration:none;font-weight:bold;padding:11px 20px;border-radius:30px;">Open the Christmas in DENA dashboard</a>
    <div style="font-size:12px;color:#888;margin-top:10px;">Internal notification — do not forward. Contains customer contact information.</div></td></tr>`, { center: false });
}

function regRows(r) {
  return row('Confirmation #', esc(r.confirmation)) + row('Registration #', esc(r.id)) +
    row('Name', esc(r.first_name + ' ' + r.last_name)) +
    row('Email', `<a href="mailto:${esc(r.email)}">${esc(r.email)}</a>`) +
    row('Phone', `<a href="tel:${esc(r.phone_norm)}">${esc(r.phone)}</a>`) +
    row('ZIP', esc(r.zip)) +
    row('Method', r.method === 'delivery' ? '🚚 DELIVERY REQUESTED' : '🎄 Pickup') +
    (r.method === 'delivery' ? row('Delivery address', `<a href="${mapsLink(r)}">${esc(fullAddress(r))}</a>` +
      (r.distance_miles != null ? ` <span style="color:#666;font-weight:normal">(${r.distance_miles} mi)</span>` : '') +
      (r.address_verified === false ? '<br><span style="color:#b00;">⚠ Address could not be verified automatically — confirm before delivering.</span>' : '')) +
      row('Tree stand', r.needs_stand ? (r.stand_bowl ? '<b style="color:#b00;">YES — bring a stand + water bowl, collect $15</b>' : '<b style="color:#b00;">YES — bring a stand, collect $10</b>') : 'No') : '');
}
const regText = r => [`Confirmation #: ${r.confirmation}`, `Registration #: ${r.id}`, `Name: ${r.first_name} ${r.last_name}`, `Email: ${r.email}`, `Phone: ${r.phone}`, `ZIP: ${r.zip}`,
  `Method: ${r.method === 'delivery' ? 'DELIVERY REQUESTED' : 'Pickup'}`, ...(r.method === 'delivery' ? [`Delivery address: ${fullAddress(r)}`, `Map: ${mapsLink(r)}`, `Tree stand: ${r.needs_stand ? (r.stand_bowl ? 'YES - bring a stand + water bowl, collect $15' : 'YES - bring a stand, collect $10') : 'No'}`] : [])].join('\n');

function adminNewRegistration(r, remaining) {
  const subject = `🎄 New tree reservation ${r.confirmation} — ${r.first_name} ${r.last_name} (${r.method === 'delivery' ? (r.needs_stand ? (r.stand_bowl ? 'DELIVERY + STAND & BOWL $15' : 'DELIVERY + STAND $10') : 'DELIVERY') : 'pickup'})`;
  return { subject, html: adminCard('New Christmas tree reservation', GREEN, regRows(r), `Trees remaining: <b>${remaining}</b>`),
    text: `New Christmas tree reservation\n\n${regText(r)}\n\nTrees remaining: ${remaining}\nDashboard: ${EVENT.siteUrl}/admin/trees/` };
}
function adminLowStock(remaining) {
  const subject = `⚠️ Christmas in DENA: only ${remaining} tree${remaining === 1 ? '' : 's'} left`;
  return { subject, html: adminCard(`Only ${remaining} Christmas tree${remaining === 1 ? '' : 's'} remain`, '#b26b00', '', 'Registration will close automatically when the last tree is reserved.'),
    text: `${subject}\nRegistration will close automatically when the last tree is reserved.\n${EVENT.siteUrl}/admin/trees/` };
}
function adminFull(total) {
  const subject = '🎉 Christmas in DENA: all Christmas trees have been claimed';
  return { subject, html: adminCard('All Christmas trees have been claimed', RED, '', `All ${total} trees are reserved. The registration form is now closed automatically and the homepage banner shows “All Christmas trees have been claimed.”`),
    text: `${subject}\nAll ${total} trees are reserved; registration is closed.\n${EVENT.siteUrl}/admin/trees/` };
}
function adminCanceled(r, actor, reason, remaining) {
  const subject = `❌ Reservation canceled: ${r.confirmation} — ${r.first_name} ${r.last_name}`;
  return { subject, html: adminCard('A reservation was canceled', RED, regRows(r) + row('Canceled by', esc(actor)) + row('Reason', esc(reason || '—')), `One tree returned to inventory. Trees remaining: <b>${remaining}</b>`),
    text: `${subject}\n\n${regText(r)}\nCanceled by: ${actor}\nReason: ${reason || '-'}\nTrees remaining: ${remaining}` };
}
/* sent when a reservation is checked off as picked up / delivered on the admin page */
function adminFulfilled(r, actor) {
  const done = r.fulfillment_status === 'delivered' ? 'delivered' : 'picked up';
  const subject = `✅ Tree ${done}: ${r.confirmation} — ${r.first_name} ${r.last_name}`;
  const when = new Date(r.fulfilled_at || Date.now()).toLocaleString('en-US', { timeZone: 'America/Los_Angeles', weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  return { subject, html: adminCard(`Christmas tree ${done}`, GREEN, regRows(r) + row('Marked by', esc(actor)) + row('When', esc(when)), ''),
    text: `${subject}\n\n${regText(r)}\nMarked by: ${actor}\nWhen: ${when}\nDashboard: ${EVENT.siteUrl}/admin/trees/` };
}
function adminOrnamentsFull(list) {
  const subject = '✨ All 10 custom ornament recipients have been selected';
  const rows = list.map(r => row(r.confirmation, esc(`${r.first_name} ${r.last_name} — ${r.phone} — ${r.email}`))).join('');
  return { subject, html: adminCard(subject, GREEN, rows, 'Print Queen 3D can begin contacting recipients for personalization.'),
    text: subject + '\n\n' + list.map(r => `${r.confirmation}: ${r.first_name} ${r.last_name} — ${r.phone} — ${r.email}`).join('\n') };
}

/* msg: {subject, html, text, from?, replyTo?, attachments?: [{filename, content(base64)}]}
   -> {status: 'sent'|'failed'|'not_configured'|'no_recipient', error?} */
async function send(to, msg) {
  const c = config();
  const recipients = (Array.isArray(to) ? to : [to]).filter(Boolean);
  if (!recipients.length) return { status: 'no_recipient' };
  if (!c.resendKey) { console.warn('[dena] RESEND_API_KEY not set — email not sent:', msg.subject); return { status: 'not_configured' }; }
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 8000);
  try {
    const r = await fetch(process.env.RESEND_API_URL || 'https://api.resend.com/emails', {
      method: 'POST', signal: ctl.signal,
      headers: { Authorization: 'Bearer ' + c.resendKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: msg.from || c.emailFrom, to: recipients, reply_to: msg.replyTo || c.replyTo, subject: msg.subject, html: msg.html, text: msg.text,
        ...(msg.attachments && msg.attachments.length ? { attachments: msg.attachments } : {}) })
    });
    if (!r.ok) { const t = (await r.text()).slice(0, 300); console.error('[email] failed', r.status, t); return { status: 'failed', error: `HTTP ${r.status}: ${t}`.slice(0, 300) }; }
    return { status: 'sent' };
  } catch (e) { console.error('[email] error', e.message); return { status: 'failed', error: (e.name === 'AbortError' ? 'timeout' : e.message).slice(0, 300) }; }
  finally { clearTimeout(t); }
}
/* Christmas in DENA sends no staff/admin copies (no CC list): everything is on the admin page. */
const sendAdmin = async () => ({ status: 'off' });
/* many separate emails in one Resend call (max 100 each): [{to, msg}] -> {status, error?} */
async function sendBatch(items) {
  const c = config();
  if (!items.length) return { status: 'sent' };
  if (!c.resendKey) return { status: 'not_configured' };
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 20000);
  try {
    const r = await fetch((process.env.RESEND_API_URL || 'https://api.resend.com/emails') + '/batch', {
      method: 'POST', signal: ctl.signal, headers: { Authorization: 'Bearer ' + c.resendKey, 'Content-Type': 'application/json' },
      body: JSON.stringify(items.map(({ to, msg }) => ({ from: c.emailFrom, to: [to], reply_to: c.replyTo, subject: msg.subject, html: msg.html, text: msg.text })))
    });
    if (!r.ok) { const e = (await r.text()).slice(0, 300); console.error('[email] batch failed', r.status, e); return { status: 'failed', error: `HTTP ${r.status}: ${e}` }; }
    return { status: 'sent' };
  } catch (e) { return { status: 'failed', error: e.message }; } finally { clearTimeout(t); }
}
/* new reservations: admin alert list plus the order-information recipients (no duplicates) */
const sendOrder = async () => ({ status: 'off' });

module.exports = { customerConfirmation, readyForPickup, pickupNotice, PICKUP_NOTICE, reservationUpdate, PICKUP_CONTACT, DELIVERY_CONTACT, adminNewRegistration, adminLowStock, adminFull, adminCanceled, adminFulfilled, adminOrnamentsFull, send, sendAdmin, sendOrder, sendBatch, fullAddress, mapsLink };
