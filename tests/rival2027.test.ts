import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApiApp } from '../src/server/app.ts';
import { formatPushPayloadForLockScreen } from '../src/server/push.ts';
import { PersistentStore } from '../src/server/store.ts';
import { RealtimeHub } from '../src/server/ws.ts';
import {
  convertToNgnMinor,
  get2027Weeks,
  getWeekForDate,
  majorToMinor,
  rateToMicros,
} from '../src/shared/finance.ts';

describe('RIVAL 2027 Financial Math & Calendar Boundaries', () => {
  it('maps every single day of 2027 (365 days) into 52 non-overlapping weeks', () => {
    const weeks = get2027Weeks();
    expect(weeks).toHaveLength(52);
    const totalDays = weeks.reduce((acc, w) => acc + w.days, 0);
    expect(totalDays).toBe(365);

    const seen = new Set<string>();
    const start = new Date(Date.UTC(2027, 0, 1));
    for (let i = 0; i < 365; i++) {
      const dt = new Date(start.getTime() + i * 86_400_000);
      const iso = dt.toISOString().slice(0, 10);
      const wk = getWeekForDate(iso);
      expect(wk).not.toBeNull();
      expect(wk).toBeGreaterThanOrEqual(1);
      expect(wk).toBeLessThanOrEqual(52);
      expect(seen.has(iso)).toBe(false);
      seen.add(iso);
    }
    expect(seen.size).toBe(365);
    expect(getWeekForDate('2026-12-31')).toBeNull();
    expect(getWeekForDate('2028-01-01')).toBeNull();
  });

  it('performs exact integer minor-unit math and FX conversion without float drift', () => {
    expect(majorToMinor('1500.50')).toBe(150050);
    expect(majorToMinor('0.10') + majorToMinor('0.20')).toBe(30);
    const usdMinor = majorToMinor('250'); // $250.00 = 25000 cents
    const rateMicros = rateToMicros('1620.00');
    const ngnMinor = convertToNgnMinor(usdMinor, rateMicros);
    expect(ngnMinor).toBe(40_500_000); // ₦405,000.00
  });
});

describe('RIVAL 2027 Full-Stack API Integration (2 Participants)', () => {
  let tempDir: string;
  let server: http.Server;
  let baseUrl: string;

  let p1Token = '';
  let p1RecoveryKey = '';
  let p2Token = '';
  let inviteToken = '';
  let compId = '';
  let p1IncomeId = '';

  beforeAll(async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rival2027-test-'));
    const store = new PersistentStore(tempDir);
    const hub = new RealtimeHub(store);
    const app = createApiApp(store, hub);
    server = http.createServer(app);
    hub.attach(server);
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address() as { port: number };
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  const reqJson = async (
    route: string,
    opts: {
      method?: string;
      token?: string;
      cookie?: string;
      headers?: Record<string, string>;
      body?: unknown;
    } = {}
  ) => {
    const headers: Record<string, string> = { ...(opts.headers ?? {}) };
    if (opts.token) headers['Authorization'] = `Bearer ${opts.token}`;
    if (opts.cookie) headers['Cookie'] = opts.cookie;
    if (opts.body !== undefined && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }
    const res = await fetch(`${baseUrl}${route}`, {
      method: opts.method ?? 'GET',
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
    const text = await res.text();
    let json: Record<string, unknown> = {};
    try {
      json = JSON.parse(text);
    } catch {
      json = { raw: text };
    }
    const setCookie = res.headers.get('set-cookie') || '';
    return { status: res.status, data: json, raw: text, headers: res.headers, setCookie };
  };

  it('blocks unauthenticated access and transitions public-status after init', async () => {
    const res = await reqJson('/api/workspace');
    expect(res.status).toBe(401);

    const beforeStatus = await reqJson('/api/auth/public-status');
    expect(beforeStatus.status).toBe(200);
    expect(beforeStatus.data.initialized).toBe(false);
    expect(beforeStatus.data.registrationOpen).toBe(true);
    expect(beforeStatus.headers.get('x-robots-tag')).toContain('noindex');
  });

  it('registers Rival #1, locks uninvited registration, allows Rival #2 only, and blocks #3', async () => {
    const r1 = await reqJson('/api/auth/register', {
      method: 'POST',
      body: {
        email: 'rival1@example.com',
        username: 'rival_one',
        displayName: 'Chidi Okafor',
        password: 'StrongPassword123!',
        competitionName: 'RIVAL 2027 Test Arena',
      },
    });
    expect(r1.status).toBe(201);
    expect(r1.setCookie).toContain('rival2027_session=');
    expect(r1.setCookie).toContain('HttpOnly');
    p1Token = String(r1.data.token);
    p1RecoveryKey = String(r1.data.recoveryKey);
    compId = String(r1.data.competitionId);

    const afterStatus = await reqJson('/api/auth/public-status');
    expect(afterStatus.status).toBe(200);
    expect(afterStatus.data.initialized).toBe(true);
    expect(afterStatus.data.registrationOpen).toBe(false);
    expect(afterStatus.data.inviteRequired).toBe(true);

    // Uninvited public registration must be rejected with 403 once Arena #1 exists
    const uninvited = await reqJson('/api/auth/register', {
      method: 'POST',
      body: {
        email: 'random@example.com',
        username: 'random_user',
        displayName: 'Random Stranger',
        password: 'StrongPassword999!',
        competitionName: 'Rogue Arena',
      },
    });
    expect(uninvited.status).toBe(403);

    const ws1 = await reqJson('/api/workspace', { token: p1Token });
    expect(ws1.status).toBe(200);
    inviteToken = String((ws1.data.competition as { inviteToken: string }).inviteToken);
    expect(inviteToken.length).toBeGreaterThan(10);

    const r2 = await reqJson('/api/auth/register', {
      method: 'POST',
      body: {
        email: 'rival2@example.com',
        username: 'rival_two',
        displayName: 'Seyi Balogun',
        password: 'StrongPassword456!',
        inviteToken,
      },
    });
    expect(r2.status).toBe(201);
    p2Token = String(r2.data.token);

    const r3 = await reqJson('/api/auth/register', {
      method: 'POST',
      body: {
        email: 'intruder@example.com',
        username: 'intruder',
        displayName: 'Intruder',
        password: 'StrongPassword789!',
        inviteToken,
      },
    });
    expect(r3.status).toBe(409);
  });

  it('tracks multi-currency income, prevents duplicates, enforces isolation, and verifies entries', async () => {
    const inc = await reqJson('/api/incomes', {
      method: 'POST',
      token: p1Token,
      body: {
        competitionId: compId,
        categorySlug: 'freelancing',
        categoryName: 'Freelancing',
        sourceNature: 'eligible_earned',
        sourceName: 'US Client API Sprint',
        currency: 'USD',
        grossAmountMajor: '500',
        directExpenseMajor: '50',
        exchangeRateMajor: '1600',
        dateReceived: '2027-01-12',
        paymentReference: 'INV-2027-001',
        isRealized: true,
        idempotencyKey: 'idem-001',
      },
    });
    expect(inc.status).toBe(201);
    const created = inc.data.income as {
      id: string;
      netNgnMinor: number;
      weekNumber: number;
      isEligible: boolean;
    };
    p1IncomeId = created.id;
    expect(created.netNgnMinor).toBe(72_000_000); // $450 * 1600 = ₦720,000 = 72,000,000 kobo
    expect(created.weekNumber).toBe(2);
    expect(created.isEligible).toBe(true);

    // Duplicate reference blocked
    const dup = await reqJson('/api/incomes', {
      method: 'POST',
      token: p1Token,
      body: {
        competitionId: compId,
        categorySlug: 'freelancing',
        categoryName: 'Freelancing',
        sourceNature: 'eligible_earned',
        sourceName: 'US Client API Sprint',
        currency: 'USD',
        grossAmountMajor: '500',
        directExpenseMajor: '50',
        exchangeRateMajor: '1600',
        dateReceived: '2027-01-12',
        paymentReference: 'INV-2027-001',
        isRealized: true,
      },
    });
    expect(dup.status).toBe(409);

    // Rival #2 cannot edit or delete Rival #1's income
    const tamper = await reqJson(`/api/incomes/${p1IncomeId}`, {
      method: 'PATCH',
      token: p2Token,
      body: { grossAmountMajor: '1' },
    });
    expect(tamper.status).toBe(403);

    // Rival #2 confirms verification
    const verify = await reqJson(`/api/incomes/${p1IncomeId}/verification`, {
      method: 'POST',
      token: p2Token,
      body: { action: 'confirm', note: 'Confirmed invoice' },
    });
    expect(verify.status).toBe(200);
    expect((verify.data.income as { verificationStatus: string }).verificationStatus).toBe('verified');

    // CSV export works
    const csv = await reqJson(`/api/export/csv?competitionId=${compId}`, { token: p1Token });
    expect(csv.status).toBe(200);
    expect(csv.raw).toContain('US Client API Sprint');
  });

  it('requires dual acceptance for competition agreement amendments and supports recovery key reset', async () => {
    const prop = await reqJson('/api/agreement/propose', {
      method: 'POST',
      token: p1Token,
      body: {
        competitionId: compId,
        summary: 'Raise annual target to 10M',
        annualTargetMajor: '10000000',
        monthlyTargetMajor: '850000',
        weeklyTargetMajor: '200000',
        eligibleCategories: ['freelancing'],
        countSalary: false,
        countBusinessProfits: true,
        countInvestmentReturns: true,
        countGifts: false,
        requireVerificationOverMajor: '50000',
        weeklyDeadlineSundayHour: 22,
        tieBreaker: 'verified_first',
        winnerReward: 'Trophy',
      },
    });
    expect(prop.status).toBe(200);
    expect((prop.data.agreement as { status: string }).status).toBe('pending_amendment');

    // Rival #2 accepts -> activates v2
    const acc = await reqJson('/api/agreement/accept', {
      method: 'POST',
      token: p2Token,
      body: { competitionId: compId },
    });
    expect(acc.status).toBe(200);
    expect((acc.data.agreement as { activeVersion: number; status: string }).activeVersion).toBe(2);
    expect((acc.data.agreement as { status: string }).status).toBe('active');

    // Password recovery revokes old session and works with new password
    const rec = await reqJson('/api/auth/recover-password', {
      method: 'POST',
      body: {
        email: 'rival1@example.com',
        recoveryKey: p1RecoveryKey,
        newPassword: 'UpdatedPassword999!',
      },
    });
    expect(rec.status).toBe(200);

    const oldSessCheck = await reqJson('/api/workspace', { token: p1Token });
    expect(oldSessCheck.status).toBe(401);

    const relogin = await reqJson('/api/auth/login', {
      method: 'POST',
      body: { identifier: 'rival_one', password: 'UpdatedPassword999!' },
    });
    expect(relogin.status).toBe(200);
    p1Token = String(relogin.data.token);
  });

  it('restores standalone PWA session via HttpOnly cookie, enforces CSRF guard, and revokes on logout', async () => {
    const login = await reqJson('/api/auth/login', {
      method: 'POST',
      body: { identifier: 'rival_two', password: 'StrongPassword456!' },
    });
    expect(login.status).toBe(200);
    const cookiePair = login.setCookie.split(';')[0];
    expect(cookiePair).toContain('rival2027_session=');

    const sess = await reqJson('/api/auth/session', { cookie: cookiePair });
    expect(sess.status).toBe(200);
    expect(sess.data.authenticated).toBe(true);
    expect(typeof sess.data.token).toBe('string');

    // Cookie-authenticated mutation without X-Requested-With or same-host Origin must fail 403
    const csrfBlocked = await reqJson('/api/profile', {
      method: 'PATCH',
      cookie: cookiePair,
      body: { bio: 'Cross-site forgery attempt' },
    });
    expect(csrfBlocked.status).toBe(403);

    // Cookie-authenticated mutation WITH X-Requested-With succeeds
    const csrfAllowed = await reqJson('/api/profile', {
      method: 'PATCH',
      cookie: cookiePair,
      headers: { 'X-Requested-With': 'RIVAL2027-PWA' },
      body: { bio: 'Legit standalone PWA update' },
    });
    expect(csrfAllowed.status).toBe(200);

    // Logout clears cookie & revokes session
    const logoutRes = await reqJson('/api/auth/logout', {
      method: 'POST',
      cookie: cookiePair,
      headers: { 'X-Requested-With': 'RIVAL2027-PWA' },
    });
    expect(logoutRes.status).toBe(200);

    const afterLogout = await reqJson('/api/auth/session', { cookie: cookiePair });
    expect(afterLogout.data.authenticated).toBe(false);
  });

  it('deduplicates offline idempotencyKey replays and triggers leaderboard #1 overtake alerts', async () => {
    // Replay Rival #1's existing idempotencyKey -> idempotent 200 without duplicating ledger
    const replay = await reqJson('/api/incomes', {
      method: 'POST',
      token: p1Token,
      body: {
        competitionId: compId,
        categorySlug: 'freelancing',
        categoryName: 'Freelancing',
        sourceNature: 'eligible_earned',
        sourceName: 'US Client API Sprint',
        currency: 'USD',
        grossAmountMajor: '500',
        directExpenseMajor: '50',
        exchangeRateMajor: '1600',
        dateReceived: '2027-01-12',
        paymentReference: 'INV-2027-001',
        isRealized: true,
        idempotencyKey: 'idem-001',
      },
    });
    expect(replay.status).toBe(200);
    expect(replay.data.deduplicated).toBe(true);
    expect((replay.data.income as { id: string }).id).toBe(p1IncomeId);

    // Rival #2 logs higher earnings (₦1,000,000) to overtake #1 -> triggers leaderboard alert for Rival #1
    const overtake = await reqJson('/api/incomes', {
      method: 'POST',
      token: p2Token,
      body: {
        competitionId: compId,
        categorySlug: 'freelancing',
        categoryName: 'Freelancing',
        sourceNature: 'eligible_earned',
        sourceName: 'Enterprise Retainer',
        currency: 'NGN',
        grossAmountMajor: '1000000',
        directExpenseMajor: '0',
        dateReceived: '2027-01-15',
        paymentReference: 'INV-P2-100',
        isRealized: true,
        idempotencyKey: 'idem-p2-001',
      },
    });
    expect(overtake.status).toBe(201);

    const ws1After = await reqJson('/api/workspace', { token: p1Token });
    const notifs = ws1After.data.notifications as Array<{ type: string; title: string }>;
    expect(notifs.some((n) => n.type === 'leaderboard')).toBe(true);
  });

  it('manages Web Push VAPID keys, device subscriptions, lock-screen redaction, and cron security', async () => {
    const vapid = await reqJson('/api/push/vapid-public-key', { token: p1Token });
    expect(vapid.status).toBe(200);
    expect(String(vapid.data.publicKey).length).toBeGreaterThan(20);

    const endpoint = 'https://fcm.googleapis.com/fcm/send/fake-device-endpoint-001';
    const sub1 = await reqJson('/api/push/subscribe', {
      method: 'POST',
      token: p1Token,
      body: {
        subscription: {
          endpoint,
          expirationTime: null,
          keys: { p256dh: 'BTestKeyP256dhValue12345', auth: 'AuthSecretValue123' },
        },
        deviceLabel: 'Pixel 8 Chrome',
        platform: 'android',
      },
    });
    expect(sub1.status).toBe(201);
    expect(sub1.data.count).toBe(1);

    // Re-subscribing same endpoint updates existing record cleanly (no duplicate)
    const subDup = await reqJson('/api/push/subscribe', {
      method: 'POST',
      token: p1Token,
      body: {
        subscription: {
          endpoint,
          expirationTime: null,
          keys: { p256dh: 'BTestKeyP256dhValue12345', auth: 'AuthSecretValue123' },
        },
        deviceLabel: 'Pixel 8 Chrome Updated',
        platform: 'android',
      },
    });
    expect(subDup.status).toBe(201);
    expect(subDup.data.count).toBe(1);

    const status = await reqJson('/api/push/status', { token: p1Token });
    expect(status.status).toBe(200);
    expect((status.data.deviceSubscriptions as unknown[]).length).toBe(1);

    const unsub = await reqJson('/api/push/subscribe', {
      method: 'DELETE',
      token: p1Token,
      body: { endpoint },
    });
    expect(unsub.status).toBe(200);
    expect(unsub.data.count).toBe(0);

    // Lock-screen financial redaction helper test
    const sampleNotif = {
      id: 'n1',
      competitionId: compId,
      userId: 'u1',
      type: 'milestone' as const,
      title: 'Milestone: ₦500,000 reached',
      body: 'Logged $1,250.50 net profit today.',
      dedupeKey: 'k1',
      isRead: false,
      actionTab: 'income',
      createdAt: new Date().toISOString(),
    };
    const redacted = formatPushPayloadForLockScreen(sampleNotif, true);
    expect(redacted.title).toBe('Milestone: [Amount Hidden] reached');
    expect(redacted.body).toBe('Logged [Amount Hidden] net profit today.');
    const unredacted = formatPushPayloadForLockScreen(sampleNotif, false);
    expect(unredacted.title).toContain('₦500,000');

    // Cron reminders endpoint obeys CRON_SECRET when configured
    process.env.CRON_SECRET = 'test-cron-secret';
    const unauthCron = await reqJson('/api/cron/reminders');
    expect(unauthCron.status).toBe(401);
    const authCron = await reqJson('/api/cron/reminders', {
      headers: { Authorization: 'Bearer test-cron-secret' },
    });
    expect(authCron.status).toBe(200);
    expect(authCron.data.ok).toBe(true);
    delete process.env.CRON_SECRET;
  });
});
