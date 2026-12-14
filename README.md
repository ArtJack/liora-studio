# Liora Studio — luxury jewelry storefront + admin CMS

A full-stack e-commerce storefront for a (fictional) luxury jewelry brand: a polished shopping
front end, a product catalog with reviews and offers, conversion features, and a **secured admin
CMS protected by TOTP two-factor authentication**.

**Stack:** Next.js (App Router) · Prisma ORM over libSQL/Turso · TypeScript · Tailwind CSS · Vercel.

📐 **[Requirements](docs/requirements.md)** · **[Design](docs/design.md)**

## Features
- **Storefront** — category browsing (rings, earrings, brooches, necklaces, bracelets), product
  detail pages with image galleries and customer reviews (shown read-only; see Security).
- **Conversion-focused UX** — stock-availability badges, "Buy Now" flow, care-guide content, and a
  "mystery box" purchase flow.
- **Admin CMS** — manage products, categories, images, and offers behind an authenticated admin area.
- **TOTP 2-factor auth** — admin login is protected by time-based one-time passwords, not just a password.
- **Product-view analytics (off)** — the `ProductView` model keeps the views recorded before tracking
  was turned off; the dashboard labels them as such.

## Data model (Prisma)
`Category` · `Product` · `ProductImage` · `Review` · `Offer` · `ProductView` — a clean relational
catalog. The repo ships a **synthetic seed** (fictional brand, no real data).

## Getting started
```bash
npm install
cp .env.example .env          # fill in DATABASE_URL, TOTP_SECRET, ADMIN_SESSION_SECRET, TURSO_AUTH_TOKEN
npx prisma migrate dev        # set up the schema
npm run seed                  # load the synthetic catalog
npm run dev                   # http://localhost:3000
npm test                      # route handlers, Server Actions and the proxy, on a throwaway SQLite file
```

## Environment
| Var | Purpose |
|---|---|
| `DATABASE_URL` | libSQL / Turso database URL |
| `TURSO_AUTH_TOKEN` | Turso auth token (omit for a local SQLite file) |
| `TOTP_SECRET` | base32 key for admin TOTP 2FA, at least 26 characters (128 bits). Required: without it admin sign-in is refused |
| `ADMIN_SESSION_SECRET` | signs the admin session cookie: at least 32 random characters (e.g. `openssl rand -base64 48`), different from `TOTP_SECRET`. Required: without it every admin request is refused. Changing it signs every admin out |
| `NODE_ENV` | `development` / `production` |

All secrets are git-ignored (`.env*`); only `.env.example` is committed.

## Security
- **Admin session:** after a valid TOTP code the admin gets an HMAC-SHA256-signed session (random
  nonce, 12-hour expiry) in an `httpOnly`, `SameSite=Strict` cookie. The proxy, each admin route
  handler and each admin Server Action check it on the server; a missing secret refuses access.
- **Writes:** the only write routes are the admin's product delete and image upload. Uploads are
  typed by their bytes (JPEG, PNG, GIF, WebP, AVIF; no SVG). The public review, offer and view
  routes were removed: reviews are shown read-only, the offer form is off, and views are not counted.
- **Sign-in attempts:** 5 wrong codes in 15 minutes pause sign-in for that address, 50 for the
  server instance. The count is in memory, so a firewall rate limit at the host is the stronger control.

## Notes
This is a portfolio build — the brand and all catalog data are fictional, the seed is synthetic,
and no real customer or payment data exists in the project.
