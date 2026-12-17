import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { newDb } from 'pg-mem';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import handler from '../api/index.ts';
import { createApiApp } from '../src/server/app.ts';
import { getSessionSecret } from '../src/server/auth.ts';
import { formatPushPayloadForLockScreen } from '../src/server/push.ts';
import { PersistentStore, type SqlPoolLike } from '../src/server/store.ts';
import {
  buildIncomesCsv,
  computeStandings,
  convertToNgnMinor,
  get2027Weeks,
  getWeekForDate,
  majorToMinor,
  rateToMicros,
} from '../src/shared/finance.ts';

async function startTestServer(store: PersistentStore) {
  const app = createApiApp(store);
  const server = http.createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address() as { port: number };
  return {
    server,
    baseUrl: `http://127.0.0.1:${addr.port}`,
  };
}

async function reqJson(
  baseUrl: string,
  route: string,
  opts: {
    method?: string;
    token?: string;
    cookie?: string;
    headers?: Record<string, string>;
    body?: unknown;
  } = {}
) {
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
}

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

  it('performs exact integer minor-unit math, FX conversion, and CSV escaping without float drift', () => {
    expect(majorToMinor('1500.50')).toBe(150050);
    expect(majorToMinor('0.10') + majorToMinor('0.20')).toBe(30);
    const usdMinor = majorToMinor('250');
    const rateMicros = rateToMicros('1620.00');
    const ngnMinor = convertToNgnMinor(usdMinor, rateMicros);
    expect(ngnMinor).toBe(40_500_000); // ₦405,000.00

    const csv = buildIncomesCsv(
      [
        {
          id: 'inc-1',
          competitionId: 'c1',
          userId: 'u1',
          categorySlug: 'freelancing',
          categoryName: 'Freelancing',
          sourceNature: 'eligible_earned',
          sourceName: '=SUM(A1:A2)',
          description: 'Sensitive',
          isSensitiveDescription: false,
          currency: 'NGN',
          grossAmountMinor: 100000,
          directExpenseMinor: 0,
          netAmountMinor: 100000,
          exchangeRateMicros: 1_000_000,
          conversionDate: '2027-01-05',
          grossNgnMinor: 100000,
          directExpenseNgnMinor: 0,
          netNgnMinor: 100000,
          dateReceived: '2027-01-05',
          weekNumber: 1,
          paymentReference: 'REF-1',
          isRealized: true,
          isEligible: true,
          eligibilityReason: 'Eligible',
          acknowledgedByUserId: null,
          acknowledgedAt: null,
          acknowledgmentNote: '',
          isDeleted: false,
          createdAt: '2027-01-05T10:00:00Z',
          updatedAt: '2027-01-05T10:00:00Z',
        },
      ],
      {
        u1: {
          id: 'u1',
          email: 'u1@example.com',
          username: 'u1',
          displayName: 'User One',
          avatarUrl: '',
          timezone: 'Africa/Lagos',
          preferredCurrency: 'NGN',
          bio: '',
          notificationPrefs: {
            sundayReminder: true,
            sundayReminderHourLagos: 19,
            deadlineAlerts: true,
            partnerReviewAlerts: true,
            milestoneAlerts: true,
            hideAmountsOnLockScreen: true,
          },
          createdAt: '2027-01-01T00:00:00Z',
          updatedAt: '2027-01-01T00:00:00Z',
        },
      }
    );
    expect(csv).toContain("\"'=SUM(A1:A2)\"");
    expect(csv).toContain('Partner Acknowledged');
  });
});

describe('PostgreSQL Persistence & Production Fail-Fast Guards', () => {
  it('persists full competition state in PostgreSQL (pg-mem), rolls back errors, and restores across cold starts', async () => {
    const db = newDb({ noAstCoverageCheck: true });
    const pgAdapter = db.adapters.createPg();
    const pool = new pgAdapter.Pool() as unknown as SqlPoolLike;

    const storeA = new PersistentStore({ pool });
    await storeA.init();
    expect(storeA.isPostgres()).toBe(true);

    const { server, baseUrl } = await startTestServer(storeA);
    try {
      const reg1 = await reqJson(baseUrl, '/api/auth/register', {
        method: 'POST',
        body: {
          email: 'pg1@example.com',
          username: 'pg_rival_1',
          displayName: 'Adaeze Obi',
          password: 'PgStrongPassword1!',
          competitionName: 'PG 2027 Arena',
        },
      });
      expect(reg1.status).toBe(201);
      const token1 = String(reg1.data.token);
      const compId = String(reg1.data.competitionId);

      const ws1 = await reqJson(baseUrl, '/api/workspace', { token: token1 });
      const inviteToken = String((ws1.data.competition as { inviteToken: string }).inviteToken);

      const reg2 = await reqJson(baseUrl, '/api/auth/register', {
        method: 'POST',
        body: {
          email: 'pg2@example.com',
          username: 'pg_rival_2',
          displayName: 'Kemi Lawal',
          password: 'PgStrongPassword2!',
          inviteToken,
        },
      });
      expect(reg2.status).toBe(201);
      const token2 = String(reg2.data.token);

      const incRes = await reqJson(baseUrl, '/api/incomes', {
        method: 'POST',
        token: token1,
        body: {
          competitionId: compId,
          categorySlug: 'consulting',
          categoryName: 'Consulting',
          sourceNature: 'eligible_earned',
          sourceName: 'Architecture Audit',
          description: 'Confidential client invoice #42',
          isSensitiveDescription: true,
          currency: 'NGN',
          grossAmountMajor: '450000',
          directExpenseMajor: '25000',
          dateReceived: '2027-02-01',
          paymentReference: 'PG-REF-42',
          isRealized: true,
        },
      });
      expect(incRes.status).toBe(201);
      const incId = String((incRes.data.income as { id: string }).id);

      // Partner acknowledges the entry
      const ackRes = await reqJson(baseUrl, `/api/incomes/${incId}/acknowledge`, {
        method: 'POST',
        token: token2,
        body: { note: 'Reviewed and confirmed!' },
      });
      expect(ackRes.status).toBe(200);
      expect((ackRes.data.income as { acknowledgmentNote: string }).acknowledgmentNote).toBe(
        'Reviewed and confirmed!'
      );

      // Transaction rollback verification
      await expect(
        storeA.mutate((draft) => {
          draft.users[0]!.displayName = 'SHOULD ROLLBACK';
          throw new Error('Simulated transaction abort');
        })
      ).rejects.toThrow('Simulated transaction abort');

      // Simulated serverless cold start: new PersistentStore instance connected to same PostgreSQL database
      const storeB = new PersistentStore({ pool });
      await storeB.init();
      const coldState = storeB.getState();
      expect(coldState.users).toHaveLength(2);
      expect(coldState.users[0]!.displayName).toBe('Adaeze Obi');
      expect(coldState.incomes).toHaveLength(1);
      expect(coldState.incomes[0]!.netNgnMinor).toBe(42_500_000);
      expect(coldState.incomes[0]!.acknowledgedByUserId).toBe(coldState.users[1]!.id);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('enforces production env guards (DATABASE_URL, SESSION_SECRET, CRON_SECRET) and clean Vercel 500 JSON', async () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevDbUrl = process.env.DATABASE_URL;
    const prevSecret = process.env.SESSION_SECRET;

    try {
      process.env.NODE_ENV = 'production';
      delete process.env.DATABASE_URL;
      delete process.env.SESSION_SECRET;

      expect(() => new PersistentStore()).toThrow(/DATABASE_URL/i);
      expect(() => getSessionSecret()).toThrow(/SESSION_SECRET/i);

      process.env.SESSION_SECRET = 'short-secret';
      expect(() => getSessionSecret()).toThrow(/32 characters/i);

      // Vercel serverless handler should return JSON 500 instead of crashing uncaught when env vars missing
      let statusCode = 200;
      const headers: Record<string, string> = {};
      let bodyText = '';
      const mockReq = { url: '/api/health', method: 'GET', headers: {} } as http.IncomingMessage;
      const mockRes = {
        get statusCode() {
          return statusCode;
        },
        set statusCode(val: number) {
          statusCode = val;
        },
        setHeader(k: string, v: string) {
          headers[k] = v;
        },
        end(chunk?: string) {
          bodyText = String(chunk || '');
        },
      } as unknown as http.ServerResponse;

      await handler(mockReq, mockRes);
      expect(statusCode).toBe(500);
      expect(headers['Content-Type']).toBe('application/json');
      expect(JSON.parse(bodyText).error).toMatch(/DATABASE_URL/i);
    } finally {
      if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = prevNodeEnv;
      if (prevDbUrl === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = prevDbUrl;
      if (prevSecret === undefined) delete process.env.SESSION_SECRET;
      else process.env.SESSION_SECRET = prevSecret;
    }
  });
});

describe('RIVAL 2027 End-to-End API, Security & Streamlined Feature Integration', () => {
  let tempDir: string;
  let store: PersistentStore;
  let server: http.Server;
  let baseUrl: string;

  let p1Token = '';
  let p1RecoveryKey = '';
  let p2Token = '';
  let inviteToken = '';
  let compId = '';
  let p1IncomeId = '';
  let goalId = '';
  let commitmentId = '';

  beforeAll(async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rival2027-test-'));
    store = new PersistentStore(tempDir);
    await store.init();
    const started = await startTestServer(store);
    server = started.server;
    baseUrl = started.baseUrl;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('blocks unauthenticated access and transitions public-status after arena initialization', async () => {
    const res = await reqJson(baseUrl, '/api/workspace');
    expect(res.status).toBe(401);

    const beforeStatus = await reqJson(baseUrl, '/api/auth/public-status');
    expect(beforeStatus.status).toBe(200);
    expect(beforeStatus.data.initialized).toBe(false);
    expect(beforeStatus.data.registrationOpen).toBe(true);
    expect(beforeStatus.headers.get('x-robots-tag')).toContain('noindex');

    const health = await reqJson(baseUrl, '/api/health');
    expect(health.status).toBe(200);
    expect(health.data.ok).toBe(true);
    expect(health.data.initialized).toBe(false);
    expect(health.data.participantCount).toBeUndefined();
  });

  it('registers Rival #1, locks uninvited registration, allows Rival #2 only, and blocks #3', async () => {
    const r1 = await reqJson(baseUrl, '/api/auth/register', {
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

    const afterStatus = await reqJson(baseUrl, '/api/auth/public-status');
    expect(afterStatus.status).toBe(200);
    expect(afterStatus.data.initialized).toBe(true);
    expect(afterStatus.data.registrationOpen).toBe(false);
    expect(afterStatus.data.inviteRequired).toBe(true);

    const uninvited = await reqJson(baseUrl, '/api/auth/register', {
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

    const ws1 = await reqJson(baseUrl, '/api/workspace', { token: p1Token });
    expect(ws1.status).toBe(200);
    inviteToken = String((ws1.data.competition as { inviteToken: string }).inviteToken);

    const r2 = await reqJson(baseUrl, '/api/auth/register', {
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

    const r3 = await reqJson(baseUrl, '/api/auth/register', {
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

  it('tracks FX income, enforces isolation & acknowledgment rules, redacts private notes, and rejects query tokens', async () => {
    const inc = await reqJson(baseUrl, '/api/incomes', {
      method: 'POST',
      token: p1Token,
      body: {
        competitionId: compId,
        categorySlug: 'freelancing',
        categoryName: 'Freelancing',
        sourceNature: 'eligible_earned',
        sourceName: 'US Client API Sprint',
        description: 'Top-secret client billing breakdown',
        isSensitiveDescription: true,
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
    expect(created.netNgnMinor).toBe(72_000_000);
    expect(created.weekNumber).toBe(2);
    expect(created.isEligible).toBe(true);

    // Duplicate reference blocked
    const dup = await reqJson(baseUrl, '/api/incomes', {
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

    // Rival #2 cannot edit Rival #1's income
    const tamper = await reqJson(baseUrl, `/api/incomes/${p1IncomeId}`, {
      method: 'PATCH',
      token: p2Token,
      body: { grossAmountMajor: '1' },
    });
    expect(tamper.status).toBe(403);

    // Numeric bounds check on PATCH
    const badPatch = await reqJson(baseUrl, `/api/incomes/${p1IncomeId}`, {
      method: 'PATCH',
      token: p1Token,
      body: { grossAmountMajor: '0' },
    });
    expect(badPatch.status).toBe(400);

    // Owner cannot self-acknowledge
    const selfAck = await reqJson(baseUrl, `/api/incomes/${p1IncomeId}/acknowledge`, {
      method: 'POST',
      token: p1Token,
      body: { note: 'Self ack' },
    });
    expect(selfAck.status).toBe(403);

    // Rival #2 acknowledges Rival #1's entry
    const partnerAck = await reqJson(baseUrl, `/api/incomes/${p1IncomeId}/acknowledge`, {
      method: 'POST',
      token: p2Token,
      body: { note: 'Great sprint delivery!' },
    });
    expect(partnerAck.status).toBe(200);
    expect((partnerAck.data.income as { acknowledgmentNote: string }).acknowledgmentNote).toBe(
      'Great sprint delivery!'
    );

    // Query-string tokens must never authenticate API/export routes
    const queryExport = await reqJson(
      baseUrl,
      `/api/export/csv?competitionId=${compId}&token=${encodeURIComponent(p2Token)}`
    );
    expect(queryExport.status).toBe(401);

    // Partner export redacts owner's sensitive description & paymentReference
    const csvPartner = await reqJson(baseUrl, `/api/export/csv?competitionId=${compId}`, {
      token: p2Token,
    });
    expect(csvPartner.status).toBe(200);
    expect(csvPartner.raw).toContain('US Client API Sprint');
    expect(csvPartner.raw).not.toContain('Top-secret client billing breakdown');
    expect(csvPartner.raw).not.toContain('INV-2027-001');

    const jsonPartner = await reqJson(baseUrl, `/api/export/json?competitionId=${compId}`, {
      token: p2Token,
    });
    expect(jsonPartner.status).toBe(200);
    expect(jsonPartner.raw).not.toContain('Top-secret client billing breakdown');
    expect(jsonPartner.raw).not.toContain('INV-2027-001');

    // Invalid avatar URL rejected
    const badAvatar = await reqJson(baseUrl, '/api/profile', {
      method: 'PATCH',
      token: p1Token,
      body: { avatarUrl: 'https://evil.example/tracker.png' },
    });
    expect(badAvatar.status).toBe(400);
  });

  it('validates custom categories, auto-calculated goals, and 8-question Sunday accountability reviews', async () => {
    const cat = await reqJson(baseUrl, '/api/categories', {
      method: 'POST',
      token: p1Token,
      body: { competitionId: compId, name: 'Digital Templates' },
    });
    expect(cat.status).toBe(201);
    expect((cat.data.category as { slug: string }).slug).toBe('digital_templates');

    const goal = await reqJson(baseUrl, '/api/goals', {
      method: 'POST',
      token: p1Token,
      body: {
        competitionId: compId,
        type: 'annual_income',
        title: '2027 Annual Net Target',
        description: 'Measured strictly from eligible earnings',
        targetAmountMajor: '5000000',
        deadline: '2027-12-31',
        isShared: false,
      },
    });
    expect(goal.status).toBe(201);
    goalId = String((goal.data.goal as { id: string }).id);

    const review = await reqJson(baseUrl, '/api/reviews', {
      method: 'POST',
      token: p1Token,
      body: {
        competitionId: compId,
        weekNumber: 2,
        q1EarnedSummary: 'Closed US API sprint for $450 net.',
        q2IncomeDrivers: 'Direct outbound outreach + repeatable SaaS template.',
        q3WhatWorked: 'Daily 90-minute morning shipping blocks.',
        q4Challenges: 'Delayed client feedback on Thursday.',
        q5Improvements: 'Confirm scope checklists before starting dev.',
        q6NextWeekTargetMajor: '250000',
        q7NextWeekActions: 'Pitch 5 retainer leads\nShip portfolio refresh',
        q8PartnerSupport: 'Check in Wednesday evening on proposal count.',
      },
    });
    expect(review.status).toBe(201);
    expect((review.data.review as { recordedNetNgnMinor: number }).recordedNetNgnMinor).toBe(
      72_000_000
    );

    const ws2 = await reqJson(baseUrl, '/api/workspace', { token: p2Token });
    const notifs2 = ws2.data.notifications as Array<{ type: string }>;
    expect(notifs2.some((n) => n.type === 'partner_review')).toBe(true);

    const commits = ws2.data.commitments as Array<{ id: string }>;
    expect(commits.length).toBeGreaterThanOrEqual(2);
    commitmentId = commits[0]!.id;

    // Owner toggles completion; partner acknowledges commitment
    const toggle = await reqJson(baseUrl, `/api/commitments/${commitmentId}/toggle`, {
      method: 'POST',
      token: p1Token,
    });
    expect(toggle.status).toBe(200);
    expect((toggle.data.commitment as { isCompleted: boolean }).isCompleted).toBe(true);

    const ackCommit = await reqJson(baseUrl, `/api/commitments/${commitmentId}/acknowledge`, {
      method: 'POST',
      token: p2Token,
    });
    expect(ackCommit.status).toBe(200);
    expect(
      (ackCommit.data.commitment as { acknowledgedByPartnerId: string }).acknowledgedByPartnerId
    ).toBeTruthy();

    // Standings check confirms Rival #1 total and week count
    const ws1 = await reqJson(baseUrl, '/api/workspace', { token: p1Token });
    const { standings } = computeStandings({
      participants: ws1.data.participants as Parameters<typeof computeStandings>[0]['participants'],
      incomes: ws1.data.incomes as Parameters<typeof computeStandings>[0]['incomes'],
      reviews: ws1.data.reviews as Parameters<typeof computeStandings>[0]['reviews'],
      agreement: ws1.data.agreement as Parameters<typeof computeStandings>[0]['agreement'],
    });
    expect(standings[0]?.eligibleNetNgnMinor).toBe(72_000_000);
    expect(goalId.length).toBeGreaterThan(0);
  });

  it('requires dual acceptance for competition agreement amendments and supports recovery key reset', async () => {
    const prop = await reqJson(baseUrl, '/api/agreement/propose', {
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
        weeklyDeadlineSundayHour: 22,
        tieBreaker: 'acknowledged_first',
        winnerReward: 'Trophy',
      },
    });
    expect(prop.status).toBe(200);
    expect((prop.data.agreement as { status: string }).status).toBe('pending_amendment');

    const acc = await reqJson(baseUrl, '/api/agreement/accept', {
      method: 'POST',
      token: p2Token,
      body: { competitionId: compId },
    });
    expect(acc.status).toBe(200);
    expect((acc.data.agreement as { activeVersion: number; status: string }).activeVersion).toBe(2);
    expect((acc.data.agreement as { status: string }).status).toBe('active');

    const rec = await reqJson(baseUrl, '/api/auth/recover-password', {
      method: 'POST',
      body: {
        email: 'rival1@example.com',
        recoveryKey: p1RecoveryKey,
        newPassword: 'UpdatedPassword999!',
      },
    });
    expect(rec.status).toBe(200);

    const oldSessCheck = await reqJson(baseUrl, '/api/workspace', { token: p1Token });
    expect(oldSessCheck.status).toBe(401);

    const relogin = await reqJson(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { identifier: 'rival_one', password: 'UpdatedPassword999!' },
    });
    expect(relogin.status).toBe(200);
    p1Token = String(relogin.data.token);
  });

  it('restores standalone PWA session via HttpOnly cookie, enforces CSRF guard, and revokes on logout', async () => {
    const login = await reqJson(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { identifier: 'rival_two', password: 'StrongPassword456!' },
    });
    expect(login.status).toBe(200);
    const cookiePair = login.setCookie.split(';')[0]!;
    expect(cookiePair).toContain('rival2027_session=');

    const sess = await reqJson(baseUrl, '/api/auth/session', { cookie: cookiePair });
    expect(sess.status).toBe(200);
    expect(sess.data.authenticated).toBe(true);
    expect(typeof sess.data.token).toBe('string');

    const csrfBlocked = await reqJson(baseUrl, '/api/profile', {
      method: 'PATCH',
      cookie: cookiePair,
      body: { bio: 'Cross-site forgery attempt' },
    });
    expect(csrfBlocked.status).toBe(403);

    const csrfAllowed = await reqJson(baseUrl, '/api/profile', {
      method: 'PATCH',
      cookie: cookiePair,
      headers: { 'X-Requested-With': 'RIVAL2027-PWA' },
      body: { bio: 'Legit standalone PWA update' },
    });
    expect(csrfAllowed.status).toBe(200);

    const logoutRes = await reqJson(baseUrl, '/api/auth/logout', {
      method: 'POST',
      cookie: cookiePair,
      headers: { 'X-Requested-With': 'RIVAL2027-PWA' },
    });
    expect(logoutRes.status).toBe(200);

    const afterLogout = await reqJson(baseUrl, '/api/auth/session', { cookie: cookiePair });
    expect(afterLogout.data.authenticated).toBe(false);
  });

  it('deduplicates offline idempotencyKey replays and triggers leaderboard #1 overtake alerts', async () => {
    const replay = await reqJson(baseUrl, '/api/incomes', {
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

    const overtake = await reqJson(baseUrl, '/api/incomes', {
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

    const ws1After = await reqJson(baseUrl, '/api/workspace', { token: p1Token });
    const notifs = ws1After.data.notifications as Array<{ type: string }>;
    expect(notifs.some((n) => n.type === 'leaderboard')).toBe(true);
  });

  it('manages Web Push VAPID keys, device subscriptions, lock-screen redaction, cron security, and returns 404 for removed routes', async () => {
    const vapid = await reqJson(baseUrl, '/api/push/vapid-public-key', { token: p1Token });
    expect(vapid.status).toBe(200);
    expect(String(vapid.data.publicKey).length).toBeGreaterThan(20);

    const endpoint = 'https://fcm.googleapis.com/fcm/send/fake-device-endpoint-001';
    const sub1 = await reqJson(baseUrl, '/api/push/subscribe', {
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

    const subDup = await reqJson(baseUrl, '/api/push/subscribe', {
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

    const status = await reqJson(baseUrl, '/api/push/status', { token: p1Token });
    expect(status.status).toBe(200);
    expect((status.data.deviceSubscriptions as unknown[]).length).toBe(1);

    const unsub = await reqJson(baseUrl, '/api/push/subscribe', {
      method: 'DELETE',
      token: p1Token,
      body: { endpoint },
    });
    expect(unsub.status).toBe(200);
    expect(unsub.data.count).toBe(0);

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

    process.env.CRON_SECRET = 'test-cron-secret';
    const unauthCron = await reqJson(baseUrl, '/api/cron/reminders');
    expect(unauthCron.status).toBe(401);
    const authCron = await reqJson(baseUrl, '/api/cron/reminders', {
      headers: { Authorization: 'Bearer test-cron-secret' },
    });
    expect(authCron.status).toBe(200);
    expect(authCron.data.ok).toBe(true);
    delete process.env.CRON_SECRET;

    // Removed feature routes must all return 404 JSON
    const removedRoutes = [
      { route: '/api/quests', method: 'POST' },
      { route: '/api/streams', method: 'POST' },
      { route: '/api/opportunities', method: 'POST' },
      { route: '/api/achievements', method: 'GET' },
      { route: '/api/comments', method: 'POST' },
      { route: '/api/activities/1/react', method: 'POST' },
      { route: '/api/goals/1/contribute', method: 'POST' },
      { route: `/api/incomes/${p1IncomeId}/evidence`, method: 'POST' },
      { route: `/api/incomes/${p1IncomeId}/verification`, method: 'POST' },
    ];
    for (const r of removedRoutes) {
      const removedRes = await reqJson(baseUrl, r.route, { method: r.method, token: p1Token });
      expect(removedRes.status).toBe(404);
      expect(removedRes.data.error).toBe('API endpoint not found.');
    }
  });
});
