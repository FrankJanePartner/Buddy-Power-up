# RIVAL 2027 — Testing & Verification Matrix

## 1. Automated Verification (Executed in Repository)

Run the full automated suite and static checks with:
```bash
npm test
npm run lint
npm run build
```

Automated coverage in `tests/rival2027.test.ts` covers:
- **Financial & Calendar Engine:** 365-day 2027 week mapping (Weeks 1–52 with zero gaps/overlaps) and integer minor-unit FX math.
- **Invite-Only Lock & Participant Isolation:** `GET /api/auth/public-status` transitions after Competition #1 creation; uninvited registration returns `403`; Rival #3 with invite returns `409`; Rival #2 cannot modify Rival #1's income (`403`).
- **Session Cookies, CSRF & Recovery:** `HttpOnly` cookie login, `GET /api/auth/session` restore across cold starts, CSRF blocking on cross-site cookie mutations lacking `Origin`/`X-Requested-With`, and password recovery session revocation.
- **Offline Idempotency & Peer Verification:** Duplicate `idempotencyKey` returns idempotently without double-counting; duplicate `paymentReference` blocked (`409`); peer verification & dual-consent agreement amendments work cleanly.
- **Web Push & Lock-Screen Privacy:** VAPID public key issuance, device subscription upsert/listing/removal, `hideAmountsOnLockScreen` redaction formatting, leaderboard `#1` flip alert creation, and `/api/cron/reminders` authorization (`CRON_SECRET`).

---

## 2. Manual Physical Device Verification Checklist (Required After HTTPS Deployment)

Because sandbox environments do not provide physical iOS Safari or Android Chrome push hardware, verify the following on both devices after deploying over HTTPS:

### Android (Google Chrome)
- [ ] Open HTTPS URL in Chrome and confirm native **Install App** button appears on Sign-In / Settings (`beforeinstallprompt`).
- [ ] Install app and launch from Home Screen icon; verify standalone window without browser URL bar and no install prompts visible.
- [ ] Verify portrait layout at 375px width has zero horizontal scrolling and fixed bottom navigation clears system navigation bar.
- [ ] Enable **Device Push Alerts** in Settings and send a test push; confirm lock-screen notification arrives with amounts redacted when privacy mode is enabled.
- [ ] Enroll Android Fingerprint Passkey in Settings, sign out, and sign back in via **Sign in with Passkey / Biometrics**.
- [ ] Enable Airplane Mode, log a new income entry, verify it appears under **Pending Offline Sync**, disable Airplane Mode, and confirm automatic upload without duplication.

### iPhone (Safari iOS 16.4+)
- [ ] Open HTTPS URL in Safari; confirm no unsupported native install button appears and the 4-step **Add to Home Screen** guide is shown.
- [ ] Install to Home Screen (`Share → Add to Home Screen`), open standalone icon, sign in, force-close app, and reopen to confirm `HttpOnly` cookie keeps session active.
- [ ] Verify notch / Dynamic Island / home indicator safe areas (`pt-safe`, `pb-safe`) and confirm tapping inputs does not auto-zoom the viewport.
- [ ] Enable **Device Push Alerts** from within the installed Home Screen app (iOS 16.4+ requirement) and confirm push receipt + tap deep-linking.
- [ ] Enroll Face ID / Touch ID Passkey in Settings and test biometric re-login.
