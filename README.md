# RIVAL 2027 — Financial Competition & Accountability Platform

**Tagline:** Two friends. 52 weeks. One mission.

RIVAL 2027 is a private, invitation-only financial competition and accountability PWA built for two friends competing to grow realized net income, build monetizable skills, and hold each other accountable across all 52 weeks of 2027 (`Africa/Lagos`, `NGN` base currency with multi-currency FX locking).

---

## Key Features Implemented

- **Private Invite-Only Auth & Biometric Passkeys:** `scrypt`-hashed credentials, `HttpOnly` cookie + HMAC-signed Bearer session persistence across standalone iOS/Android launches, CSRF origin/header protection, WebAuthn Passkeys (Face ID / Touch ID / Android Fingerprint), and automatic lock of open registration after Competition #1 is created.
- **Cross-Platform Progressive Web App (PWA):** Workbox `injectManifest` Service Worker (`src/sw.ts`) with prompt-based app updates, branded offline fallback (`/offline.html`), Android Chrome native install + manual instructions, iPhone Safari 4-step Home Screen guide, safe-area inset handling, and pull-to-refresh.
- **Offline Form Drafts & Outbox Queue:** User-scoped IndexedDB (`rival2027_offline_v1`) preserves unsaved Income & Sunday Review drafts and queues new income logs when offline (`Pending Offline Sync`) using server `idempotencyKey` deduplication. Sensitive ledger history and tokens are never persisted in client caches or `localStorage`.
- **Cross-Platform Web Push Alerts:** VAPID Web Push subscriptions (`POST /api/push/subscribe`), test push (`POST /api/push/test`), expired `404`/`410` endpoint pruning, automated reminders (`/api/cron/reminders`), and **"Hide financial amounts on lock screen"** redaction enabled by default.
- **Digital Competition Agreement:** Dual-consent rules governing annual/monthly/weekly targets, eligible categories, salary/business/investment/gift toggles, verification thresholds, Sunday deadlines, tie-breakers, and full amendment version history.
- **Integer Minor-Unit Financial Engine:** All monetary values stored in integer minor units (`kobo` / `cents`) with historical exchange rate locking (`NGN`, `USD`, `GBP`, `EUR`, `CAD`, `GHS`, `KES`).
- **Explicit 52-Week 2027 Calendar:** Week 1 (`Jan 1 – Jan 10, 2027`), Weeks 2–51 (`Mon – Sun`), Week 52 (`Dec 27 – Dec 31, 2027`) — covering all 365 days with zero gaps or double counting.
- **Live Leaderboard, Income Ledger, Goals, Quests, Opportunity Board & Sunday Reviews:** Peer verification workflow, redacted evidence attachments (`/api/evidence/:id`), immutable audit trail, hourly stream ROI, 10-question Sunday reflections, CSV/JSON exports, and 2028 season launcher.

---

## Local Setup & Running

1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Configure environment variables:**
   Copy `.env.example` to `.env` and configure `SESSION_SECRET`, optional `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT` (generated via `npx web-push generate-vapid-keys`), and `CRON_SECRET`.
3. **Run development server (Express + Vite + WebSocket on port 3000):**
   ```bash
   npm run dev
   ```
4. **Run automated unit & integration tests:**
   ```bash
   npm test
   ```
5. **Typecheck & Production Build:**
   ```bash
   npm run lint && npm run build
   npm start
   ```

---

## Handover & Deployment Documentation

- `HANDOVER.md` — Architecture overview, environment variables, Codex PostgreSQL/Vercel adaptation checklist, and deployment notes.
- `IMPLEMENTATION_STATUS.md` — Detailed breakdown of implemented features vs. remaining external production provisioning steps.
- `TESTING.md` — Automated test coverage vs. manual physical Android Chrome and iPhone Safari verification checklist.
