# RIVAL 2027 — Implementation Status

## Completed & Verified in Repository

- **Core Platform & Financial Engine**
  - Dual-participant (`slot 1` / `slot 2`) 2027 financial competition platform (`Africa/Lagos`, `NGN` base + `USD`, `GBP`, `EUR`, `CAD`, `GHS`, `KES`).
  - Integer minor-unit (`kobo` / `cents`) financial calculations, historical FX locking, 52-week 2027 boundary coverage (all 365 days), and immutable audit logging.
  - Peer income verification (`provisional`, `pending_verification`, `verified`, `clarification_requested`, `disputed`, `resolved`), redacted evidence attachments, and duplicate reference / `idempotencyKey` protection.
  - Dual-signed Competition Agreement charter with versioned amendments, Financial Goals, Income Streams ROI, Daily Income Quests, Shared Opportunity Board, Sunday 10-question Accountability Reviews, XP/Badges, and CSV/JSON exports.
- **PWA Shell, Assets & Offline Capabilities**
  - Custom Workbox Service Worker (`src/sw.ts`) via `vite-plugin-pwa` `injectManifest` strategy with `registerType: 'prompt'` controlled update banner.
  - Valid Web App Manifest (`manifest.webmanifest`), `192x192`, `512x512`, `maskable 512x512`, `apple-touch-icon` (`180x180`), `favicon.ico`, `public/offline.html`, and `public/robots.txt`.
  - Branded offline banner, pull-to-refresh, fixed safe-area bottom navigation + mobile drawer, and 16px mobile input font sizing to prevent iOS Safari zoom.
  - User-scoped IndexedDB (`src/lib/offlineDrafts.ts`) for draft preservation (Income & Sunday Review forms) and `"Pending Offline Sync"` outbox queue with automatic reconnect flushing.
- **Security, Passkeys & Web Push**
  - `HttpOnly` cookie session persistence across standalone iOS/Android launches + CSRF guard (`X-Requested-With: RIVAL2027-PWA` or same-host `Origin`).
  - Automatic registration lock after Competition #1 creation (`403` without invite token; hidden `"Start Arena"` tab on login UI).
  - WebAuthn biometric Passkey registration/sign-in/removal (`@simplewebauthn/server` & `@simplewebauthn/browser`).
  - Full Web Push API (`web-push`), device subscription management, lock-screen amount redaction (`hideAmountsOnLockScreen`), leaderboard `#1` rank-change alerts, mutual quest challenge alerts, and `/api/cron/reminders` endpoint.
  - Updated `db/schema.sql` (`push_subscriptions`, `user_passkeys`), `.env.example`, and `vercel.json`.

## Requires External Provisioning / Manual Setup Outside Sandbox

1. **Managed PostgreSQL & Object Storage Migration:** Provision Supabase/Neon (`DATABASE_URL`) and wire `src/server/store.ts` + evidence uploads for stateless Vercel Serverless deployment (or deploy Node container with persistent disk volume).
2. **Production Secrets & Domain:** Generate production `SESSION_SECRET`, `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY`, and `CRON_SECRET`, and configure `APP_URL` on custom HTTPS domain.
3. **Physical Device QA:** Run the Android Chrome and iPhone Safari checklist in `TESTING.md` after deploying to a real HTTPS URL.
