# RIVAL 2027 — Production Audit Report

## 1. Repository & Deployment Inspection Summary

- **Target GitHub Repository:** `https://github.com/FrankJanePartner/Buddy-Power-up.git` (`main` @ `3ed3272ccfc8d0fddd542a0ffb75bcf4895aa114`).
- **Critical Finding #1 — GitHub Visibility:** The upstream repository was found publicly visible on GitHub. For a private two-friend financial competition, it must be changed to **Private** in GitHub Repository Settings.
- **Critical Finding #2 — Serverless Persistence Gap:** `PersistentStore` previously persisted to an ephemeral local JSON file (`data/rival2027.db.json`) despite having `db/schema.sql`. On Vercel Serverless Functions, local disk storage is reset between cold starts and across scaling instances.
- **Critical Finding #3 — Missing Vercel API Entry & Routing:** No `api/index.ts` entrypoint existed, `vercel.json` did not route `/api/(.*)` cleanly to a serverless Express handler, and `vite.config.ts` / `package.json` had an `esbuild` peer-dependency conflict (`^0.25.0` vs Vite 8).
- **Critical Finding #4 — Ephemeral WebSocket & VAPID Assumptions:** `src/server/ws.ts` assumed stateful long-lived Node WebSockets unavailable on Vercel Serverless, and `src/server/push.ts` fell back to writing ephemeral `vapid.json` files to disk.
- **Critical Finding #5 — Auth, Export & Privacy Hardening Gaps:**
  - `requireAuth` accepted `?token=` in URL query parameters (`SettingsView.tsx` & `IncomeView.tsx` opened export links with `?token=...`, risking browser history/server log token leakage).
  - `/api/export/csv` and `/api/export/json` did not strip partner private income descriptions or payment references, and CSV output did not neutralize spreadsheet formula triggers (`=`, `+`, `-`, `@`).
  - `POST /api/categories` lacked explicit Zod validation, `PATCH /api/incomes/:id` did not enforce positive numeric bounds, and `avatarUrl` allowed arbitrary external URLs instead of built-in avatars.
  - Ephemeral `SESSION_SECRET` / `CRON_SECRET` defaults could mask misconfigured production deployments.
- **Critical Finding #6 — Scope Bloat & Simulated Controls:**
  - Dead/unrequested gamification and complex modules (`QuestsView`, `OpportunitiesView`, `AchievementsAndReportView`, `AnalyticsView`, `StreamsSection`, 6-state income dispute workflows, server attachment uploads, manual goal contribution buttons, and unbacked client-side notifications) distracted from the two-friend core competition.

---

## 2. Remediations Implemented

1. **Full PostgreSQL Adapter (`src/server/store.ts`, `db/schema.sql`):** Implemented `pg.Pool` relational persistence with idempotent schema creation, transactional `BEGIN/COMMIT/ROLLBACK` diff writes, per-request `sync()`, and strict production fail-fast errors if `DATABASE_URL` is missing.
2. **Vercel Serverless Architecture (`api/index.ts`, `vercel.json`, `package.json`):** Added `api/index.ts` serverless wrapper returning clean JSON errors when misconfigured, configured `vercel.json` API + SPA + security header rules + Sunday cron, replaced WebSockets with visibility-aware polling + focus sync, and resolved the `esbuild` dependency conflict (`npm install --package-lock-only` succeeds cleanly).
3. **Security & Privacy Hardening:** Removed `?token=` auth acceptance, upgraded exports to authenticated `fetch` + `Blob` downloads, redacted `isSensitiveDescription` fields across workspace + CSV/JSON exports, escaped CSV formula prefixes, validated `avatarUrl` against built-in presets, enforced Zod validation + positive bounds, required `SESSION_SECRET >= 32` chars in production, and locked `/api/cron/reminders` in production without `CRON_SECRET`.
4. **Radical Simplification:** Focused the app cleanly on its 6 essential tabs and verified every deleted backend route returns clean JSON `404`.
5. **NPM Dependency Audit (`npm audit`):** Zero critical or high vulnerabilities; 4 moderate build-time transitive advisories reside solely in `vite-plugin-pwa -> workbox-build -> glob / minimatch` (not shipped in runtime server or client bundle).
