# PROJECT_STATUS – 11 GaragePro

**Status:** complete except the limitations below.

## Links
- Repo: https://github.com/ArmanGrigoryan/garagepro (branch `main`)
- Live demo: https://garagepro-delta.vercel.app (Vercel Hobby + Neon free Postgres)
- Demo logins (fake): `owner@garagepro.demo` (owner), `mechanic@garagepro.demo` (staff), password `demo1234`

## Architecture
Same foundation as 01-10, new domain: ServiceItem, Part (stock), Mechanic, Customer, Vehicle, Request, WorkOrder (+labour/part lines), Invoice snapshot, Setting, ActivityLog. Pure rules in `src/lib/rules.ts` (totals, plate masking, workflow, overdue, stock alert); `src/lib/workshop.ts` is the service layer (transactions, atomic stock reservation, invoice snapshot, approval by private token). Every admin page and action checks the session server-side.

## Verified (actually run)
- `npx vitest run`: 29 passed (14 rules unit tests, 15 integration tests: request validation, customer/vehicle reuse, conversion, parts reservation, no oversell under 4 simultaneous orders, cancel restocks, totals incl. 21% VAT, locking after approval, full journey with invoice snapshot, no cancel after repair starts).
- Playwright e2e locally: 5 passed (EN/NL/FR home, sitemap/robots, login guard and owner-only pages, full journey request -> work order -> estimate -> customer approval -> repair -> invoice with stock reservation and matching totals, masked plate, 404, server-side date validation).
- Playwright e2e against the production URL: 5 passed.
- `npm run build`, `npx tsc --noEmit`, `npx eslint src` clean; `node scripts/check-i18n.mjs` ok.

## Known limitations
- No emails/payments/customer accounts; private links only. No create/delete UI for parts, services and mechanics (edit only; creation via seed).
- Board is a stage list, no drag-and-drop. Polling instead of WebSockets.
- Accessibility audit / Lighthouse not run; layouts not screenshot-reviewed.
- Demo and production share one Neon database; `npx prisma db seed` resets it.

## Next action
Project 12 (StockPilot).
