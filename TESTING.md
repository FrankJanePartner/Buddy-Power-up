# RIVAL 2027 — Testing & Verification Matrix

## 1. Automated Verification (Verified in Repository)

Run all automated tests, TypeScript checks, and production build checks:

```bash
npm test
npm run lint
npm run build
```

Automated coverage in `tests/rival2027.test.ts` (12 passing suites) verifies:
- **Financial & Calendar Engine:** Complete 365-day 2027 boundary mapping (52 non-overlapping weeks), minor-unit integer FX math, and CSV formula-injection escaping.
- **PostgreSQL Persistence & Rollback (`pg-mem`):** Full relational schema bootstrap, 2-participant registration, income recording & partner acknowledgment, rollback on failed mutations, and simulated serverless cold-start reload.
- **Production Fail-Fast Guards & Vercel Handler:** Verifies `PersistentStore` throws without `DATABASE_URL`, `getSessionSecret()` rejects missing/short `SESSION_SECRET`, `/api/index.ts` returns JSON `500` cleanly when misconfigured, and `/api/cron/reminders` rejects invalid secrets (`401`).
- **Authentication, Privacy & Isolation:** Verifies invite lock (`403` / `409`), participant isolation (`403` editing/deleting partner entries or self-acknowledging), `?token=` rejection (`401`), private description redaction across `/api/workspace`, `/api/export/csv`, and `/api/export/json`, preset avatar allowlist (`400`), `HttpOnly` cookie session restore, and CSRF guard enforcement.
- **Goals, 8-Question Sunday Reviews & Amendments:** Verifies auto-calculated income target creation, 8-question Sunday review + commitments + `partner_review` alerts, and dual-consent agreement amendment ratification.
- **Web Push & Removed Routes:** Verifies VAPID endpoints, device subscription management, lock-screen redaction, offline `idempotencyKey` deduplication, and `404` JSON responses across all removed endpoints.

---

## 2. Physical Device Verification Checklist (Required After Live HTTPS Deployment)

Perform these checks on real hardware after deploying to Vercel HTTPS:

### Android (Google Chrome)
- [ ] Open the production HTTPS URL in Chrome and verify **Install App** appears on Sign-In / Settings (`beforeinstallprompt`).
- [ ] Install to Home Screen, launch the standalone app, verify full-screen framing with zero browser bar and no remaining install prompt.
- [ ] Confirm portrait responsiveness at `375px` width (no horizontal overflow; fixed bottom navigation clears system navigation bar).
- [ ] Enable **Device Push Alerts** in Settings and send a test alert; verify lock-screen redaction hides currency amounts when enabled.
- [ ] Register Android Fingerprint Passkey in Settings, sign out, and sign back in using biometrics.
- [ ] Enable Airplane Mode, submit an income entry (`Pending Offline Sync`), reconnect, and confirm automatic deduplicated upload.

### iPhone (Safari iOS 16.4+)
- [ ] Open the production HTTPS URL in Safari and verify the 4-step **Add to Home Screen** guide is displayed cleanly.
- [ ] Install via **Share → Add to Home Screen**, open standalone icon, sign in, force-close the app, and reopen to verify `HttpOnly` cookie persistence.
- [ ] Confirm Dynamic Island / notch / home indicator safe areas (`pt-safe`, `pb-safe`) and verify input focus does not trigger Safari zoom.
- [ ] Enable **Device Push Alerts** inside the installed Home Screen PWA (iOS 16.4+ requirement) and confirm push delivery + deep link routing.
- [ ] Register Face ID / Touch ID Passkey in Settings and test biometric re-login.
