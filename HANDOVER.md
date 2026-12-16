# RIVAL 2027 — Codex & Production Handover Guide

This document summarizes everything needed for Codex or an engineer to take RIVAL 2027 from this complete Node/Express + Vite codebase to live private deployment for two participants (one Android Chrome user, one iPhone Safari user).

---

## 1. Current Architecture

- **Frontend:** React 19 + TypeScript + Tailwind CSS v4 + Recharts + Lucide Icons (`src/`).
- **PWA / Service Worker:** `vite-plugin-pwa` in `injectManifest` mode compiling `src/sw.ts` (Workbox precaching, `NetworkOnly` for `/api/*` and `/ws`, offline fallback to `/offline.html`, Web Push & notification deep-link handling).
- **Backend (`server.ts` & `src/server/`):**
  - `src/server/app.ts`: Express REST API with `HttpOnly` cookie sessions (`SameSite=None; Secure; Partitioned` over HTTPS), Bearer token fallback for WebSockets/tests, CSRF guard (`X-Requested-With: RIVAL2027-PWA` or same-host `Origin`), rate limiting, WebAuthn passkeys (`@simplewebauthn/server`), and Web Push endpoints.
  - `src/server/push.ts`: VAPID Web Push dispatcher (`web-push`), lock-screen financial amount redaction (`hideAmountsOnLockScreen`), expired subscription cleanup, and reminder runner.
  - `src/server/store.ts`: Atomic JSON file store (`data/rival2027.db.json`) and local redacted evidence storage (`data/uploads/`).
  - `src/server/ws.ts`: WebSocket hub mounted on `/ws` (`noServer: true`).

---

## 2. Environment Variables Required in Production

Set these in your hosting environment (and locally in `.env`):

| Variable | Required | Purpose |
| --- | --- | --- |
| `SESSION_SECRET` | Yes (prod) | 32+ char secret for HMAC session signing |
| `APP_URL` | Yes (prod) | Canonical `https://...` URL (used for WebAuthn RP ID / Origin checks & OAuth/PWA links) |
| `VAPID_PUBLIC_KEY` | Yes (push) | Public VAPID key (`npx web-push generate-vapid-keys`) |
| `VAPID_PRIVATE_KEY` | Yes (push) | Private VAPID key |
| `VAPID_SUBJECT` | Yes (push) | `mailto:you@domain.com` contact URI |
| `CRON_SECRET` | Yes (cron) | Bearer secret protecting `/api/cron/reminders` |
| `DATABASE_URL` | For Postgres | PostgreSQL connection string (Supabase / Neon) when migrating off `PersistentStore` |
| `DATA_DIR` | Optional | Persistent disk directory when self-hosting Node (`server.ts`) |

---

## 3. Critical Migration Notes for Serverless Vercel + PostgreSQL

This sandbox runs cleanly as a stateful Node server (`npm start` -> `tsx server.ts`) backed by `PersistentStore` (`data/rival2027.db.json`). Before deploying to **Vercel Serverless Functions**, Codex should complete these infrastructure adapters:

1. **Replace `PersistentStore` JSON file writes with PostgreSQL (`db/schema.sql`):**
   - Serverless Vercel functions have an ephemeral filesystem; `data/rival2027.db.json` and `data/uploads/` do **not** persist across Vercel function cold starts.
   - `db/schema.sql` already includes all 24 core tables plus `push_subscriptions` and `user_passkeys`. Add an `idempotency_keys` column/unique constraint on `income_records(user_id, idempotency_key)` and migrate `PersistentStore` calls to `pg` / Drizzle / Prisma against Supabase or Neon (`DATABASE_URL`).
   - Move `data/uploads/` redacted evidence attachments to private S3/R2/Supabase Storage (keeping authenticated `/api/evidence/:id` proxy checks).
2. **Vercel Routing & WebSockets:**
   - Vercel Serverless Functions do not support persistent long-lived WebSocket servers on `/ws`. Either:
     - Host `server.ts` on a persistent Node host (Render / Railway / Fly.io) where `/ws` and `PersistentStore` work immediately out of the box, **OR**
     - On Vercel, keep REST endpoints as Vercel API routes (or Hono/Express adapter) and either swap `src/server/ws.ts` + `connectRealtime` to polling/Supabase Realtime/Pusher.
3. **Scheduled Reminders (`vercel.json`):**
   - `vercel.json` configures a Sunday cron job at `0 18 * * 0` UTC hitting `/api/cron/reminders`. Set `CRON_SECRET` in Vercel Project Environment Variables so Vercel authenticates the cron call automatically.
   - Note: Hobby Vercel plans restrict cron frequency to once daily. To fire daily deadline/Sunday checks, schedule `0 17 * * *` if upgrading or keep `0 18 * * 0` for Sunday Lagos reminders.

---

## 4. Security & Privacy Guardrails

- Search engines blocked via `public/robots.txt` (`Disallow: /`), `<meta name="robots" content="noindex, nofollow, noarchive" />`, and `X-Robots-Tag: noindex, nofollow, noarchive` header.
- Uninvited public registration (`POST /api/auth/register` without `inviteToken`) returns `403` once Competition #1 is created, and `"Start Arena"` is hidden on the login screen.
- Client IndexedDB (`rival2027_offline_v1`) stores **only** unsaved drafts and offline-queued new income submissions (`Pending Offline Sync`) scoped by `userId` and wiped on sign-out or account deletion. Auth tokens, financial ledgers, and evidence files are never cached by Workbox or saved to `localStorage`.
