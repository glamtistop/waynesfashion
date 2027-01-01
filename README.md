# Wayne's Fashion — waynesfashion.com
Static website (no server needed). Source: `template.html`, `styles.css`, `app.js`, `seo.js`, `data.json`. `node build.js` generates one real page per section (e.g. `/christmas-trees/`), `sitemap.xml`, `robots.txt` and `404.html`.

## Edit content
1. Go to `waynesfashion.com/admin/` (default password `wayne1978` — change it in **Site Info**).
2. Edit prices, products, sections, tree types/heights, delivery ZIPs, payment QR codes, policies.
3. **Save & Publish → Download data.json**, then replace `data.json` in this repo. The live site updates.

## Getting orders
Create a free form at formspree.io (or similar), paste its URL into **Site Info → Order notification endpoint**. Every order is emailed to you. Customers are also prompted to email their payment confirmation with the full order details.

## Hosting
Works on GitHub Pages / Netlify / Vercel. Point the waynesfashion.com domain at the host.

## SEO
Page titles/descriptions live in `seo.js` (fixed pages) and per-section fields in the admin. After adding or removing a section, run `node build.js` and commit so the new section gets its own indexed page. The site must be served from the domain root (custom domain, Netlify or Vercel).

---

## 🎄 Christmas in DENA — free tree registration (`/trees`)

> **Retired after Christmas 2026.** `/trees` redirects to `/seasonal/` (see `redirects` in `vercel.json`). The page files, admin dashboard and data are kept. To reopen: remove the `/trees` redirects, restore the `/trees` → `/trees/index.html` rewrite, and add `/trees` back to `urls` in `build.js`.

| What | Where |
|---|---|
| Public registration page | `waynesfashion.com/trees` (`trees/index.html`, `trees/trees.js`) |
| Admin dashboard | `waynesfashion.com/admin/trees/` (`admin/trees/`) — also linked from the existing `/admin/` page |
| API (Vercel serverless functions) | `api/trees/status.js` (public, open/closed only), `api/trees/register.js` (public), `api/trees/admin.js` (signed-in admins) |
| Shared server code | `api/_lib/` (database, validation, emails, auth) |
| QR codes / flyer | `images/dena/qr/`, `images/dena/christmas-in-dena-flyer.(jpg\|pdf)` |

### One-time setup in Vercel (Project → Settings → Environment Variables)

| Variable | Required | Value |
|---|---|---|
| `DATABASE_URL` | ✅ | Postgres connection string. Easiest: Vercel → Storage → Create → **Neon** (Postgres) and connect it to this project — it fills `DATABASE_URL` for you. Use the *pooled* connection string. Tables are created automatically on first use with **40 trees** of private inventory. |
| `ADMIN_PASSWORD` | ✅ | Password for `/admin/trees/` (pick a long one). Or `ADMIN_USERS` = `Wayne:pass1;Tasha:pass2` for separate logins. |
| `SESSION_SECRET` | ✅ | Any long random string (signs admin sessions). |
| `RESEND_API_KEY` | ✅ for email | From resend.com (free tier is plenty). Verify the `waynesfashion.com` domain in Resend so mail isn't flagged as spam. |
| `EMAIL_FROM` | optional | Default `Christmas in DENA <trees@mail.waynesfashion.com>` (the domain verified in Resend). |
| `EMAIL_REPLY_TO` | optional | Default `orders@waynesfashion.com`. |
| `ADMIN_NOTIFY_EMAIL` | ✅ for alerts | Who gets new-registration / low-stock / sold-out / cancellation / ornament alerts. Comma-separate several. |
| `TURNSTILE_SITE_KEY` + `TURNSTILE_SECRET_KEY` | optional | Cloudflare Turnstile "verify you are human" check. Without it the form still has a honeypot, timing check and per-connection rate limits. |

After adding variables, redeploy. Then open `/admin/trees/`, sign in, and use **Delete registration data → Launch reset** to clear any test entries — that leaves 0 registrations and 60 trees.

### How the limits are enforced
* Every reservation runs in a Postgres transaction that locks the single settings row, counts active reservations and only inserts when one is free — so 60 can never be exceeded, even with simultaneous submissions from many serverless instances. Partial unique indexes on normalized email, phone and delivery address are a second guard against duplicate households.
* Delivery addresses are geocoded (U.S. Census geocoder, OpenStreetMap fallback) and checked against a 5-mile straight-line radius of 2308 N. Lincoln Ave. If both geocoders are down the registration is accepted and flagged **verify** in the dashboard instead of blocking a real person.
* Emails are sent only after the reservation is committed; a failed email never cancels or duplicates a reservation (admins can **Resend confirmation email**).
* The public site never receives inventory numbers — `/api/trees/status` returns only `open: true/false`.

### Tests
```
npm install
TEST_DATABASE_ADMIN_URL=postgres://user@localhost:5432/postgres npm test
```
Runs the real API against a throwaway Postgres database with mock email and geocoding servers (concurrency, 60-tree limit, duplicates, delivery radius, cancellations, ornament limit, exports, auth, launch reset).
Local preview: `DATABASE_URL=… ADMIN_PASSWORD=… node scripts/dev-server.js 3000`.

---

## 📬 Customer inquiries (`/admin/inquiries/`)

Every department page has **Inquire About Availability**, **Request a Quote** or **Request a Special Order**. Each inquiry is saved to Postgres first (reference # like `WF-261215-AB12C`, source page, all fields, uploaded artwork), then emailed.

| Variable | Default | Purpose |
|---|---|---|
| `INQUIRY_NOTIFY_EMAIL` | `nelsonfashionfactory@gmail.com` (always included) | Store alert for every inquiry |
| `QUOTE_NOTIFY_EMAIL` | `printqueen3d@gmail.com` | Also copied on screen printing / UV / 3D printing requests |
| `INQUIRY_EMAIL_FROM` | `Wayne's Fashion <inquiries@mail.waynesfashion.com>` | Sender (domain must be verified in Resend) |
| `CRON_SECRET` | — | Enables the daily `/api/inquiries/retry` cron that re-sends failed alerts |

Christmas in DENA alerts always include `nelsonfashionfactory@gmail.com` and `heavenly@mytriberise.org` on top of `ADMIN_NOTIFY_EMAIL`.
New reservation emails (order information) also go to `printqueen3d@gmail.com` (add more with `ORDER_NOTIFY_EMAIL`).
Failed alerts are retried with back-off (on new submissions, when the dashboard loads, and by the daily cron); the dashboard shows a red banner with a **Retry** button. If the database is unreachable the browser falls back to FormSubmit so a request is never lost.

Department content (descriptions, sections, FAQs, how-to-buy mode) is edited in `/admin/` → **Sections & Products** → **Page content**. `build.js` pre-renders every department with full text, BreadcrumbList / Service / CollectionPage / FAQPage structured data, and Product/Offer data for the Print Queen catalog (real prices only).

---

## ☕ Swift Brew (`/swift-brew`)

Standalone landing + event inquiry page for Swift Brew (Nile Nelson, Altadena) hosted on the site: `swift-brew/index.html`, `swift-brew/swift-brew.js`, photos in `images/swift-brew/` (AVIF + WebP), fonts Playfair Display + DM Sans in `fonts/`. Linked from the main nav, mobile menu, footer and sitemap.

* Form posts to `api/swift-brew/submit.js` → saved in Postgres table `sb_inquiries` (reference like `SB-261215-AB12C`), then emailed to **nelsonnile@gmail.com** (add more with `SWIFTBREW_NOTIFY_EMAIL`, comma-separated) with a confirmation to the customer. Sender: `SWIFTBREW_EMAIL_FROM` (default `Swift Brew <swiftbrew@mail.waynesfashion.com>`).
* Failed emails are logged in `sb_email_log` and retried by the daily `/api/inquiries/retry` cron. Duplicate clicks/resends, honeypot, too-fast submits and per-connection rate limits are handled.
* Tests: `tests/swiftbrew.test.js`.
