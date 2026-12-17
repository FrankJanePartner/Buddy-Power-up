# RIVAL 2027 — Environment Variables Reference

Configure these environment variables in your Vercel Project Settings (Production & Preview) and locally in `.env` (never commit `.env` to Git).

| Variable | Required In Production | Purpose | How to Generate / Example |
| --- | --- | --- | --- |
| `DATABASE_URL` | **Yes** (app fails fast if unset) | Managed PostgreSQL connection string (Supabase pooled or Neon connection string) | Copy from Neon or Supabase dashboard (`postgresql://...`) |
| `SESSION_SECRET` | **Yes** (`>= 32` chars, fails fast if missing/short) | HMAC-SHA256 secret signing session tokens and `HttpOnly` cookies | `openssl rand -hex 32` |
| `APP_URL` | **Yes** | Canonical HTTPS URL used for WebAuthn RP origin verification and PWA links | `https://your-app.vercel.app` |
| `VAPID_PUBLIC_KEY` | **Yes** (for Web Push) | Public VAPID key shared with Android Chrome & iOS Safari push subscribers | `npx web-push generate-vapid-keys` |
| `VAPID_PRIVATE_KEY` | **Yes** (for Web Push) | Private VAPID key signing outgoing Web Push payloads | `npx web-push generate-vapid-keys` |
| `VAPID_SUBJECT` | **Yes** (for Web Push) | Contact URI included in VAPID claims | `mailto:alerts@your-domain.com` |
| `CRON_SECRET` | **Yes** (cron returns `503` if unset in prod) | Bearer secret authorizing automated Vercel Cron calls to `/api/cron/reminders` | `openssl rand -hex 24` |
| `DATA_DIR` | No (local dev only) | Optional directory for local JSON fallback (`data/rival2027.db.json`) when running `server.ts` locally without `DATABASE_URL` | `./data` |

## Important Notes

- Never prefix server secrets (`DATABASE_URL`, `SESSION_SECRET`, `VAPID_PRIVATE_KEY`, `CRON_SECRET`) with `VITE_`.
- In Vercel Serverless Functions (`NODE_ENV=production` or `VERCEL=1`), local JSON file storage and local disk `vapid.json` writes are strictly disabled to prevent ephemeral data loss.
