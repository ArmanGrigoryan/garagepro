# GaragePro

A demo website and back office for an independent car repair shop: customers send a repair or quote request, staff turn it into a work order, build an estimate (labour + reserved parts), the customer approves it from a private link, the workshop repairs the car and the shop issues a (demo) invoice.

All businesses, people, vehicles and prices are fictional. No real estimates, invoices or payments are produced.

## Features

**Public site (EN / NL / FR)**
- Home, service catalogue with labour times, repair/quote request form (vehicle make, model, year, registration identifier, preferred date).
- Private job page per request/work order (`/{lang}/job/{token}`): progress steps, estimate or invoice, **Approve estimate** button, printable estimate/invoice. Registration identifiers are masked (only the last two characters are shown).
- SEO: per-page metadata and hreflang, sitemap with public pages only, `robots.txt`, `AutoRepair` JSON-LD without invented data. Private pages are `noindex`.

**Back office (`/{lang}/admin`, login required)**
- Dashboard: open jobs, overdue work, new requests, estimated revenue of open jobs, invoiced total, low-stock parts.
- Requests: convert to a work order (catalogue service pre-fills labour) or decline.
- Workshop board: one column per stage, overdue flag, mechanic, parts count.
- Work order: assign mechanic, add/remove labour and parts, move one step at a time, cancel before repair starts, printable estimate/invoice.
- Parts and stock (owner edits), customers and vehicles, services/labour rate/VAT (owner), activity log (owner).

**Business rules (tested)**
- Adding a part reserves stock atomically; two orders can never take the last unit (race tested). Removing a line or cancelling returns stock.
- Estimate needs at least one line; repair and completion need a mechanic; lines lock after the customer approves; no skipping stages; no cancel once repair has started.
- Totals are recomputed on the server: VAT once on the subtotal, rounded to whole cents. Completing an order stores an invoice snapshot, so later price changes never alter it.

## Stack
Next.js 16 (App Router) · TypeScript · Tailwind CSS 4 · PostgreSQL + Prisma 7 · Auth.js v5 (credentials, roles OWNER/STAFF) · Zod · Vitest · Playwright. Custom dictionary i18n with a key-parity check.

## Run locally
```bash
npm install
cp .env.example .env        # fill in DATABASE_URL, DIRECT_URL, AUTH_SECRET
npx prisma migrate deploy
npx prisma db seed          # demo data; also resets it
npm run dev
```

Demo logins (fake): `owner@garagepro.demo` (owner) and `mechanic@garagepro.demo` (staff), password `demo1234`.

## Tests
```bash
npx vitest run              # rules unit tests + integration tests (use the configured database)
npm run build && npx playwright test
BASE_URL=https://your-deployment.vercel.app npx playwright test   # against a deployment
node scripts/check-i18n.mjs # EN/NL/FR keys match
```

## Deploy
Vercel (Hobby) + Neon (free Postgres). Set `DATABASE_URL`, `DIRECT_URL`, `AUTH_SECRET`, `AUTH_TRUST_HOST=true`, `NEXT_PUBLIC_SITE_URL`. `postinstall` generates the Prisma client.

## Limitations
No email or payments; customer pages use a private link instead of accounts; board is a list per stage (no drag and drop); polling instead of WebSockets.
