# RIVAL 2027 — Implementation Status

## 1. Implemented in Repository

- **PostgreSQL Persistence & Vercel Adaptation:**
  - Implemented `PersistentStore` PostgreSQL adapter (`pg.Pool`) in `src/server/store.ts` with automated table initialization, `BEGIN/COMMIT/ROLLBACK` transactional persistence, per-request `sync()`, and SQL DDL in `db/schema.sql`.
  - Added Vercel Serverless entrypoint (`api/index.ts`) and updated `vercel.json` for `/api/(.*)` routing, SPA fallback excluding PWA assets, security headers, and Sunday cron reminders.
  - Added production fail-fast checks for missing `DATABASE_URL`, short/missing `SESSION_SECRET`, and missing `CRON_SECRET` on `/api/cron/reminders`.
- **Radical Simplification & Streamlined 6-Tab App:**
  - Removed non-core modules: WebSocket server (`ws.ts`), Income Streams ROI, Daily Quests, Shared Opportunity Board, XP/Achievements/2028 Launcher, and redundant Analytics tab.
  - Replaced complex 6-state disputes and server file evidence uploads with simple partner income acknowledgment + note (`POST /api/incomes/:id/acknowledge`).
  - Streamlined Goals to strictly auto-calculated targets (`weekly_income`, `monthly_income`, `quarterly_income`, `annual_income`).
  - Streamlined Sunday Accountability Reviews to 8 focused questions paired with automated weekly income stats and commitments.
  - Replaced broken local client-only notifications and removed redundant reminder toggles; retained 4 real push/in-app categories plus lock-screen financial amount redaction.
- **Security Hardening:**
  - Removed URL query-string `?token=` auth acceptance and switched CSV/JSON exports to authenticated `Blob` downloads.
  - Masked sensitive income descriptions and payment references in partner workspace and export responses.
  - Enforced strict server-side Zod bounds (`categoryCreateSchema`, numeric positive bounds on income edits, `ALLOWED_PRESET_AVATARS`).
  - Neutralized spreadsheet formula prefixes in `buildIncomesCsv`.

## 2. Tested & Verified Locally

- **Automated Suite (`npm test` -> `tests/rival2027.test.ts`, 12/12 passing):**
  - 365-day / 52-week 2027 calendar coverage, minor-unit integer FX math, and CSV formula escaping.
  - Full PostgreSQL integration via `pg-mem` including schema creation, registration, FX income, partner acknowledgment, rollback on error, and serverless cold-start state reload.
  - Production fail-fast guard checks (`DATABASE_URL`, `SESSION_SECRET`, Vercel JSON 500 handler, `CRON_SECRET`).
  - Auth, invite lock (`403` / `409`), participant isolation (`403`), query-token rejection (`401`), sensitive description redaction, `HttpOnly` cookie CSRF protection, idempotent offline replay, Web Push subscription lifecycle, and `404` checks on all removed routes.
- **Typecheck & Production Build (`npm run lint`, `npm run build`):**
  - `tsc --noEmit` passes with zero errors; `vite build` builds `dist/` cleanly with Workbox `sw.js`, `manifest.webmanifest`, icons, `offline.html`, `robots.txt`, and preset avatars.
- **Live Server Route Smoke Test (`http://127.0.0.1:3000`):**
  - Verified HTTP `200` on `/`, `/dashboard`, `/manifest.webmanifest`, `/sw.js`, `/offline.html`, `/robots.txt`, icons, `/api/health`, `/api/auth/public-status`, and `404` JSON on unknown API routes.

## 3. Awaiting Manual Configuration

- Setting `FrankJanePartner/Buddy-Power-up` GitHub visibility to **Private** (currently public; sandbox has no git push credentials).
- Pushing updated commits to GitHub and deploying to the existing Vercel project.
- Provisioning managed PostgreSQL (`DATABASE_URL`) and setting `SESSION_SECRET`, `APP_URL`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, and `CRON_SECRET` in Vercel environment variables.

## 4. Awaiting Physical-Device Testing

- Installing and verifying standalone PWA mode, biometric passkeys, Web Push notifications, and Airplane Mode offline sync on both physical Android Chrome and physical iPhone Safari (`PWA_INSTALLATION.md` & `TESTING.md`).

## 5. Not Required & Removed

- WebSocket hub (`src/server/ws.ts`), Income Streams ROI, Daily Quests, Shared Opportunity Board, XP/Badges/2028 Launcher, standalone Analytics tab, server file evidence uploads, 6-state income disputes, manual goal deposits, `pgcrypto` SQL extension, and unused client/AI packages (`@google/genai`, `ws`, `motion`, `class-variance-authority`).
