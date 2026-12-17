# RIVAL 2027 Walkthrough & Hardening Verification

## Overview

RIVAL 2027 was audited end-to-end, simplified to its 6 essential competition and Sunday accountability tabs, migrated to transactional PostgreSQL persistence (`pg.Pool` + `db/schema.sql`), adapted cleanly for Vercel Serverless Functions (`api/index.ts`, `vercel.json`), and verified through automated tests, TypeScript checks, production Vite PWA compilation, and live server route checks.

---

# Security Summary

Key security and privacy controls implemented and verified across the application:

1. **Strict Serverless Environment Enforcement:** In production (`NODE_ENV=production` or `VERCEL`), the server fails fast unless `DATABASE_URL` and a `>= 32`-character `SESSION_SECRET` are provided, preventing ephemeral fallback secrets or disk storage writes. `/api/cron/reminders` returns `503` if `CRON_SECRET` is unset in production and `401` on invalid credentials.
2. **Session Transport & CSRF Enforcement:** Removed all `?token=` query-parameter authentication acceptance to prevent token exposure in browser history, referrers, and logs. Authenticated exports (`GET /api/export/csv`, `GET /api/export/json`) download via authenticated `fetch` (`Authorization: Bearer` or `HttpOnly` cookie) into client `Blob` URLs, while cookie-authenticated mutations enforce same-host `Origin` or `X-Requested-With: RIVAL2027-PWA`.
3. **Participant Isolation & Partner Privacy Redaction:** Cross-participant mutations on income entries, goals, commitments, and self-acknowledgments return `403`. Entries flagged `isSensitiveDescription: true` have their `description` and `paymentReference` masked for the accountability partner in `/api/workspace`, `/api/export/csv`, and `/api/export/json`.
4. **Input Bounds, Asset Allowlisting & CSV Safety:** Added Zod validation (`categoryCreateSchema`), positive numeric bounds checking on `PATCH /api/incomes/:id`, built-in avatar URL allowlisting (`ALLOWED_PRESET_AVATARS`), and spreadsheet formula-prefix escaping (`=`, `+`, `-`, `@`, tab, CR) in `buildIncomesCsv`.
5. **Private Access Controls & Crawling Exclusion:** Open registration locks (`403`) once Competition #1 is initialized, a 3rd joiner is rejected (`409`), and `robots.txt` + `<meta name="robots">` + `X-Robots-Tag` exclude indexing.

---

## PoC Verification

All checks below were reproduced and verified locally in `tests/rival2027.test.ts` (`npm test` -> **12/12 tests passing**):

- **PostgreSQL Cold-Start & Rollback:** Using `pg-mem`, verified `PersistentStore` initializes all 20 relational tables, commits multi-user registrations, FX income creation, and partner acknowledgment, rolls back failed `mutate()` transactions without dirtying database rows, and restores complete state on a fresh `PersistentStore` instance.
- **Production Guard & Vercel Handler 500 JSON:** Verified `PersistentStore` and `getSessionSecret()` reject missing production secrets and `api/index.ts` returns a structured HTTP `500` JSON error response.
- **Query-Token Removal & Private Field Redaction:** Verified `GET /api/export/csv?token=...` returns `401`, whereas authenticated partner requests to `/api/export/csv` and `/api/export/json` redact sensitive descriptions and payment references.
- **CSV Formula Injection Neutralization:** Verified source names beginning with `=` are prefixed (`"'=SUM(A1:A2)"`) in exported CSV output.
- **Access Isolation & Input Bounds:** Verified cross-participant income edits (`403`), self-acknowledgment (`403`), uninvited registration (`403`), 3rd-participant join (`409`), external avatar URLs (`400`), zero/negative gross amounts (`400`), and `404` JSON responses on all removed endpoints.
- **Dependency Audit & Live Routing:** `npm audit --omit=dev` confirmed zero critical/high vulnerabilities (4 moderate build-time advisories inside `vite-plugin-pwa -> workbox-build -> glob/minimatch`), `npm run lint && npm run build` succeeded cleanly, and live `http://127.0.0.1:3000` route probes returned `200` for `/`, `/dashboard`, `/manifest.webmanifest`, `/sw.js`, `/offline.html`, `/robots.txt`, `/api/health`, `/api/auth/public-status`, and `404` for unknown API paths.
