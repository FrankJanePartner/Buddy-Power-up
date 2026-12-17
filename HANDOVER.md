# RIVAL 2027 — Deployment & Operations Handover Guide

This guide documents how RIVAL 2027 runs in local development vs. Vercel Serverless + managed PostgreSQL (`Supabase` or `Neon`).

---

## 1. Architecture Overview

- **Frontend SPA (`src/`):** React 19 + TypeScript + Tailwind CSS v4 + Recharts + Lucide Icons built into `dist/` via `vite build`.
- **Service Worker & PWA (`src/sw.ts`):** `vite-plugin-pwa` in `injectManifest` mode generating `dist/sw.js` and `dist/manifest.webmanifest`. Caches static shell assets cleanly, leaves `/api/*` as `NetworkOnly`, renders `/offline.html` when offline navigation fails, and dispatches Web Push alerts.
- **Backend API (`src/server/app.ts`):** Express application mounted in two entrypoints:
  - `server.ts` — Local/Node stateful development & preview server on port `3000`.
  - `api/index.ts` — Vercel Serverless Function handling `/api/(.*)` with lazy `store.init()` + per-request `store.sync()`.
- **Database (`src/server/store.ts` & `db/schema.sql`):**
  - Uses `pg.Pool` whenever `DATABASE_URL` (or an injected test pool) is provided, automatically creating all 20 relational tables cleanly without requiring `pgcrypto` extensions.
  - Fails fast in production (`NODE_ENV=production` or `VERCEL`) if `DATABASE_URL` or `SESSION_SECRET` (`>= 32` chars) is absent.
- **Real-Time Sync:** Replaced WebSockets (`/ws`) with Vercel-compatible visibility-aware 30-second polling plus instant `focus` / `visibilitychange` refresh and post-mutation workspace refresh.

---

## 2. Vercel Deployment Checklist

1. **Confirm GitHub Privacy:** Set `FrankJanePartner/Buddy-Power-up` to **Private** on GitHub before inviting participants.
2. **Provision Managed PostgreSQL:** Create a Neon or Supabase project and obtain the pooled PostgreSQL URI (`DATABASE_URL`). Optionally apply `db/schema.sql` manually, or allow `store.init()` to create tables automatically on first boot.
3. **Generate Secrets:** Generate `SESSION_SECRET` (`>= 32` random characters), `CRON_SECRET`, and a Web Push VAPID keypair (`npx web-push generate-vapid-keys`).
4. **Configure Existing Vercel Project Environment Variables (Production & Preview):**
   - `DATABASE_URL`
   - `SESSION_SECRET`
   - `APP_URL` (exact canonical `https://...` domain)
   - `VAPID_PUBLIC_KEY`
   - `VAPID_PRIVATE_KEY`
   - `VAPID_SUBJECT` (`mailto:...`)
   - `CRON_SECRET`
5. **Deploy & Verify:** Push code changes to `main` (existing Vercel project deploys via `vercel.json`: `npm run build` -> `dist/` + `/api/index` serverless function + Sunday `0 18 * * 0` cron hitting `/api/cron/reminders`).
6. **Verify Live HTTPS Endpoints:**
   - `GET /api/health` -> `{ ok: true, storage: "postgres", initialized: ... }`
   - `GET /manifest.webmanifest`, `GET /sw.js`, `GET /offline.html`, `GET /robots.txt` -> HTTP `200`
   - Sign up Rival #1, copy the private invite link, and verify Rival #2 joins cleanly while a 3rd signup is blocked (`409` / `403`).

---

## 3. Security & Privacy Controls Active

- Search engines excluded via `public/robots.txt`, `<meta name="robots" content="noindex, nofollow, noarchive" />`, and server `X-Robots-Tag` headers.
- Query-string tokens (`?token=`) are rejected everywhere; exports (`GET /api/export/csv`, `GET /api/export/json`) download authenticated `Blob` responses via `Authorization: Bearer` or `HttpOnly` session cookies.
- Sensitive income descriptions and payment references (`isSensitiveDescription: true`) are masked for the accountability partner in `/api/workspace`, `/api/export/csv`, and `/api/export/json`.
- Preset avatar URLs are restricted to built-in `/src/assets/images/...` assets.
- CSV exports neutralize formula prefixes (`=`, `+`, `-`, `@`, tab, CR).
