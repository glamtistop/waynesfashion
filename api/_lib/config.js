/* Christmas in DENA — event constants and environment settings. */
const EVENT = {
  name: 'Christmas in DENA',
  pickupAddressLine1: '2308 N. Lincoln Ave.',
  pickupAddressLine2: 'Altadena, CA 91001',
  pickupAddress: '2308 N. Lincoln Ave., Altadena, CA 91001',
  pickupLat: 34.185433, // US Census geocoder match for 2308 N Lincoln Ave, Altadena, CA 91001
  pickupLng: -118.159631,
  deliveryRadiusMiles: 5,
  pickupDates: 'Monday, December 14 – Thursday, December 17, 2026',
  pickupHours: '10 AM – 5 PM',
  phone: '626-360-9820',
  siteUrl: 'https://waynesfashion.com',
  registrationUrl: 'https://waynesfashion.com/trees',
  directionsUrl: 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent('2308 N Lincoln Ave, Altadena, CA 91001'),
  initialInventory: 40,
  ornamentLimit: 10,
  lowStockThreshold: 5
};

const env = (k, d = '') => (process.env[k] || d).trim();

function config() {
  return {
    databaseUrl: findDatabaseUrl(),
    resendKey: env('RESEND_API_KEY'),
    emailFrom: env('EMAIL_FROM', "Christmas in DENA <trees@mail.waynesfashion.com>"),
    replyTo: env('EMAIL_REPLY_TO', 'orders@waynesfashion.com'),
    adminNotify: env('ADMIN_NOTIFY_EMAIL').split(/[,;]/).map(s => s.trim()).filter(Boolean),
    adminUsers: parseUsers(env('ADMIN_USERS'), env('ADMIN_PASSWORD')),
    sessionSecret: env('SESSION_SECRET'),
    turnstileSecret: env('TURNSTILE_SECRET_KEY'),
    turnstileSiteKey: env('TURNSTILE_SITE_KEY'),
    hashSalt: env('IP_HASH_SALT') || env('SESSION_SECRET') || 'wf-dena',
    geocodeDisabled: env('GEOCODE_DISABLED') === '1' // tests only
  };
}

/* Vercel's Neon / Postgres integrations name the variable differently depending on how they were connected
   (DATABASE_URL, POSTGRES_URL, or a custom prefix like STORAGE_DATABASE_URL). Accept any of them. */
function findDatabaseUrl() {
  for (const k of ['DATABASE_URL', 'POSTGRES_URL', 'NEON_DATABASE_URL', 'POSTGRES_PRISMA_URL', 'DATABASE_URL_UNPOOLED', 'POSTGRES_URL_NON_POOLING']) if (env(k)) return env(k);
  const k = Object.keys(process.env).sort().find(n => /(_DATABASE_URL|_POSTGRES_URL)$/.test(n) && /^postgres(ql)?:\/\//.test(env(n)));
  return k ? env(k) : '';
}

/* ADMIN_USERS="Wayne:secret1;Tasha:secret2"  or  ADMIN_PASSWORD="secret" (name "Admin") */
function parseUsers(list, single) {
  const users = [];
  list.split(/[;\n]/).map(s => s.trim()).filter(Boolean).forEach(pair => {
    const i = pair.indexOf(':');
    if (i > 0 && pair.slice(i + 1)) users.push({ name: pair.slice(0, i).trim(), password: pair.slice(i + 1) });
  });
  if (single) users.push({ name: 'Admin', password: single });
  return users;
}

module.exports = { EVENT, config };
