# RIVAL 2027 — Feature Simplification Log

To make RIVAL 2027 fast, reliable, and directly aligned with a two-friend 2027 financial competition and Sunday accountability cadence, non-essential modules were audited and removed.

## 1. Removed Modules & Endpoints

| Removed Module / Pattern | Reason Removed |
| --- | --- |
| **WebSocket Hub (`src/server/ws.ts`, `/ws`)** | Incompatible with Vercel Serverless Functions; replaced with visibility-aware 30s polling, window focus/visibility sync, and post-mutation workspace refresh. |
| **Daily Quests & XP/Badges (`QuestsView.tsx`, `AchievementsAndReportView.tsx`)** | Gamified checklist quests, XP points, and a premature 2028 launcher distracted from real realized income and Sunday accountability. |
| **Shared Opportunity Board (`OpportunitiesView.tsx`, `/api/opportunities`, `/api/comments`, `/api/activities`)** | Unrequested social-feed clutter. |
| **Hourly ROI Streams (`StreamsSection.tsx`, `/api/streams`)** | Duplicated custom Income Categories without contributing to leaderboard totals. |
| **Redundant Analytics Tab (`AnalyticsView.tsx`)** | Consolidated essential earnings charts directly onto **Dashboard** and **Leaderboard**. |
| **6-State Income Disputes & Attachment Uploads (`/api/incomes/:id/verification`, `/api/incomes/:id/evidence`, `/api/evidence/:id`)** | Replaced heavy multi-stage dispute/file-storage complexity with simple friend acknowledgment + optional note (`POST /api/incomes/:id/acknowledge`). |
| **Manual Goal Deposits (`/api/goals/:id/contribute`)** | Eliminated ability to artificially inflate income targets manually; Goals now calculate progress strictly from eligible recorded income. |
| **Unbacked Notification Toggles & `?token=` Downloads** | Removed local/simulated toggles (`dailyLogReminder`, `weeklySummary`, `soundOnAlert`) and insecure query-string export links; kept 4 real notification categories + lock-screen amount redaction and authenticated `Blob` exports. |

---

## 2. Retained Core Experience (6 Focused Tabs)

1. **Dashboard** — Competition countdown, 4 headline KPIs, side-by-side comparison, 52-week cumulative race chart, Sunday review card, and recent income activity.
2. **Income** — Multi-currency recording with historical FX conversion, custom categories, offline IndexedDB drafts/outbox sync, audit trail, partner simple acknowledgment, and CSV export.
3. **Leaderboard** — Eligible net NGN ranking, acknowledged vs. pending breakdown, `Weeks 1–26` / `Weeks 27–52` chart view, 52-Week Victory Matrix, and Season Champion summary.
4. **Goals** — Auto-calculated weekly, monthly, quarterly, and annual net income targets.
5. **Reviews** — Focused 8-question Sunday reflection form paired with automated weekly totals and commitment tracking + partner acknowledgment.
6. **Settings** — Dual-signed Competition Charter + version history, Web Push preferences & lock-screen privacy toggle, Passkeys, invite link & rotation, CSV/JSON backup export, Sign Out, and Delete Account.
