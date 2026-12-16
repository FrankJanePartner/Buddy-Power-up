import fs from 'node:fs';
import path from 'node:path';
import * as webpushNs from 'web-push';

const webpush =
  (webpushNs as unknown as { default?: typeof webpushNs }).default ?? webpushNs;
import { getCompetitionClock } from '../shared/finance.ts';
import type { NotificationItem, NotificationPreferences } from '../shared/types.ts';
import { PersistentStore, pushNotification } from './store.ts';

interface VapidConfig {
  publicKey: string;
  privateKey: string;
  subject: string;
}

const cachedVapidByDir = new Map<string, VapidConfig>();

export function getOrCreateVapidConfig(dataDir: string): VapidConfig {
  const envPublic = process.env.VAPID_PUBLIC_KEY?.trim();
  const envPrivate = process.env.VAPID_PRIVATE_KEY?.trim();
  const envSubject = process.env.VAPID_SUBJECT?.trim() || 'mailto:alerts@rival2027.app';

  if (envPublic && envPrivate) {
    return { publicKey: envPublic, privateKey: envPrivate, subject: envSubject };
  }

  const existingCached = cachedVapidByDir.get(dataDir);
  if (existingCached) return existingCached;

  const vapidPath = path.join(dataDir, 'vapid.json');
  if (fs.existsSync(vapidPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(vapidPath, 'utf8')) as Partial<VapidConfig>;
      if (parsed.publicKey && parsed.privateKey) {
        const cfg: VapidConfig = {
          publicKey: parsed.publicKey,
          privateKey: parsed.privateKey,
          subject: parsed.subject || envSubject,
        };
        cachedVapidByDir.set(dataDir, cfg);
        return cfg;
      }
    } catch {
      // regenerate cleanly
    }
  }

  const generated = webpush.generateVAPIDKeys();
  const cfg: VapidConfig = {
    publicKey: generated.publicKey,
    privateKey: generated.privateKey,
    subject: envSubject,
  };
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(vapidPath, JSON.stringify(cfg, null, 2), 'utf8');
  cachedVapidByDir.set(dataDir, cfg);
  return cfg;
}

export function isNotificationEnabledForUser(
  type: NotificationItem['type'],
  prefs: NotificationPreferences
): boolean {
  switch (type) {
    case 'sunday_session':
      return prefs.sundayReminder;
    case 'deadline':
    case 'goal_deadline':
      return prefs.deadlineAlerts;
    case 'verification':
      return prefs.verificationAlerts;
    case 'opportunity':
      return prefs.opportunityAlerts;
    case 'milestone':
      return prefs.milestoneAlerts;
    case 'leaderboard':
      return prefs.leaderboardAlerts;
    case 'commitment':
    case 'agreement':
    default:
      return true;
  }
}

export function formatPushPayloadForLockScreen(
  notification: NotificationItem,
  hideAmountsOnLockScreen: boolean
): { title: string; body: string } {
  if (!hideAmountsOnLockScreen) {
    return { title: notification.title, body: notification.body };
  }

  const redactMoney = (text: string) =>
    text.replace(/(?:₦|NGN\s?|\$|USD\s?|£|GBP\s?|€|EUR\s?)[0-9,]+(?:\.[0-9]+)?/gi, '[Amount Hidden]');

  return {
    title: redactMoney(notification.title),
    body: redactMoney(notification.body),
  };
}

export async function sendWebPushToUser(
  store: PersistentStore,
  userId: string,
  payload: {
    title: string;
    body: string;
    url?: string;
    tag?: string;
    actionTab?: string;
  }
): Promise<{ sent: number; failed: number; removedExpired: number }> {
  const state = store.getState();
  const subs = state.pushSubscriptions.filter((s) => s.userId === userId);
  if (subs.length === 0) {
    return { sent: 0, failed: 0, removedExpired: 0 };
  }

  const vapid = getOrCreateVapidConfig(store.getDataDir());
  let sent = 0;
  let failed = 0;
  const expiredIds: string[] = [];

  for (const sub of subs) {
    try {
      await webpush.sendNotification(
        {
          endpoint: sub.endpoint,
          expirationTime: sub.expirationTime,
          keys: sub.keys,
        },
        JSON.stringify({
          title: payload.title,
          body: payload.body,
          url: payload.url || '/',
          tag: payload.tag || 'rival2027-alert',
          actionTab: payload.actionTab || 'dashboard',
        }),
        {
          TTL: 60 * 60 * 24,
          vapidDetails: {
            subject: vapid.subject,
            publicKey: vapid.publicKey,
            privateKey: vapid.privateKey,
          },
        }
      );
      sent += 1;
    } catch (err: unknown) {
      failed += 1;
      const statusCode =
        typeof err === 'object' && err && 'statusCode' in err
          ? Number((err as { statusCode: unknown }).statusCode)
          : 0;
      if (statusCode === 404 || statusCode === 410) {
        expiredIds.push(sub.id);
      }
    }
  }

  if (expiredIds.length > 0) {
    await store.mutate((draft) => {
      draft.pushSubscriptions = draft.pushSubscriptions.filter((s) => !expiredIds.includes(s.id));
    });
  }

  return { sent, failed, removedExpired: expiredIds.length };
}

export async function dispatchPendingPushNotifications(store: PersistentStore): Promise<number> {
  const state = store.getState();
  const dispatchedSet = new Set(state.dispatchedPushIds || []);
  const pending = state.notifications.filter((n) => !dispatchedSet.has(n.id));
  if (pending.length === 0) return 0;

  // Mark immediately so concurrent calls never send duplicates
  await store.mutate((draft) => {
    const existing = new Set(draft.dispatchedPushIds);
    for (const n of pending) existing.add(n.id);
    // Keep bounded history of dispatched IDs
    draft.dispatchedPushIds = Array.from(existing).slice(-1000);
  });

  let dispatchedCount = 0;
  for (const n of pending) {
    const user = store.getState().users.find((u) => u.id === n.userId);
    if (!user) continue;
    const prefs = {
      ...user.notificationPrefs,
      hideAmountsOnLockScreen: user.notificationPrefs.hideAmountsOnLockScreen ?? true,
    };
    if (!isNotificationEnabledForUser(n.type, prefs)) continue;

    const { title, body } = formatPushPayloadForLockScreen(n, prefs.hideAmountsOnLockScreen);
    const result = await sendWebPushToUser(store, user.id, {
      title,
      body,
      url: `/?tab=${encodeURIComponent(n.actionTab || 'dashboard')}`,
      tag: n.dedupeKey,
      actionTab: n.actionTab || 'dashboard',
    });
    dispatchedCount += result.sent;
  }

  return dispatchedCount;
}

export async function runScheduledReminders(store: PersistentStore, targetCompetitionId?: string) {
  const clock = getCompetitionClock();
  const lagosNow = new Date(Date.now() + 3600 * 1000);
  const lagosDay = lagosNow.getUTCDay();
  const lagosHour = lagosNow.getUTCHours();

  await store.mutate((draft) => {
    const comps = targetCompetitionId
      ? draft.competitions.filter((c) => c.id === targetCompetitionId)
      : draft.competitions.filter((c) => c.status !== 'archived');

    for (const comp of comps) {
      if (clock.phase === 'active' && comp.status === 'preparation') {
        comp.status = 'active';
      } else if (clock.phase === 'ended' && comp.status === 'active') {
        comp.status = 'archived';
      }

      const agreement = draft.agreements.find((a) => a.competitionId === comp.id);
      const members = draft.participants.filter((p) => p.competitionId === comp.id);

      for (const m of members) {
        const user = draft.users.find((u) => u.id === m.userId);
        if (!user) continue;

        // 1. Sunday Review Session + Weekly Deadline Alert
        if (clock.currentWeek && lagosDay === 0) {
          const alreadyReviewed = draft.reviews.some(
            (r) =>
              r.competitionId === comp.id &&
              r.userId === user.id &&
              r.weekNumber === clock.currentWeek
          );
          if (!alreadyReviewed) {
            if (user.notificationPrefs.sundayReminder && lagosHour >= user.notificationPrefs.sundayReminderHourLagos) {
              pushNotification(draft, {
                competitionId: comp.id,
                userId: user.id,
                type: 'sunday_session',
                title: `Sunday Review Open (Week ${clock.currentWeek})`,
                body: 'Submit your 10-question Sunday accountability reflection before the deadline.',
                dedupeKey: `sunday:${comp.id}:${user.id}:w${clock.currentWeek}`,
                actionTab: 'reviews',
              });
            }
            const deadlineHour = agreement?.weeklyDeadlineSundayHour ?? 22;
            if (user.notificationPrefs.deadlineAlerts && lagosHour >= Math.max(0, deadlineHour - 2)) {
              pushNotification(draft, {
                competitionId: comp.id,
                userId: user.id,
                type: 'deadline',
                title: `Sunday Deadline Approaching (Week ${clock.currentWeek})`,
                body: `Weekly accountability cutoff is ${String(deadlineHour).padStart(2, '0')}:00 Africa/Lagos tonight.`,
                dedupeKey: `sunday_deadline:${comp.id}:${user.id}:w${clock.currentWeek}`,
                actionTab: 'reviews',
              });
            }
          }
        }

        // 2. Goal deadlines within 3 days
        if (user.notificationPrefs.deadlineAlerts) {
          for (const g of draft.goals) {
            if (
              g.competitionId === comp.id &&
              g.status === 'active' &&
              (g.userId === user.id || g.isShared)
            ) {
              const diffDays = Math.ceil(
                (Date.parse(g.deadline) - Date.parse(clock.lagosDate)) / 86_400_000
              );
              if (diffDays >= 0 && diffDays <= 3) {
                pushNotification(draft, {
                  competitionId: comp.id,
                  userId: user.id,
                  type: 'goal_deadline',
                  title: `Goal Deadline Approaching: ${g.title}`,
                  body: diffDays === 0 ? 'Due today.' : `Due in ${diffDays} day(s) on ${g.deadline}.`,
                  dedupeKey: `goal_due:${g.id}:${user.id}:${clock.lagosDate}`,
                  actionTab: 'goals',
                });
              }
            }
          }

          // 3. Urgent Quest Deadlines due today
          for (const q of draft.quests) {
            if (
              q.competitionId === comp.id &&
              q.userId === user.id &&
              q.status !== 'completed' &&
              q.status !== 'missed' &&
              q.deadline === clock.lagosDate
            ) {
              pushNotification(draft, {
                competitionId: comp.id,
                userId: user.id,
                type: 'deadline',
                title: `Quest Due Today: ${q.title}`,
                body: `Complete and log outcome for today's ${q.priority}-priority quest.`,
                dedupeKey: `quest_due:${q.id}:${user.id}:${clock.lagosDate}`,
                actionTab: 'quests',
              });
            }
          }
        }
      }
    }
  });

  await dispatchPendingPushNotifications(store);
}
