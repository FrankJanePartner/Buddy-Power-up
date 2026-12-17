# RIVAL 2027 — Mobile PWA Installation Guide (Android & iPhone)

RIVAL 2027 is designed to run directly from both participants' smartphone Home Screens without App Store or Play Store distribution.

---

## 1. Android Installation (Google Chrome)

1. Open the deployed `https://...` RIVAL 2027 URL in **Google Chrome** on Android.
2. On the Sign-In screen (or inside **Settings → Cross-Platform App & Alerts**), tap **Install App** when Chrome's native prompt appears.
3. If the banner does not appear automatically, tap Chrome's **three-dot menu (⋮)** in the top right and select **Install app** (or **Add to Home screen**).
4. Launch **RIVAL 2027** from your Home Screen icon. The app opens full-screen (`standalone`) and hides install prompts once installed.
5. **Push Alerts & Fingerprint Passkey:** Sign in, open **Settings**, tap **Enable Device Push Alerts**, send a test notification, and register your device biometric Passkey for instant sign-in.

---

## 2. iPhone Installation (Safari iOS 16.4+)

iOS Safari does not expose a programmatic install button and requires Home Screen installation to unlock persistent Web Push notifications:

1. Open the deployed `https://...` RIVAL 2027 URL in **Safari** (not an in-app browser).
2. Tap the **Share** button (square with upward arrow) at the bottom of Safari.
3. Scroll and select **Add to Home Screen**, then tap **Add**.
4. Open **RIVAL 2027** from your iPhone Home Screen icon (never continue inside the Safari tab for push setup).
5. Sign in (`HttpOnly` cookie keeps your standalone session active across launches), open **Settings**, tap **Enable Device Push Alerts** to grant iOS Home Screen notification permission, and optionally register your **Face ID / Touch ID Passkey**.

---

## 3. Offline Drafts & Airplane Mode Behavior

- Navigating while completely offline displays the branded `/offline.html` screen rather than a browser error.
- Unsaved Income and Sunday Review forms are drafted automatically per signed-in user in IndexedDB (`rival2027_offline_v1`).
- Submitting a new income entry while offline queues it in **Pending Offline Sync** and uploads it automatically on reconnect using server `idempotencyKey` deduplication.
