# RIVAL 2027 — Financial Competition & Accountability Platform

**Tagline:** Two friends. 52 weeks. One mission.

RIVAL 2027 is a private, invitation-only financial competition and accountability Progressive Web App built strictly for two friends competing to generate additional income, build financial discipline, and hold each other accountable every Sunday across all 52 weeks of 2027 (`Africa/Lagos`, `NGN` base currency with historical multi-currency FX locking).

---

## Core Features

1. **Private Invite-Only Access & Passkeys:** `scrypt`-hashed credentials, `HttpOnly` cookie sessions (`SameSite=None; Secure; Partitioned` over HTTPS) + HMAC-signed Bearer tokens, CSRF origin/header enforcement, WebAuthn Passkeys (Face ID / Touch ID / Android Fingerprint), and hard registration lock after Competition #1 (`403` without an active invite token).
2. **PostgreSQL & Local Dev Persistence (`src/server/store.ts`):**
   - **Production / Vercel (`DATABASE_URL` set):** Full PostgreSQL storage (`pg.Pool`) with automated schema bootstrap (`db/schema.sql`), transactional `BEGIN/COMMIT/ROLLBACK` writes, and per-request `sync()` across serverless containers. Fails fast in production if `DATABASE_URL` or `SESSION_SECRET` is missing.
   - **Local Development (`server.ts`):** Falls back to atomic local JSON (`data/rival2027.db.json`) when running locally without `DATABASE_URL`.
3. **Streamlined 6-Tab Workspace (`src/App.tsx`):**
   - **Dashboard:** 2027 countdown clock, 4 core KPIs, head-to-head comparison, 52-week cumulative race chart, Sunday review reminder, and recent entries.
   - **Income:** Realized multi-currency income recording (`NGN`, `USD`, `GBP`, `EUR`, `CAD`, `GHS`, `KES`), FX conversion, custom categories, offline IndexedDB drafts/outbox sync with `idempotencyKey` deduplication, partner acknowledgment + notes, and audit trail.
   - **Leaderboard:** Net eligible NGN rankings, acknowledged vs. pending breakdown, `Weeks 1–26` / `Weeks 27–52` chart view, 52-Week Victory Matrix, Season Champion panel, and authenticated CSV export.
   - **Goals:** Auto-calculated weekly, monthly, quarterly, and annual income targets measured directly from eligible recorded income.
   - **Reviews:** Focused 8-question Sunday accountability check-in paired with automated weekly totals and commitment tracking + partner acknowledgment.
   - **Settings:** Dual-signed Competition Charter & version history, 4 notification categories + lock-screen amount redaction (`hideAmountsOnLockScreen`), VAPID Web Push subscriptions, Passkeys, invite rotation, authenticated CSV/JSON exports, and account self-deletion.
4. **Cross-Platform PWA (`src/sw.ts`, `vite.config.ts`):** Android Chrome installability, iOS Safari Home Screen guidance, safe-area inset handling, branded offline fallback (`/offline.html`), and Web Push alerts.

---

## Local Setup & Scripts

1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Configure environment variables:**
   Copy `.env.example` to `.env` (see `ENVIRONMENT_VARIABLES.md` for details).
3. **Run local dev server (Express + Vite on port 3000):**
   ```bash
   npm run dev
   ```
4. **Run automated tests, typecheck, and build:**
   ```bash
   npm test
   npm run lint
   npm run build
   ```

---

## Documentation Index

- `PRODUCTION_AUDIT.md` — Comprehensive audit findings and remediation summary.
- `FEATURE_SIMPLIFICATION.md` — Summary of dead/bloated modules removed vs. core features retained.
- `ENVIRONMENT_VARIABLES.md` — Exact production & local environment variable requirements.
- `PWA_INSTALLATION.md` — Android Chrome & iPhone Safari installation and push setup guide.
- `HANDOVER.md` — Vercel + PostgreSQL deployment guide and operations checklist.
- `IMPLEMENTATION_STATUS.md` — Honest status breakdown of implemented, verified, and manual steps.
- `TESTING.md` — Automated test coverage (`pg-mem`, E2E API, security) and physical-device QA matrix.
