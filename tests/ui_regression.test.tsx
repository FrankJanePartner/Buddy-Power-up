import http from 'node:http';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { newDb } from 'pg-mem';
import { describe, expect, it, vi } from 'vitest';

vi.mock('virtual:pwa-register', () => ({
  registerSW: () => async () => {},
}));

import App from '../src/App.tsx';
import { AuthScreen } from '../src/components/AuthScreen.tsx';
import { DashboardView } from '../src/components/DashboardView.tsx';
import { AppErrorBoundary } from '../src/components/ErrorBoundary.tsx';
import { GoalsView } from '../src/components/GoalsView.tsx';
import { IncomeView } from '../src/components/IncomeView.tsx';
import { LeaderboardView } from '../src/components/LeaderboardView.tsx';
import { SettingsView } from '../src/components/SettingsView.tsx';
import { WeeklyReviewsView } from '../src/components/WeeklyReviewsView.tsx';
import { ApiError, api, setAuthToken } from '../src/lib/api.ts';
import { createApiApp } from '../src/server/app.ts';
import { hashSecret } from '../src/server/auth.ts';
import { PersistentStore, type SqlPoolLike } from '../src/server/store.ts';
import { DEFAULT_EXCHANGE_RATE_MICROS, normalizeWorkspacePayload } from '../src/shared/finance.ts';
import type { WorkspacePayload } from '../src/shared/types.ts';

function buildMinimalRawPayload(overrides: Record<string, unknown> = {}) {
  return {
    currentUser: {
      id: 'usr-1',
      email: 'solo@example.com',
      username: 'solo_rival',
      displayName: 'Tunde Bello',
      avatarUrl: '',
      timezone: 'Africa/Lagos',
      preferredCurrency: 'NGN',
      bio: '',
      notificationPrefs: {},
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    },
    competition: {
      id: 'cmp-1',
      name: 'RIVAL 2027 · Solo Launch',
      year: 2027,
      tagline: 'Two friends. 52 weeks. One mission.',
      timezone: 'Africa/Lagos',
      baseCurrency: 'NGN',
      startsAt: '2027-01-01T00:00:00+01:00',
      endsAt: '2027-12-31T23:59:59+01:00',
      status: 'preparation',
      maxParticipants: 2,
      inviteToken: 'invite-token-123',
      inviteCreatedAt: '2026-12-01T00:00:00.000Z',
      createdByUserId: 'usr-1',
      createdAt: '2026-12-01T00:00:00.000Z',
    },
    participants: [
      {
        id: 'part-1',
        competitionId: 'cmp-1',
        userId: 'usr-1',
        slot: 1,
        accentColor: '#FF6B1A',
        joinedAt: '2026-12-01T00:00:00.000Z',
        user: {
          id: 'usr-1',
          email: 'solo@example.com',
          username: 'solo_rival',
          displayName: 'Tunde Bello',
          avatarUrl: '',
          timezone: 'Africa/Lagos',
          preferredCurrency: 'NGN',
          bio: '',
          notificationPrefs: {},
          createdAt: '2026-12-01T00:00:00.000Z',
          updatedAt: '2026-12-01T00:00:00.000Z',
        },
      },
    ],
    agreement: {
      id: 'agr-1',
      competitionId: 'cmp-1',
      activeVersion: 1,
      annualTargetMinor: 1_000_000_000,
      monthlyTargetMinor: 85_000_000,
      weeklyTargetMinor: 20_000_000,
      tieBreaker: 'verified_first',
      acceptedByUserIds: undefined,
      eligibleCategories: undefined,
      status: 'draft',
    },
    // Intentionally omit arrays to simulate partial/legacy API responses
    agreementVersions: undefined,
    categories: undefined,
    incomes: undefined,
    goals: undefined,
    reviews: undefined,
    commitments: undefined,
    notifications: undefined,
    auditLogs: undefined,
    passkeys: undefined,
    ...overrides,
  };
}

function buildPopulatedWorkspace(): WorkspacePayload {
  const base = normalizeWorkspacePayload(buildMinimalRawPayload());
  return {
    ...base,
    participants: [
      ...base.participants,
      {
        id: 'part-2',
        competitionId: 'cmp-1',
        userId: 'usr-2',
        slot: 2,
        accentColor: '#E2E8F0',
        joinedAt: '2026-12-02T00:00:00.000Z',
        user: {
          ...base.currentUser,
          id: 'usr-2',
          email: 'partner@example.com',
          username: 'rival_two',
          displayName: 'Amaka Nwosu',
        },
      },
    ],
    agreement: {
      ...base.agreement,
      status: 'pending_amendment',
      acceptedByUserIds: ['usr-1', 'usr-2'],
      pendingAmendment: {
        proposedByUserId: 'usr-2',
        proposedAt: '2026-12-10T00:00:00.000Z',
        summary: 'Raise weekly goal to ₦250k',
        annualTargetMinor: 1_200_000_000,
        monthlyTargetMinor: 100_000_000,
        weeklyTargetMinor: 25_000_000,
        eligibleCategories: ['freelancing'],
        countSalary: false,
        countBusinessProfits: true,
        countInvestmentReturns: true,
        countGifts: false,
        weeklyDeadlineSundayHour: 22,
        tieBreaker: 'most_weeks_won',
        winnerReward: 'Weekend getaway dinner',
        acceptedByUserIds: ['usr-2'],
      },
    },
    categories: [
      {
        id: 'cat-1',
        competitionId: 'cmp-1',
        name: 'Freelancing',
        slug: 'freelancing',
        isDefault: true,
        createdByUserId: null,
      },
    ],
    incomes: [
      {
        id: 'inc-1',
        competitionId: 'cmp-1',
        userId: 'usr-1',
        categorySlug: 'freelancing',
        categoryName: 'Freelancing',
        sourceNature: 'eligible_earned',
        sourceName: 'Advisory Sprint',
        description: 'Architecture deliverable',
        isSensitiveDescription: false,
        currency: 'NGN',
        grossAmountMinor: 50_000_000,
        directExpenseMinor: 5_000_000,
        netAmountMinor: 45_000_000,
        exchangeRateMicros: 1_000_000,
        conversionDate: '2027-01-05',
        grossNgnMinor: 50_000_000,
        directExpenseNgnMinor: 5_000_000,
        netNgnMinor: 45_000_000,
        dateReceived: '2027-01-05',
        weekNumber: 1,
        paymentReference: 'INV-01',
        isRealized: true,
        isEligible: true,
        eligibilityReason: 'Eligible',
        acknowledgedByUserId: 'usr-2',
        acknowledgedAt: '2027-01-06T00:00:00.000Z',
        acknowledgmentNote: 'Solid start!',
        isDeleted: false,
        createdAt: '2027-01-05T10:00:00.000Z',
        updatedAt: '2027-01-06T00:00:00.000Z',
      },
    ],
    goals: [
      {
        id: 'goal-1',
        competitionId: 'cmp-1',
        userId: 'usr-1',
        isShared: false,
        type: 'annual_income',
        title: 'Hit ₦10M Net',
        description: 'Core 2027 milestone',
        targetAmountMinor: 1_000_000_000,
        deadline: '2027-12-31',
        status: 'active',
        completedAt: null,
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
    ],
    reviews: [
      {
        id: 'rev-1',
        competitionId: 'cmp-1',
        userId: 'usr-1',
        weekNumber: 1,
        weekStart: '2027-01-01',
        weekEnd: '2027-01-10',
        answers: {
          q1EarnedSummary: '₦450,000',
          q2IncomeDrivers: 'Advisory sprint',
          q3WhatWorked: 'Morning outreach',
          q4Challenges: 'Slow replies',
          q5Improvements: 'Follow up faster',
          q6NextWeekTargetMinor: 20_000_000,
          q7NextWeekActions: 'Send 5 proposals',
          q8PartnerSupport: 'Friday check-in',
        },
        recordedNetNgnMinor: 45_000_000,
        recordedExpenseNgnMinor: 5_000_000,
        commitments: ['Send 5 proposals'],
        submittedAt: '2027-01-10T18:00:00.000Z',
        updatedAt: '2027-01-10T18:00:00.000Z',
      },
    ],
    commitments: [
      {
        id: 'com-1',
        competitionId: 'cmp-1',
        reviewId: 'rev-1',
        userId: 'usr-1',
        text: 'Send 5 proposals',
        isCompleted: false,
        acknowledgedByPartnerId: null,
        acknowledgedAt: null,
      },
    ],
    notifications: [
      {
        id: 'n-1',
        competitionId: 'cmp-1',
        userId: 'usr-1',
        type: 'sunday_session',
        title: 'Sunday Check-In Open',
        body: 'Log Week 1 reflections.',
        dedupeKey: 'k-1',
        isRead: false,
        actionTab: 'reviews',
        createdAt: '2027-01-10T08:00:00.000Z',
      },
    ],
    auditLogs: [
      {
        id: 'aud-1',
        competitionId: 'cmp-1',
        actorUserId: 'usr-1',
        action: 'INCOME_CREATED',
        entityType: 'income',
        entityId: 'inc-1',
        beforeJson: null,
        afterJson: '{}',
        createdAt: '2027-01-05T10:00:00.000Z',
      },
    ],
    exchangeRates: DEFAULT_EXCHANGE_RATE_MICROS,
    passkeys: [],
    pushSubscriptionCount: 0,
  };
}

describe('Regression & UI Crash Protection Tests', () => {
  it('normalizes partial/legacy payloads safely without throwing on missing arrays or verified_first tieBreaker', () => {
    const normalized = normalizeWorkspacePayload(buildMinimalRawPayload());
    expect(normalized.agreement.tieBreaker).toBe('acknowledged_first');
    expect(normalized.agreement.eligibleCategories.length).toBeGreaterThan(0);
    expect(normalized.agreement.acceptedByUserIds).toEqual([]);
    expect(normalized.notifications).toEqual([]);
    expect(normalized.incomes).toEqual([]);
    expect(normalized.goals).toEqual([]);
    expect(normalized.reviews).toEqual([]);
    expect(normalized.commitments).toEqual([]);
    expect(normalized.auditLogs).toEqual([]);
    expect(normalized.passkeys).toEqual([]);
    expect(normalized.currentUser.notificationPrefs.sundayReminder).toBe(true);

    expect(() => normalizeWorkspacePayload(null)).toThrow(/Incomplete workspace/i);
    expect(() => normalizeWorkspacePayload({ currentUser: {} })).toThrow(
      /missing required account/i
    );
  });

  it('migrates legacy PostgreSQL tables missing newer columns/tieBreaker values and self-heals missing agreement/categories on /api/workspace', async () => {
    const db = newDb({ noAstCoverageCheck: true });
    const pgAdapter = db.adapters.createPg();
    const pool = new pgAdapter.Pool() as unknown as SqlPoolLike;

    // Pre-create minimal legacy schema missing columns added in later revisions
    await pool.query(`
      CREATE TABLE users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        recovery_key_hash TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE TABLE profiles (
        user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        username TEXT NOT NULL UNIQUE,
        display_name TEXT NOT NULL,
        avatar_url TEXT NOT NULL DEFAULT '',
        timezone TEXT NOT NULL DEFAULT 'Africa/Lagos',
        preferred_currency TEXT NOT NULL DEFAULT 'NGN',
        bio TEXT NOT NULL DEFAULT '',
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE TABLE competitions (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        year INTEGER NOT NULL DEFAULT 2027,
        tagline TEXT NOT NULL DEFAULT '',
        timezone TEXT NOT NULL DEFAULT 'Africa/Lagos',
        base_currency TEXT NOT NULL DEFAULT 'NGN',
        starts_at TEXT NOT NULL,
        ends_at TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'preparation',
        max_participants INTEGER NOT NULL DEFAULT 2,
        invite_token TEXT NOT NULL UNIQUE,
        invite_created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        created_by_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE TABLE competition_participants (
        id TEXT PRIMARY KEY,
        competition_id TEXT NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        slot INTEGER NOT NULL CHECK (slot IN (1, 2)),
        accent_color TEXT NOT NULL,
        joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE TABLE competition_agreements (
        id TEXT PRIMARY KEY,
        competition_id TEXT NOT NULL UNIQUE REFERENCES competitions(id) ON DELETE CASCADE,
        active_version INTEGER NOT NULL DEFAULT 1,
        annual_target_minor BIGINT NOT NULL,
        monthly_target_minor BIGINT NOT NULL,
        weekly_target_minor BIGINT NOT NULL,
        eligible_categories JSONB NOT NULL DEFAULT '[]'::jsonb,
        count_salary BOOLEAN NOT NULL DEFAULT FALSE,
        count_business_profits BOOLEAN NOT NULL DEFAULT TRUE,
        count_investment_returns BOOLEAN NOT NULL DEFAULT TRUE,
        count_gifts BOOLEAN NOT NULL DEFAULT FALSE,
        weekly_deadline_sunday_hour INTEGER NOT NULL DEFAULT 22,
        scoring_metric TEXT NOT NULL DEFAULT 'net_eligible_ngn',
        tie_breaker TEXT NOT NULL DEFAULT 'verified_first',
        accepted_by_user_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
        status TEXT NOT NULL DEFAULT 'draft',
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE TABLE income_categories (
        id TEXT PRIMARY KEY,
        competition_id TEXT NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        slug TEXT NOT NULL,
        is_default BOOLEAN NOT NULL DEFAULT FALSE,
        created_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL
      );
      CREATE TABLE income_records (
        id TEXT PRIMARY KEY,
        competition_id TEXT NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        category_slug TEXT NOT NULL,
        category_name TEXT NOT NULL,
        source_nature TEXT NOT NULL,
        source_name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        currency TEXT NOT NULL DEFAULT 'NGN',
        gross_amount_minor BIGINT NOT NULL,
        direct_expense_minor BIGINT NOT NULL DEFAULT 0,
        net_amount_minor BIGINT NOT NULL,
        exchange_rate_micros BIGINT NOT NULL DEFAULT 1000000,
        conversion_date TEXT NOT NULL,
        gross_ngn_minor BIGINT NOT NULL,
        direct_expense_ngn_minor BIGINT NOT NULL DEFAULT 0,
        net_ngn_minor BIGINT NOT NULL,
        date_received TEXT NOT NULL,
        week_number INTEGER,
        payment_reference TEXT NOT NULL DEFAULT '',
        is_realized BOOLEAN NOT NULL DEFAULT TRUE,
        is_eligible BOOLEAN NOT NULL DEFAULT TRUE,
        eligibility_reason TEXT NOT NULL DEFAULT '',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE TABLE weekly_reviews (
        id TEXT PRIMARY KEY,
        competition_id TEXT NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        week_number INTEGER NOT NULL,
        week_start TEXT NOT NULL,
        week_end TEXT NOT NULL,
        answers JSONB NOT NULL,
        recorded_net_ngn_minor BIGINT NOT NULL DEFAULT 0,
        submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE TABLE push_subscriptions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        endpoint TEXT NOT NULL UNIQUE,
        p256dh TEXT NOT NULL,
        auth TEXT NOT NULL,
        device_label TEXT NOT NULL DEFAULT 'Mobile Device',
        platform TEXT NOT NULL DEFAULT 'unknown',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    const pwHash = await hashSecret('LegacyPass123!');
    const rkHash = await hashSecret('RV27-LEGACY-KEY');

    await pool.query(
      `INSERT INTO users (id, email, password_hash, recovery_key_hash)
       VALUES ('u-leg-1', 'legacy@example.com', $1, $2)`,
      [pwHash, rkHash]
    );
    await pool.query(
      `INSERT INTO profiles (user_id, username, display_name)
       VALUES ('u-leg-1', 'legacy_one', 'Legacy User')`
    );
    await pool.query(
      `INSERT INTO competitions (id, name, starts_at, ends_at, invite_token, created_by_user_id)
       VALUES ('c-leg-1', 'Legacy Arena 2027', '2027-01-01T00:00:00+01:00', '2027-12-31T23:59:59+01:00', 'leg-invite-1', 'u-leg-1')`
    );
    await pool.query(
      `INSERT INTO competition_participants (id, competition_id, user_id, slot, accent_color)
       VALUES ('p-leg-1', 'c-leg-1', 'u-leg-1', 1, '#FF6B1A')`
    );
    // Deliberately skip agreement & categories to verify self-healing too, and add a legacy income row
    await pool.query(
      `INSERT INTO income_records (
        id, competition_id, user_id, category_slug, category_name, source_nature, source_name,
        gross_amount_minor, net_amount_minor, conversion_date, gross_ngn_minor, net_ngn_minor, date_received, week_number
      ) VALUES (
        'inc-leg-1', 'c-leg-1', 'u-leg-1', 'freelancing', 'Freelancing', 'eligible_earned', 'Legacy Invoice',
        100000, 100000, '2027-01-04', 100000, 100000, '2027-01-04', 1
      )`
    );

    const store = new PersistentStore({ pool });
    await store.init();

    const app = createApiApp(store);
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address() as { port: number };
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    try {
      const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'legacy_one', password: 'LegacyPass123!' }),
      });
      expect(loginRes.status).toBe(200);
      const loginJson = (await loginRes.json()) as { token: string };

      const wsRes = await fetch(`${baseUrl}/api/workspace`, {
        headers: { Authorization: `Bearer ${loginJson.token}` },
      });
      expect(wsRes.status).toBe(200);
      const rawWs = await wsRes.json();
      const normalized = normalizeWorkspacePayload(rawWs);

      expect(normalized.currentUser.id).toBe('u-leg-1');
      expect(normalized.currentUser.notificationPrefs.sundayReminder).toBe(true);
      expect(normalized.agreement.competitionId).toBe('c-leg-1');
      expect(normalized.categories.length).toBe(10);
      expect(normalized.incomes).toHaveLength(1);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('throws typed ApiError with HTTP status on 401/503 and normalizes getWorkspace()', async () => {
    const originalFetch = globalThis.fetch;
    try {
      setAuthToken('test-token');
      globalThis.fetch = vi.fn().mockResolvedValueOnce(
        new Response(JSON.stringify({ error: 'Account not found.' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        })
      ) as unknown as typeof fetch;

      await expect(api.getWorkspace()).rejects.toMatchObject({
        name: 'ApiError',
        status: 401,
        message: 'Account not found.',
      });

      globalThis.fetch = vi.fn().mockResolvedValueOnce(
        new Response(JSON.stringify(buildMinimalRawPayload()), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      ) as unknown as typeof fetch;

      const ws = await api.getWorkspace();
      expect(ws.agreement.tieBreaker).toBe('acknowledged_first');
      expect(ws.notifications).toEqual([]);
      expect(new ApiError('Unavailable', 503).status).toBe(503);
    } finally {
      setAuthToken(null);
      globalThis.fetch = originalFetch;
    }
  });

  it('renders App, AuthScreen, ErrorBoundary, and all 6 workspace views cleanly for solo, empty, and dual-participant states', () => {
    setAuthToken(null);
    const appUnauthHtml = renderToStaticMarkup(React.createElement(App));
    expect(appUnauthHtml).toContain('Restoring RIVAL 2027 arena');

    const authHtml = renderToStaticMarkup(
      React.createElement(AuthScreen, {
        sessionNotice: 'Your session expired. Please sign in again.',
        onAuthenticated: () => {},
      })
    );
    expect(authHtml).toContain('Private 2027 Income Arena');
    expect(authHtml).toContain('Your session expired. Please sign in again.');

    // ErrorBoundary renders healthy children and exposes derived recovery state on error
    const boundaryHealthy = renderToStaticMarkup(
      <AppErrorBoundary title="Recovery Title">
        <div>Healthy Child</div>
      </AppErrorBoundary>
    );
    expect(boundaryHealthy).toContain('Healthy Child');
    const errState = AppErrorBoundary.getDerivedStateFromError(
      new TypeError("Cannot read properties of undefined (reading 'length')")
    );
    expect(errState.hasError).toBe(true);
    expect(errState.errorMessage).toContain('length');

    // Scenario A: 1 participant only, 0 incomes, 0 goals, 0 reviews, 0 notifications
    const soloWs = normalizeWorkspacePayload(buildMinimalRawPayload());
    const soloDash = renderToStaticMarkup(
      React.createElement(DashboardView, { workspace: soloWs, onNavigate: () => {} })
    );
    expect(soloDash).toContain('Tunde Bello');
    expect(soloDash).toContain('Awaiting Rival #2 to join');

    const soloLeaderboard = renderToStaticMarkup(
      React.createElement(LeaderboardView, { workspace: soloWs })
    );
    expect(soloLeaderboard).toContain('Solo pace');
    expect(soloLeaderboard).not.toContain('Trailing by ₦0');

    const soloIncome = renderToStaticMarkup(
      React.createElement(IncomeView, { workspace: soloWs, onRefresh: () => {} })
    );
    expect(soloIncome).toContain('No income records match this view');

    const soloGoals = renderToStaticMarkup(
      React.createElement(GoalsView, { workspace: soloWs, onRefresh: () => {} })
    );
    expect(soloGoals).toContain('No custom income targets defined yet');

    const soloReviews = renderToStaticMarkup(
      React.createElement(WeeklyReviewsView, { workspace: soloWs, onRefresh: () => {} })
    );
    expect(soloReviews).toContain('Sunday Accountability Sessions');

    const soloSettings = renderToStaticMarkup(
      React.createElement(SettingsView, {
        workspace: soloWs,
        onRefresh: () => {},
        onSignedOut: () => {},
      })
    );
    expect(soloSettings).toContain('Save Charter Draft');

    // Scenario B: 2 participants + populated records across all 6 views
    const dualWs = buildPopulatedWorkspace();
    expect(
      renderToStaticMarkup(
        React.createElement(DashboardView, { workspace: dualWs, onNavigate: () => {} })
      )
    ).toContain('Advisory Sprint');
    expect(
      renderToStaticMarkup(
        React.createElement(IncomeView, { workspace: dualWs, onRefresh: () => {} })
      )
    ).toContain('Solid start!');
    expect(
      renderToStaticMarkup(React.createElement(LeaderboardView, { workspace: dualWs }))
    ).toContain('Amaka Nwosu');
    expect(
      renderToStaticMarkup(
        React.createElement(GoalsView, { workspace: dualWs, onRefresh: () => {} })
      )
    ).toContain('Hit ₦10M Net');
    expect(
      renderToStaticMarkup(
        React.createElement(WeeklyReviewsView, { workspace: dualWs, onRefresh: () => {} })
      )
    ).toContain('Send 5 proposals');
    expect(
      renderToStaticMarkup(
        React.createElement(SettingsView, {
          workspace: dualWs,
          onRefresh: () => {},
          onSignedOut: () => {},
        })
      )
    ).toContain('Pending Amendment Proposal');
  });
});
