import crypto from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server';
import {
  buildIncomesCsv,
  computeStandings,
  convertToNgnMinor,
  DEFAULT_EXCHANGE_RATE_MICROS,
  evaluateIncomeEligibility,
  get2027Weeks,
  getCompetitionClock,
  majorToMinor,
  rateToMicros,
} from '../shared/finance.ts';
import type {
  Competition,
  CompetitionAgreement,
  CurrencyCode,
  IncomeRecord,
  NotificationPreferences,
  UserPublic,
  WorkspacePayload,
} from '../shared/types.ts';
import {
  agreementProposalSchema,
  categoryCreateSchema,
  goalCreateSchema,
  incomeAcknowledgeSchema,
  incomeCreateSchema,
  loginSchema,
  profileUpdateSchema,
  pushSubscribeSchema,
  pushUnsubscribeSchema,
  recoverPasswordSchema,
  registerSchema,
  weeklyReviewSchema,
} from '../shared/validation.ts';
import {
  generateInviteToken,
  generateRecoveryKey,
  hashSecret,
  rateLimit,
  SESSION_TTL_MS,
  signSessionToken,
  verifySecret,
  verifySessionToken,
} from './auth.ts';
import {
  dispatchPendingPushNotifications,
  getOrCreateVapidConfig,
  runScheduledReminders,
  sendWebPushToUser,
} from './push.ts';
import {
  appendAuditLog,
  type DatabaseState,
  PersistentStore,
  pushNotification,
  type StoredUser,
} from './store.ts';

export interface AuthedRequest extends Request {
  user?: StoredUser;
  sessionId?: string;
}

const SESSION_COOKIE_NAME = 'rival2027_session';

function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  if (!header) return {};
  const out: Record<string, string> = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

function isHttpsRequest(req: Request): boolean {
  const xfProto = req.headers['x-forwarded-proto'];
  if (typeof xfProto === 'string' && xfProto.split(',')[0]?.trim() === 'https') {
    return true;
  }
  return Boolean(req.secure);
}

function setSessionCookie(req: Request, res: Response, token: string) {
  const maxAge = Math.floor(SESSION_TTL_MS / 1000);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'HttpOnly',
    'Path=/',
    `Max-Age=${maxAge}`,
  ];
  if (isHttpsRequest(req)) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(req: Request, res: Response) {
  const parts = [`${SESSION_COOKIE_NAME}=`, 'HttpOnly', 'Path=/', 'Max-Age=0'];
  if (isHttpsRequest(req)) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function resolveRpContext(req: Request) {
  const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin : '';
  const hostHeader =
    (typeof req.headers['x-forwarded-host'] === 'string'
      ? req.headers['x-forwarded-host']
      : req.headers.host) || 'localhost:3000';
  const hostname = hostHeader.split(':')[0] || 'localhost';
  const proto = isHttpsRequest(req) ? 'https' : 'http';
  const derivedOrigin = originHeader || `${proto}://${hostHeader}`;
  let rpID = hostname;
  if (originHeader) {
    try {
      rpID = new URL(originHeader).hostname;
    } catch {
      rpID = hostname;
    }
  }
  const expectedOrigins = Array.from(
    new Set(
      [
        derivedOrigin,
        process.env.APP_URL?.replace(/\/$/, ''),
        `${proto}://${hostHeader}`,
      ].filter((v): v is string => Boolean(v && v.startsWith('http')))
    )
  );
  return { rpName: 'RIVAL 2027', rpID, expectedOrigins };
}

function defaultNotificationPrefs(): NotificationPreferences {
  return {
    sundayReminder: true,
    sundayReminderHourLagos: 19,
    deadlineAlerts: true,
    partnerReviewAlerts: true,
    milestoneAlerts: true,
    hideAmountsOnLockScreen: true,
  };
}

function getLeaderUserIdForCompetition(state: DatabaseState, competitionId: string): string | null {
  const agreement = state.agreements.find((a) => a.competitionId === competitionId);
  if (!agreement) return null;
  const compParticipants = state.participants
    .filter((p) => p.competitionId === competitionId)
    .map((p) => {
      const u = state.users.find((row) => row.id === p.userId);
      return u ? { ...p, user: PersistentStore.toPublicUser(u) } : null;
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);
  if (compParticipants.length < 2) return null;
  const { standings, leadDeltaNgnMinor } = computeStandings({
    participants: compParticipants,
    incomes: state.incomes.filter((i) => i.competitionId === competitionId),
    reviews: state.reviews.filter((r) => r.competitionId === competitionId),
    agreement,
  });
  return leadDeltaNgnMinor > 0 ? (standings[0]?.userId ?? null) : null;
}

function sanitizeIncomesForViewer(incomes: IncomeRecord[], viewerUserId: string): IncomeRecord[] {
  return incomes.map((i) => {
    if (i.userId !== viewerUserId && i.isSensitiveDescription) {
      return {
        ...i,
        description: '[Private description hidden by participant]',
        paymentReference: i.paymentReference ? '••••••' : '',
      };
    }
    return i;
  });
}

export function createApiApp(store: PersistentStore) {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  // Private security & search-engine exclusion headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
    next();
  });

  // Synchronize fresh PostgreSQL state per request in serverless / multi-instance environments
  app.use('/api', async (_req, res, next) => {
    try {
      await store.sync();
      next();
    } catch (err) {
      console.error('Database sync error:', err);
      res.status(503).json({ error: 'Database temporarily unavailable.' });
    }
  });

  const requireAuth = (req: AuthedRequest, res: Response, next: NextFunction) => {
    const header = req.headers.authorization;
    const bearerToken =
      header && header.startsWith('Bearer ')
        ? header.slice('Bearer '.length).trim()
        : undefined;
    const cookieToken = parseCookies(req)[SESSION_COOKIE_NAME];
    const token = bearerToken || cookieToken;

    if (!token) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    // CSRF guard when cookie authentication is used on state-changing routes without Bearer header
    if (
      !bearerToken &&
      cookieToken &&
      ['POST', 'PATCH', 'PUT', 'DELETE'].includes(req.method.toUpperCase())
    ) {
      const requestedWith = req.headers['x-requested-with'];
      const origin = typeof req.headers.origin === 'string' ? req.headers.origin : '';
      const host =
        (typeof req.headers['x-forwarded-host'] === 'string'
          ? req.headers['x-forwarded-host']
          : req.headers.host) || '';
      let sameHostOrigin = false;
      if (origin && host) {
        try {
          sameHostOrigin = new URL(origin).host === host;
        } catch {
          sameHostOrigin = false;
        }
      }
      if (requestedWith !== 'RIVAL2027-PWA' && !sameHostOrigin) {
        res.status(403).json({ error: 'Cross-site request blocked by CSRF guard.' });
        return;
      }
    }

    const payload = verifySessionToken(token);
    if (!payload) {
      res.status(401).json({ error: 'Invalid or expired session token' });
      return;
    }

    const state = store.getState();
    const session = state.sessions.find(
      (s) => s.id === payload.sid && !s.revoked && Date.now() <= s.expiresAt
    );
    if (!session) {
      res.status(401).json({ error: 'Session has been revoked or expired' });
      return;
    }

    const user = state.users.find((u) => u.id === payload.uid);
    if (!user) {
      res.status(401).json({ error: 'Account not found' });
      return;
    }

    req.user = user;
    req.sessionId = session.id;
    next();
  };

  const resolveCompetitionForUser = (userId: string, requestedCompId?: string): Competition | null => {
    const state = store.getState();
    const memberships = state.participants.filter((p) => p.userId === userId);
    if (memberships.length === 0) return null;
    if (requestedCompId) {
      const hasMembership = memberships.some((m) => m.competitionId === requestedCompId);
      if (!hasMembership) return null;
      return state.competitions.find((c) => c.id === requestedCompId) ?? null;
    }
    const compIds = memberships.map((m) => m.competitionId);
    const active = state.competitions.find((c) => compIds.includes(c.id) && c.status !== 'archived');
    return active ?? state.competitions.find((c) => compIds.includes(c.id)) ?? null;
  };

  // Minimal Health Endpoint (does not expose participant counts)
  app.get('/api/health', (_req, res) => {
    const state = store.getState();
    res.json({
      ok: true,
      storage: store.isPostgres() ? 'postgres' : 'local',
      initialized: state.competitions.length > 0,
    });
  });

  // Public arena status (hides open registration once private 2-friend arena exists)
  app.get('/api/auth/public-status', (_req, res) => {
    const state = store.getState();
    const initialized = state.competitions.length > 0;
    const primaryComp = state.competitions[0];
    const memberCount = primaryComp
      ? state.participants.filter((p) => p.competitionId === primaryComp.id).length
      : 0;
    const rosterFull = primaryComp ? memberCount >= primaryComp.maxParticipants : false;
    res.json({
      initialized,
      rosterFull,
      registrationOpen: !initialized,
      inviteRequired: initialized,
    });
  });

  // Session bootstrap for standalone iOS/Android PWAs via HttpOnly cookie
  app.get('/api/auth/session', (req, res) => {
    const header = req.headers.authorization;
    const bearer =
      header && header.startsWith('Bearer ') ? header.slice('Bearer '.length).trim() : undefined;
    const cookieToken = parseCookies(req)[SESSION_COOKIE_NAME];
    const token = bearer || cookieToken;
    if (!token) {
      res.json({ authenticated: false });
      return;
    }
    const payload = verifySessionToken(token);
    if (!payload) {
      res.json({ authenticated: false });
      return;
    }
    const state = store.getState();
    const session = state.sessions.find(
      (s) => s.id === payload.sid && !s.revoked && Date.now() <= s.expiresAt
    );
    const user = session ? state.users.find((u) => u.id === payload.uid) : undefined;
    if (!session || !user) {
      res.json({ authenticated: false });
      return;
    }
    res.json({
      authenticated: true,
      token,
      user: PersistentStore.toPublicUser(user),
    });
  });

  // Public invite preview
  app.get('/api/auth/invite/:token', (req, res) => {
    const token = String(req.params.token || '').trim();
    const state = store.getState();
    const comp = state.competitions.find((c) => c.inviteToken === token);
    if (!comp) {
      res.status(404).json({ error: 'Invitation link is invalid or has expired.' });
      return;
    }
    const members = state.participants.filter((p) => p.competitionId === comp.id);
    const founder = members.find((m) => m.slot === 1);
    const founderUser = founder ? state.users.find((u) => u.id === founder.userId) : null;
    res.json({
      competitionId: comp.id,
      competitionName: comp.name,
      year: comp.year,
      spotsRemaining: Math.max(0, comp.maxParticipants - members.length),
      founderName: founderUser?.displayName ?? 'Competition Founder',
    });
  });

  // Register (creates Competition #1 or joins via inviteToken)
  app.post('/api/auth/register', rateLimit('auth_register', 20, 60_000), async (req, res) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration data' });
      return;
    }
    const input = parsed.data;
    const emailLower = input.email.toLowerCase();
    const usernameLower = input.username.toLowerCase();

    try {
      const passwordHash = await hashSecret(input.password);
      const recoveryKey = generateRecoveryKey();
      const recoveryKeyHash = await hashSecret(recoveryKey);

      const result = await store.mutate((draft) => {
        if (draft.users.some((u) => u.email.toLowerCase() === emailLower)) {
          return { error: 'An account with this email already exists.', status: 409 as const };
        }
        if (draft.users.some((u) => u.username.toLowerCase() === usernameLower)) {
          return { error: 'This username is already taken.', status: 409 as const };
        }

        let targetComp: Competition | undefined;
        let assignedSlot: 1 | 2 = 1;

        if (input.inviteToken) {
          targetComp = draft.competitions.find((c) => c.inviteToken === input.inviteToken);
          if (!targetComp) {
            return { error: 'Invalid or expired competition invitation token.', status: 404 as const };
          }
          const existingMembers = draft.participants.filter(
            (p) => p.competitionId === targetComp!.id
          );
          if (existingMembers.length >= targetComp.maxParticipants) {
            return {
              error: 'This private competition already has its full roster of participants.',
              status: 409 as const,
            };
          }
          assignedSlot = existingMembers.some((m) => m.slot === 1) ? 2 : 1;
        } else {
          if (draft.competitions.length > 0) {
            return {
              error:
                'This private RIVAL 2027 arena is already initialized. An invitation token is required to join.',
              status: 403 as const,
            };
          }
          assignedSlot = 1;
        }

        const nowIso = new Date().toISOString();
        const userId = crypto.randomUUID();
        const defaultAvatar =
          input.avatarUrl ||
          (assignedSlot === 1
            ? '/src/assets/images/avatar_rival_orange_1797261931928.jpg'
            : '/src/assets/images/avatar_rival_silver_1797261932576.jpg');

        const newUser: StoredUser = {
          id: userId,
          email: emailLower,
          username: input.username,
          displayName: input.displayName,
          avatarUrl: defaultAvatar,
          timezone: input.timezone || 'Africa/Lagos',
          preferredCurrency: input.preferredCurrency || 'NGN',
          bio: '',
          notificationPrefs: defaultNotificationPrefs(),
          passwordHash,
          recoveryKeyHash,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        draft.users.push(newUser);

        if (!targetComp) {
          const compId = crypto.randomUUID();
          const clock = getCompetitionClock();
          targetComp = {
            id: compId,
            name: input.competitionName || 'RIVAL 2027 · Lagos Arena',
            year: 2027,
            tagline: 'Two friends. 52 weeks. One mission.',
            timezone: 'Africa/Lagos',
            baseCurrency: 'NGN',
            startsAt: '2027-01-01T00:00:00+01:00',
            endsAt: '2027-12-31T23:59:59+01:00',
            status: clock.phase === 'active' ? 'active' : 'preparation',
            maxParticipants: 2,
            inviteToken: generateInviteToken(),
            inviteCreatedAt: nowIso,
            createdByUserId: userId,
            createdAt: nowIso,
          };
          draft.competitions.push(targetComp);

          const defaultCats = PersistentStore.createDefaultCategories(compId);
          draft.categories.push(...defaultCats);

          const initialAgreement: CompetitionAgreement = {
            id: crypto.randomUUID(),
            competitionId: compId,
            activeVersion: 1,
            annualTargetMinor: 500_000_000, // ₦5,000,000
            monthlyTargetMinor: 42_000_000, // ₦420,000
            weeklyTargetMinor: 10_000_000, // ₦100,000
            eligibleCategories: defaultCats.map((c) => c.slug),
            countSalary: false,
            countBusinessProfits: true,
            countInvestmentReturns: true,
            countGifts: false,
            weeklyDeadlineSundayHour: 22,
            scoringMetric: 'net_eligible_ngn',
            tieBreaker: 'most_weeks_won',
            winnerReward: 'Loser funds winner celebration dinner at year-end.',
            acceptedByUserIds: [userId],
            status: 'draft',
            pendingAmendment: null,
            updatedAt: nowIso,
          };
          draft.agreements.push(initialAgreement);
          draft.agreementVersions.push({
            id: crypto.randomUUID(),
            competitionId: compId,
            version: 1,
            summary: 'Initial 2027 competition charter drafted by founder.',
            snapshot: {
              summary: 'Initial 2027 competition charter drafted by founder.',
              annualTargetMinor: initialAgreement.annualTargetMinor,
              monthlyTargetMinor: initialAgreement.monthlyTargetMinor,
              weeklyTargetMinor: initialAgreement.weeklyTargetMinor,
              eligibleCategories: initialAgreement.eligibleCategories,
              countSalary: initialAgreement.countSalary,
              countBusinessProfits: initialAgreement.countBusinessProfits,
              countInvestmentReturns: initialAgreement.countInvestmentReturns,
              countGifts: initialAgreement.countGifts,
              weeklyDeadlineSundayHour: initialAgreement.weeklyDeadlineSundayHour,
              tieBreaker: initialAgreement.tieBreaker,
              winnerReward: initialAgreement.winnerReward,
            },
            acceptedByUserIds: [userId],
            createdByUserId: userId,
            createdAt: nowIso,
          });
        }

        draft.participants.push({
          id: crypto.randomUUID(),
          competitionId: targetComp.id,
          userId,
          slot: assignedSlot,
          accentColor: assignedSlot === 1 ? '#FF6B1A' : '#E2E8F0',
          joinedAt: nowIso,
        });

        appendAuditLog(draft, {
          competitionId: targetComp.id,
          actorUserId: userId,
          action: 'USER_REGISTERED',
          entityType: 'user',
          entityId: userId,
          afterObj: { username: newUser.username, slot: assignedSlot },
        });

        const sessionId = crypto.randomUUID();
        const expiresAt = Date.now() + SESSION_TTL_MS;
        draft.sessions.push({
          id: sessionId,
          userId,
          expiresAt,
          revoked: false,
          createdAt: nowIso,
        });

        const token = signSessionToken({ sid: sessionId, uid: userId, exp: expiresAt });

        return {
          status: 201 as const,
          token,
          recoveryKey,
          user: PersistentStore.toPublicUser(newUser),
          competitionId: targetComp.id,
        };
      });

      if ('error' in result) {
        res.status(result.status).json({ error: result.error });
        return;
      }

      setSessionCookie(req, res, result.token);
      res.status(201).json({
        token: result.token,
        recoveryKey: result.recoveryKey,
        user: result.user,
        competitionId: result.competitionId,
      });
    } catch (err) {
      console.error('Register error:', err);
      res.status(500).json({ error: 'Registration failed. Please try again.' });
    }
  });

  // Login
  app.post('/api/auth/login', rateLimit('auth_login', 30, 60_000), async (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid credentials' });
      return;
    }
    const { identifier, password } = parsed.data;
    const idLower = identifier.toLowerCase();
    const state = store.getState();
    const user = state.users.find(
      (u) => u.email.toLowerCase() === idLower || u.username.toLowerCase() === idLower
    );

    if (!user) {
      res.status(401).json({ error: 'Invalid email/username or password.' });
      return;
    }

    const ok = await verifySecret(password, user.passwordHash);
    if (!ok) {
      res.status(401).json({ error: 'Invalid email/username or password.' });
      return;
    }

    const token = await store.mutate((draft) => {
      const sessionId = crypto.randomUUID();
      const expiresAt = Date.now() + SESSION_TTL_MS;
      draft.sessions.push({
        id: sessionId,
        userId: user.id,
        expiresAt,
        revoked: false,
        createdAt: new Date().toISOString(),
      });
      return signSessionToken({ sid: sessionId, uid: user.id, exp: expiresAt });
    });

    setSessionCookie(req, res, token);
    res.json({
      token,
      user: PersistentStore.toPublicUser(user),
    });
  });

  // WebAuthn Passkey Registration & Biometric Sign-In
  app.post('/api/auth/passkey/register-options', requireAuth, async (req: AuthedRequest, res) => {
    const user = req.user!;
    const { rpName, rpID } = resolveRpContext(req);
    const existingPasskeys = store.getState().passkeys.filter((p) => p.userId === user.id);

    const options = await generateRegistrationOptions({
      rpName,
      rpID,
      userName: user.username,
      userDisplayName: user.displayName,
      attestationType: 'none',
      excludeCredentials: existingPasskeys.map((pk) => ({
        id: pk.credentialId,
        transports: pk.transports as ('usb' | 'ble' | 'nfc' | 'internal' | 'hybrid')[],
      })),
      authenticatorSelection: {
        residentKey: 'preferred',
        userVerification: 'preferred',
      },
    });

    const challengeId = crypto.randomUUID();
    await store.mutate((draft) => {
      draft.webauthnChallenges = draft.webauthnChallenges.filter((c) => c.expiresAt > Date.now());
      draft.webauthnChallenges.push({
        id: challengeId,
        userId: user.id,
        type: 'registration',
        challenge: options.challenge,
        expiresAt: Date.now() + 5 * 60_000,
      });
    });

    res.json({ challengeId, options });
  });

  app.post('/api/auth/passkey/register-verify', requireAuth, async (req: AuthedRequest, res) => {
    const user = req.user!;
    const challengeId = typeof req.body?.challengeId === 'string' ? req.body.challengeId : '';
    const label =
      typeof req.body?.label === 'string' && req.body.label.trim()
        ? req.body.label.trim().slice(0, 60)
        : 'Device Passkey';
    const response = req.body?.response;

    const challengeRec = store
      .getState()
      .webauthnChallenges.find(
        (c) =>
          c.id === challengeId &&
          c.userId === user.id &&
          c.type === 'registration' &&
          c.expiresAt > Date.now()
      );
    if (!challengeRec || !response) {
      res.status(400).json({ error: 'Passkey registration challenge expired or invalid.' });
      return;
    }

    const { rpID, expectedOrigins } = resolveRpContext(req);
    try {
      const verification = await verifyRegistrationResponse({
        response,
        expectedChallenge: challengeRec.challenge,
        expectedOrigin: expectedOrigins,
        expectedRPID: rpID,
        requireUserVerification: false,
      });

      if (!verification.verified || !verification.registrationInfo) {
        res.status(400).json({ error: 'Passkey verification failed.' });
        return;
      }

      const { credential, credentialDeviceType, credentialBackedUp } =
        verification.registrationInfo;
      const nowIso = new Date().toISOString();
      const saved = await store.mutate((draft) => {
        draft.webauthnChallenges = draft.webauthnChallenges.filter((c) => c.id !== challengeId);
        const pk = {
          id: crypto.randomUUID(),
          userId: user.id,
          credentialId: credential.id,
          publicKeyB64: Buffer.from(credential.publicKey).toString('base64'),
          counter: credential.counter,
          transports: credential.transports ?? [],
          deviceType: credentialDeviceType,
          backedUp: credentialBackedUp,
          label,
          createdAt: nowIso,
          lastUsedAt: null,
        };
        draft.passkeys.push(pk);
        return pk;
      });

      res.status(201).json({
        passkey: {
          id: saved.id,
          label: saved.label,
          deviceType: saved.deviceType,
          backedUp: saved.backedUp,
          createdAt: saved.createdAt,
          lastUsedAt: saved.lastUsedAt,
        },
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to register device passkey.',
      });
    }
  });

  app.post(
    '/api/auth/passkey/login-options',
    rateLimit('passkey_login', 30, 60_000),
    async (req, res) => {
      const identifier =
        typeof req.body?.identifier === 'string' ? req.body.identifier.trim().toLowerCase() : '';
      const state = store.getState();
      const user = identifier
        ? state.users.find(
            (u) => u.email.toLowerCase() === identifier || u.username.toLowerCase() === identifier
          )
        : undefined;

      if (identifier && !user) {
        res.status(404).json({ error: 'No account matched that email or username.' });
        return;
      }

      const allowCreds = user
        ? state.passkeys
            .filter((pk) => pk.userId === user.id)
            .map((pk) => ({
              id: pk.credentialId,
              transports: pk.transports as ('usb' | 'ble' | 'nfc' | 'internal' | 'hybrid')[],
            }))
        : state.passkeys.map((pk) => ({
            id: pk.credentialId,
            transports: pk.transports as ('usb' | 'ble' | 'nfc' | 'internal' | 'hybrid')[],
          }));

      if (allowCreds.length === 0) {
        res.status(404).json({
          error: 'No passkeys enrolled yet. Sign in with password first, then add a passkey in Settings.',
        });
        return;
      }

      const { rpID } = resolveRpContext(req);
      const options = await generateAuthenticationOptions({
        rpID,
        allowCredentials: allowCreds,
        userVerification: 'preferred',
      });

      const challengeId = crypto.randomUUID();
      await store.mutate((draft) => {
        draft.webauthnChallenges = draft.webauthnChallenges.filter((c) => c.expiresAt > Date.now());
        draft.webauthnChallenges.push({
          id: challengeId,
          userId: user?.id ?? null,
          type: 'authentication',
          challenge: options.challenge,
          expiresAt: Date.now() + 5 * 60_000,
        });
      });

      res.json({ challengeId, options });
    }
  );

  app.post(
    '/api/auth/passkey/login-verify',
    rateLimit('passkey_verify', 30, 60_000),
    async (req, res) => {
      const challengeId = typeof req.body?.challengeId === 'string' ? req.body.challengeId : '';
      const response = req.body?.response;
      const state = store.getState();
      const challengeRec = state.webauthnChallenges.find(
        (c) => c.id === challengeId && c.type === 'authentication' && c.expiresAt > Date.now()
      );
      if (!challengeRec || !response || typeof response.id !== 'string') {
        res.status(400).json({ error: 'Passkey sign-in challenge expired or invalid.' });
        return;
      }

      const pk = state.passkeys.find((row) => row.credentialId === response.id);
      if (!pk || (challengeRec.userId && pk.userId !== challengeRec.userId)) {
        res.status(401).json({ error: 'Passkey is not recognized for this account.' });
        return;
      }
      const user = state.users.find((u) => u.id === pk.userId);
      if (!user) {
        res.status(401).json({ error: 'Account not found.' });
        return;
      }

      const { rpID, expectedOrigins } = resolveRpContext(req);
      try {
        const verification = await verifyAuthenticationResponse({
          response,
          expectedChallenge: challengeRec.challenge,
          expectedOrigin: expectedOrigins,
          expectedRPID: rpID,
          credential: {
            id: pk.credentialId,
            publicKey: new Uint8Array(Buffer.from(pk.publicKeyB64, 'base64')),
            counter: pk.counter,
            transports: pk.transports as ('usb' | 'ble' | 'nfc' | 'internal' | 'hybrid')[],
          },
          requireUserVerification: false,
        });

        if (!verification.verified) {
          res.status(401).json({ error: 'Passkey authentication failed.' });
          return;
        }

        const token = await store.mutate((draft) => {
          draft.webauthnChallenges = draft.webauthnChallenges.filter((c) => c.id !== challengeId);
          const storedPk = draft.passkeys.find((row) => row.id === pk.id);
          if (storedPk) {
            storedPk.counter = verification.authenticationInfo.newCounter;
            storedPk.lastUsedAt = new Date().toISOString();
          }
          const sessionId = crypto.randomUUID();
          const expiresAt = Date.now() + SESSION_TTL_MS;
          draft.sessions.push({
            id: sessionId,
            userId: user.id,
            expiresAt,
            revoked: false,
            createdAt: new Date().toISOString(),
          });
          return signSessionToken({ sid: sessionId, uid: user.id, exp: expiresAt });
        });

        setSessionCookie(req, res, token);
        res.json({
          token,
          user: PersistentStore.toPublicUser(user),
        });
      } catch (err) {
        res.status(401).json({
          error: err instanceof Error ? err.message : 'Passkey authentication failed.',
        });
      }
    }
  );

  app.delete('/api/auth/passkey/:id', requireAuth, async (req: AuthedRequest, res) => {
    const id = String(req.params.id);
    const removed = await store.mutate((draft) => {
      const before = draft.passkeys.length;
      draft.passkeys = draft.passkeys.filter((p) => !(p.id === id && p.userId === req.user!.id));
      return before !== draft.passkeys.length;
    });
    if (!removed) {
      res.status(404).json({ error: 'Passkey not found.' });
      return;
    }
    res.json({ ok: true });
  });

  // Logout
  app.post('/api/auth/logout', requireAuth, async (req: AuthedRequest, res) => {
    await store.mutate((draft) => {
      const sess = draft.sessions.find((s) => s.id === req.sessionId);
      if (sess) sess.revoked = true;
    });
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  // Password Recovery via Personal Recovery Key
  app.post(
    '/api/auth/recover-password',
    rateLimit('auth_recover', 10, 60_000),
    async (req, res) => {
      const parsed = recoverPasswordSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid recovery payload' });
        return;
      }
      const { email, recoveryKey, newPassword } = parsed.data;
      const state = store.getState();
      const user = state.users.find((u) => u.email.toLowerCase() === email.toLowerCase());
      if (!user) {
        res.status(404).json({ error: 'No account matched that email address.' });
        return;
      }
      const keyValid = await verifySecret(recoveryKey.trim(), user.recoveryKeyHash);
      if (!keyValid) {
        res.status(403).json({ error: 'Invalid recovery key.' });
        return;
      }

      const newPasswordHash = await hashSecret(newPassword);
      const nextRecoveryKey = generateRecoveryKey();
      const nextRecoveryHash = await hashSecret(nextRecoveryKey);

      await store.mutate((draft) => {
        const u = draft.users.find((row) => row.id === user.id);
        if (u) {
          u.passwordHash = newPasswordHash;
          u.recoveryKeyHash = nextRecoveryHash;
          u.updatedAt = new Date().toISOString();
        }
        for (const s of draft.sessions) {
          if (s.userId === user.id) s.revoked = true;
        }
      });

      res.json({
        ok: true,
        newRecoveryKey: nextRecoveryKey,
        message: 'Password updated. Save your newly rotated recovery key.',
      });
    }
  );

  // Workspace Fetch
  app.get('/api/workspace', requireAuth, async (req: AuthedRequest, res) => {
    const user = req.user!;
    const requestedCompId =
      typeof req.query.competitionId === 'string' ? req.query.competitionId : undefined;
    const comp = resolveCompetitionForUser(user.id, requestedCompId);
    if (!comp) {
      res.status(404).json({ error: 'No competition found for this participant.' });
      return;
    }

    // Update competition lifecycle status & generate deduplicated reminders when needed
    const clock = getCompetitionClock();
    const lagosDay = new Date(Date.now() + 3600 * 1000).getUTCDay();
    const needsLifecycleUpdate =
      (clock.phase === 'active' && comp.status === 'preparation') ||
      (clock.phase === 'ended' && comp.status === 'active');

    const needsMissingAgreement = !store
      .getState()
      .agreements.some((a) => a.competitionId === comp.id);
    const needsMissingCategories = !store
      .getState()
      .categories.some((c) => c.competitionId === comp.id);

    if (
      needsLifecycleUpdate ||
      needsMissingAgreement ||
      needsMissingCategories ||
      (user.notificationPrefs.sundayReminder && lagosDay === 0 && clock.currentWeek) ||
      user.notificationPrefs.deadlineAlerts
    ) {
      await store.mutate((draft) => {
        const targetComp = draft.competitions.find((c) => c.id === comp.id);
        if (targetComp) {
          if (clock.phase === 'active' && targetComp.status === 'preparation') {
            targetComp.status = 'active';
          } else if (clock.phase === 'ended' && targetComp.status === 'active') {
            targetComp.status = 'archived';
          }
        }

        let compCats = draft.categories.filter((c) => c.competitionId === comp.id);
        if (compCats.length === 0) {
          compCats = PersistentStore.createDefaultCategories(comp.id);
          draft.categories.push(...compCats);
        }

        if (!draft.agreements.some((a) => a.competitionId === comp.id)) {
          const nowIso = new Date().toISOString();
          const healedAgreement: CompetitionAgreement = {
            id: crypto.randomUUID(),
            competitionId: comp.id,
            activeVersion: 1,
            annualTargetMinor: 500_000_000,
            monthlyTargetMinor: 42_000_000,
            weeklyTargetMinor: 10_000_000,
            eligibleCategories: compCats.map((c) => c.slug),
            countSalary: false,
            countBusinessProfits: true,
            countInvestmentReturns: true,
            countGifts: false,
            weeklyDeadlineSundayHour: 22,
            scoringMetric: 'net_eligible_ngn',
            tieBreaker: 'most_weeks_won',
            winnerReward: 'Loser funds winner celebration dinner at year-end.',
            acceptedByUserIds: [comp.createdByUserId],
            status: 'draft',
            pendingAmendment: null,
            updatedAt: nowIso,
          };
          draft.agreements.push(healedAgreement);
        }

        if (user.notificationPrefs.sundayReminder && clock.currentWeek && lagosDay === 0) {
          const alreadyReviewed = draft.reviews.some(
            (r) =>
              r.competitionId === comp.id &&
              r.userId === user.id &&
              r.weekNumber === clock.currentWeek
          );
          if (!alreadyReviewed) {
            pushNotification(draft, {
              competitionId: comp.id,
              userId: user.id,
              type: 'sunday_session',
              title: `Sunday Review Open (Week ${clock.currentWeek})`,
              body: 'Submit your 8-question Sunday accountability reflection before the deadline.',
              dedupeKey: `sunday:${comp.id}:${user.id}:w${clock.currentWeek}`,
              actionTab: 'reviews',
            });
          }
        }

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
                  title: `Target Deadline Approaching: ${g.title}`,
                  body: diffDays === 0 ? 'Due today.' : `Due in ${diffDays} day(s) on ${g.deadline}.`,
                  dedupeKey: `goal_due:${g.id}:${user.id}:${clock.lagosDate}`,
                  actionTab: 'goals',
                });
              }
            }
          }
        }
      });
    }

    const state = store.getState();
    const updatedComp = state.competitions.find((c) => c.id === comp.id) ?? comp;
    const participants = state.participants
      .filter((p) => p.competitionId === comp.id)
      .map((p) => {
        const u = state.users.find((row) => row.id === p.userId);
        return u ? { ...p, user: PersistentStore.toPublicUser(u) } : null;
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort((a, b) => a.slot - b.slot);

    const categories = state.categories.filter((c) => c.competitionId === comp.id);
    const agreement = state.agreements.find((a) => a.competitionId === comp.id) ?? {
      id: `fallback-${comp.id}`,
      competitionId: comp.id,
      activeVersion: 1,
      annualTargetMinor: 500_000_000,
      monthlyTargetMinor: 42_000_000,
      weeklyTargetMinor: 10_000_000,
      eligibleCategories: categories.map((c) => c.slug),
      countSalary: false,
      countBusinessProfits: true,
      countInvestmentReturns: true,
      countGifts: false,
      weeklyDeadlineSundayHour: 22,
      scoringMetric: 'net_eligible_ngn' as const,
      tieBreaker: 'most_weeks_won' as const,
      winnerReward: '',
      acceptedByUserIds: [],
      status: 'draft' as const,
      pendingAmendment: null,
      updatedAt: new Date().toISOString(),
    };
    const incomes = sanitizeIncomesForViewer(
      state.incomes.filter((i) => i.competitionId === comp.id && !i.isDeleted),
      user.id
    );

    const payload: WorkspacePayload = {
      currentUser: PersistentStore.toPublicUser(user),
      competition: updatedComp,
      participants,
      agreement,
      agreementVersions: state.agreementVersions
        .filter((v) => v.competitionId === comp.id)
        .sort((a, b) => b.version - a.version),
      categories,
      incomes,
      goals: state.goals.filter((g) => g.competitionId === comp.id),
      reviews: state.reviews.filter((r) => r.competitionId === comp.id),
      commitments: state.commitments.filter((c) => c.competitionId === comp.id),
      notifications: state.notifications.filter(
        (n) => n.competitionId === comp.id && n.userId === user.id
      ),
      auditLogs: state.auditLogs.filter((l) => l.competitionId === comp.id).slice(0, 100),
      exchangeRates: { ...DEFAULT_EXCHANGE_RATE_MICROS, ...(state.exchangeRates ?? {}) },
      passkeys: state.passkeys
        .filter((p) => p.userId === user.id)
        .map((p) => ({
          id: p.id,
          label: p.label,
          deviceType: p.deviceType,
          backedUp: p.backedUp,
          createdAt: p.createdAt,
          lastUsedAt: p.lastUsedAt,
        })),
      pushSubscriptionCount: state.pushSubscriptions.filter((s) => s.userId === user.id).length,
    };

    void dispatchPendingPushNotifications(store).catch(() => {});
    res.json(payload);
  });

  // Web Push (VAPID) Subscription & Dispatch APIs
  app.get('/api/push/vapid-public-key', requireAuth, (_req, res) => {
    const cfg = getOrCreateVapidConfig(store.getDataDir(), !store.isPostgres());
    if (!cfg) {
      res.status(503).json({
        error: 'Web Push notifications are awaiting VAPID environment variable configuration.',
      });
      return;
    }
    res.json({ publicKey: cfg.publicKey });
  });

  app.get('/api/push/status', requireAuth, (req: AuthedRequest, res) => {
    const cfg = getOrCreateVapidConfig(store.getDataDir(), !store.isPostgres());
    const subs = store.getState().pushSubscriptions.filter((s) => s.userId === req.user!.id);
    res.json({
      supported: true,
      vapidConfigured: Boolean(cfg),
      deviceSubscriptions: subs.map((s) => ({
        id: s.id,
        deviceLabel: s.deviceLabel,
        platform: s.platform,
        updatedAt: s.updatedAt,
      })),
    });
  });

  app.post('/api/push/subscribe', requireAuth, async (req: AuthedRequest, res) => {
    const parsed = pushSubscribeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid push subscription' });
      return;
    }
    const { subscription, deviceLabel, platform } = parsed.data;
    const nowIso = new Date().toISOString();

    const result = await store.mutate((draft) => {
      const existing = draft.pushSubscriptions.find(
        (s) => s.userId === req.user!.id && s.endpoint === subscription.endpoint
      );
      if (existing) {
        existing.expirationTime = subscription.expirationTime ?? null;
        existing.keys = subscription.keys;
        existing.deviceLabel = deviceLabel;
        existing.platform = platform;
        existing.updatedAt = nowIso;
        return {
          subscriptionId: existing.id,
          count: draft.pushSubscriptions.filter((s) => s.userId === req.user!.id).length,
        };
      }
      const id = crypto.randomUUID();
      draft.pushSubscriptions.push({
        id,
        userId: req.user!.id,
        endpoint: subscription.endpoint,
        expirationTime: subscription.expirationTime ?? null,
        keys: subscription.keys,
        deviceLabel,
        platform,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
      return {
        subscriptionId: id,
        count: draft.pushSubscriptions.filter((s) => s.userId === req.user!.id).length,
      };
    });

    res.status(201).json({ ok: true, ...result });
  });

  app.delete('/api/push/subscribe', requireAuth, async (req: AuthedRequest, res) => {
    const parsed = pushUnsubscribeSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid unsubscribe payload' });
      return;
    }
    const { endpoint, subscriptionId } = parsed.data;
    const count = await store.mutate((draft) => {
      draft.pushSubscriptions = draft.pushSubscriptions.filter((s) => {
        if (s.userId !== req.user!.id) return true;
        if (endpoint && s.endpoint === endpoint) return false;
        if (subscriptionId && s.id === subscriptionId) return false;
        if (!endpoint && !subscriptionId) return false;
        return true;
      });
      return draft.pushSubscriptions.filter((s) => s.userId === req.user!.id).length;
    });
    res.json({ ok: true, count });
  });

  app.post('/api/push/test', requireAuth, async (req: AuthedRequest, res) => {
    const user = req.user!;
    const hideAmounts = user.notificationPrefs.hideAmountsOnLockScreen ?? true;
    const result = await sendWebPushToUser(store, user.id, {
      title: 'RIVAL 2027 · Test Alert',
      body: hideAmounts
        ? 'Push alerts are active on this device (amounts hidden on lock screen).'
        : 'Push alerts are active on this device for Sunday review reminders and competition milestones.',
      url: '/?tab=settings',
      tag: `test:${Date.now()}`,
      actionTab: 'settings',
    });
    res.json(result);
  });

  // Scheduled Reminder Cron Endpoint (Vercel Cron compatible via CRON_SECRET)
  const handleCronReminders = async (req: Request, res: Response) => {
    const configuredSecret = process.env.CRON_SECRET?.trim();
    const authHeader = req.headers.authorization;
    const bearer = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const headerSecret =
      typeof req.headers['x-cron-secret'] === 'string' ? req.headers['x-cron-secret'] : '';
    const isProd = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);

    if (configuredSecret) {
      if (bearer !== configuredSecret && headerSecret !== configuredSecret) {
        res.status(401).json({ error: 'Unauthorized cron trigger.' });
        return;
      }
    } else if (isProd) {
      res.status(503).json({ error: 'CRON_SECRET must be configured in production.' });
      return;
    }

    await runScheduledReminders(store);
    res.json({ ok: true, ranAt: new Date().toISOString() });
  };
  app.get('/api/cron/reminders', handleCronReminders);
  app.post('/api/cron/reminders', handleCronReminders);

  // Update Profile & Notification Preferences
  app.patch('/api/profile', requireAuth, async (req: AuthedRequest, res) => {
    const parsed = profileUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid profile update' });
      return;
    }
    const updates = parsed.data;
    const userId = req.user!.id;

    const result = await store.mutate((draft) => {
      if (updates.username) {
        const clash = draft.users.find(
          (u) => u.id !== userId && u.username.toLowerCase() === updates.username!.toLowerCase()
        );
        if (clash) return { error: 'Username is already taken.', status: 409 as const };
      }
      const target = draft.users.find((u) => u.id === userId)!;
      if (updates.displayName !== undefined) target.displayName = updates.displayName;
      if (updates.username !== undefined) target.username = updates.username;
      if (updates.bio !== undefined) target.bio = updates.bio;
      if (updates.avatarUrl !== undefined) target.avatarUrl = updates.avatarUrl;
      if (updates.timezone !== undefined) target.timezone = updates.timezone;
      if (updates.preferredCurrency !== undefined)
        target.preferredCurrency = updates.preferredCurrency;
      if (updates.notificationPrefs !== undefined)
        target.notificationPrefs = updates.notificationPrefs;
      target.updatedAt = new Date().toISOString();
      return { status: 200 as const, user: PersistentStore.toPublicUser(target) };
    });

    if ('error' in result) {
      res.status(result.status).json({ error: result.error });
      return;
    }

    res.json({ user: result.user });
  });

  // Rotate Invite Token
  app.post('/api/competitions/:id/rotate-invite', requireAuth, async (req: AuthedRequest, res) => {
    const compId = String(req.params.id);
    const comp = resolveCompetitionForUser(req.user!.id, compId);
    if (!comp) {
      res.status(403).json({ error: 'Not authorized for this competition.' });
      return;
    }
    const newToken = await store.mutate((draft) => {
      const c = draft.competitions.find((row) => row.id === compId)!;
      c.inviteToken = generateInviteToken();
      c.inviteCreatedAt = new Date().toISOString();
      appendAuditLog(draft, {
        competitionId: compId,
        actorUserId: req.user!.id,
        action: 'INVITE_ROTATED',
        entityType: 'competition',
        entityId: compId,
      });
      return c.inviteToken;
    });
    res.json({ inviteToken: newToken });
  });

  // Propose / Update Competition Agreement (enforces dual consent when 2 participants exist)
  app.post('/api/agreement/propose', requireAuth, async (req: AuthedRequest, res) => {
    const parsed = agreementProposalSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid agreement terms' });
      return;
    }
    const compId =
      typeof req.body?.competitionId === 'string' ? req.body.competitionId : undefined;
    const comp = resolveCompetitionForUser(req.user!.id, compId);
    if (!comp) {
      res.status(403).json({ error: 'Not a participant in this competition.' });
      return;
    }

    const data = parsed.data;
    let annualTargetMinor: number;
    let monthlyTargetMinor: number;
    let weeklyTargetMinor: number;
    try {
      annualTargetMinor = majorToMinor(data.annualTargetMajor);
      monthlyTargetMinor = majorToMinor(data.monthlyTargetMajor);
      weeklyTargetMinor = majorToMinor(data.weeklyTargetMajor);
      if (annualTargetMinor <= 0 || monthlyTargetMinor <= 0 || weeklyTargetMinor <= 0) {
        res.status(400).json({ error: 'Targets must be positive amounts.' });
        return;
      }
    } catch {
      res.status(400).json({ error: 'Invalid monetary target values.' });
      return;
    }

    const result = await store.mutate((draft) => {
      const agreement = draft.agreements.find((a) => a.competitionId === comp.id)!;
      const members = draft.participants.filter((p) => p.competitionId === comp.id);
      const nowIso = new Date().toISOString();

      if (members.length < 2) {
        const nextVersion = agreement.activeVersion + 1;
        agreement.activeVersion = nextVersion;
        agreement.annualTargetMinor = annualTargetMinor;
        agreement.monthlyTargetMinor = monthlyTargetMinor;
        agreement.weeklyTargetMinor = weeklyTargetMinor;
        agreement.eligibleCategories = data.eligibleCategories;
        agreement.countSalary = data.countSalary;
        agreement.countBusinessProfits = data.countBusinessProfits;
        agreement.countInvestmentReturns = data.countInvestmentReturns;
        agreement.countGifts = data.countGifts;
        agreement.weeklyDeadlineSundayHour = data.weeklyDeadlineSundayHour;
        agreement.tieBreaker = data.tieBreaker;
        agreement.winnerReward = data.winnerReward;
        agreement.acceptedByUserIds = [req.user!.id];
        agreement.status = 'draft';
        agreement.updatedAt = nowIso;

        draft.agreementVersions.push({
          id: crypto.randomUUID(),
          competitionId: comp.id,
          version: nextVersion,
          summary: data.summary,
          snapshot: {
            summary: data.summary,
            annualTargetMinor,
            monthlyTargetMinor,
            weeklyTargetMinor,
            eligibleCategories: data.eligibleCategories,
            countSalary: data.countSalary,
            countBusinessProfits: data.countBusinessProfits,
            countInvestmentReturns: data.countInvestmentReturns,
            countGifts: data.countGifts,
            weeklyDeadlineSundayHour: data.weeklyDeadlineSundayHour,
            tieBreaker: data.tieBreaker,
            winnerReward: data.winnerReward,
          },
          acceptedByUserIds: [req.user!.id],
          createdByUserId: req.user!.id,
          createdAt: nowIso,
        });
      } else {
        agreement.status = 'pending_amendment';
        agreement.pendingAmendment = {
          proposedByUserId: req.user!.id,
          proposedAt: nowIso,
          summary: data.summary,
          annualTargetMinor,
          monthlyTargetMinor,
          weeklyTargetMinor,
          eligibleCategories: data.eligibleCategories,
          countSalary: data.countSalary,
          countBusinessProfits: data.countBusinessProfits,
          countInvestmentReturns: data.countInvestmentReturns,
          countGifts: data.countGifts,
          weeklyDeadlineSundayHour: data.weeklyDeadlineSundayHour,
          tieBreaker: data.tieBreaker,
          winnerReward: data.winnerReward,
          acceptedByUserIds: [req.user!.id],
        };
        agreement.updatedAt = nowIso;

        const partner = members.find((m) => m.userId !== req.user!.id);
        if (partner) {
          pushNotification(draft, {
            competitionId: comp.id,
            userId: partner.userId,
            type: 'agreement',
            title: 'Agreement Amendment Proposed',
            body: `${req.user!.displayName} proposed: "${data.summary}". Review and sign to activate.`,
            dedupeKey: `agree_prop:${comp.id}:${nowIso}`,
            actionTab: 'settings',
          });
        }
      }

      appendAuditLog(draft, {
        competitionId: comp.id,
        actorUserId: req.user!.id,
        action: members.length < 2 ? 'AGREEMENT_DRAFT_UPDATED' : 'AGREEMENT_AMENDMENT_PROPOSED',
        entityType: 'agreement',
        entityId: agreement.id,
        afterObj: data,
      });

      return agreement;
    });

    void dispatchPendingPushNotifications(store).catch(() => {});
    res.json({ agreement: result });
  });

  // Accept Active Draft or Pending Amendment
  app.post('/api/agreement/accept', requireAuth, async (req: AuthedRequest, res) => {
    const compId =
      typeof req.body?.competitionId === 'string' ? req.body.competitionId : undefined;
    const comp = resolveCompetitionForUser(req.user!.id, compId);
    if (!comp) {
      res.status(403).json({ error: 'Not authorized.' });
      return;
    }

    const result = await store.mutate((draft) => {
      const agreement = draft.agreements.find((a) => a.competitionId === comp.id)!;
      const members = draft.participants.filter((p) => p.competitionId === comp.id);
      const nowIso = new Date().toISOString();

      if (agreement.pendingAmendment) {
        const pa = agreement.pendingAmendment;
        if (!pa.acceptedByUserIds.includes(req.user!.id)) {
          pa.acceptedByUserIds.push(req.user!.id);
        }
        const allSigned = members.every((m) => pa.acceptedByUserIds.includes(m.userId));
        if (allSigned && members.length >= 2) {
          const nextVersion = agreement.activeVersion + 1;
          agreement.activeVersion = nextVersion;
          agreement.annualTargetMinor = pa.annualTargetMinor;
          agreement.monthlyTargetMinor = pa.monthlyTargetMinor;
          agreement.weeklyTargetMinor = pa.weeklyTargetMinor;
          agreement.eligibleCategories = pa.eligibleCategories;
          agreement.countSalary = pa.countSalary;
          agreement.countBusinessProfits = pa.countBusinessProfits;
          agreement.countInvestmentReturns = pa.countInvestmentReturns;
          agreement.countGifts = pa.countGifts;
          agreement.weeklyDeadlineSundayHour = pa.weeklyDeadlineSundayHour;
          agreement.tieBreaker = pa.tieBreaker;
          agreement.winnerReward = pa.winnerReward;
          agreement.acceptedByUserIds = [...pa.acceptedByUserIds];
          agreement.pendingAmendment = null;
          agreement.status = 'active';
          agreement.updatedAt = nowIso;

          draft.agreementVersions.push({
            id: crypto.randomUUID(),
            competitionId: comp.id,
            version: nextVersion,
            summary: pa.summary,
            snapshot: {
              summary: pa.summary,
              annualTargetMinor: pa.annualTargetMinor,
              monthlyTargetMinor: pa.monthlyTargetMinor,
              weeklyTargetMinor: pa.weeklyTargetMinor,
              eligibleCategories: pa.eligibleCategories,
              countSalary: pa.countSalary,
              countBusinessProfits: pa.countBusinessProfits,
              countInvestmentReturns: pa.countInvestmentReturns,
              countGifts: pa.countGifts,
              weeklyDeadlineSundayHour: pa.weeklyDeadlineSundayHour,
              tieBreaker: pa.tieBreaker,
              winnerReward: pa.winnerReward,
            },
            acceptedByUserIds: [...pa.acceptedByUserIds],
            createdByUserId: pa.proposedByUserId,
            createdAt: nowIso,
          });

          for (const inc of draft.incomes) {
            if (inc.competitionId === comp.id && !inc.isDeleted) {
              const ev = evaluateIncomeEligibility({
                sourceNature: inc.sourceNature,
                categorySlug: inc.categorySlug,
                dateReceived: inc.dateReceived,
                isRealized: inc.isRealized,
                agreement,
                competitionYear: comp.year,
              });
              inc.isEligible = ev.isEligible;
              inc.eligibilityReason = ev.reason;
            }
          }

          appendAuditLog(draft, {
            competitionId: comp.id,
            actorUserId: req.user!.id,
            action: 'AGREEMENT_AMENDMENT_RATIFIED',
            entityType: 'agreement',
            entityId: agreement.id,
            afterObj: { version: nextVersion, summary: pa.summary },
          });
        }
      } else {
        if (!agreement.acceptedByUserIds.includes(req.user!.id)) {
          agreement.acceptedByUserIds.push(req.user!.id);
        }
        const allSigned =
          members.length >= 2 && members.every((m) => agreement.acceptedByUserIds.includes(m.userId));
        if (allSigned) {
          agreement.status = 'active';
          const latestVersion = draft.agreementVersions.find(
            (v) => v.competitionId === comp.id && v.version === agreement.activeVersion
          );
          if (latestVersion) latestVersion.acceptedByUserIds = [...agreement.acceptedByUserIds];
        }
        agreement.updatedAt = nowIso;
      }
      return agreement;
    });

    res.json({ agreement: result });
  });

  app.post('/api/agreement/reject', requireAuth, async (req: AuthedRequest, res) => {
    const compId =
      typeof req.body?.competitionId === 'string' ? req.body.competitionId : undefined;
    const comp = resolveCompetitionForUser(req.user!.id, compId);
    if (!comp) {
      res.status(403).json({ error: 'Not authorized.' });
      return;
    }
    const agreement = await store.mutate((draft) => {
      const ag = draft.agreements.find((a) => a.competitionId === comp.id)!;
      if (ag.pendingAmendment) {
        const members = draft.participants.filter((p) => p.competitionId === comp.id);
        ag.pendingAmendment = null;
        ag.status =
          members.length >= 2 && members.every((m) => ag.acceptedByUserIds.includes(m.userId))
            ? 'active'
            : 'draft';
        ag.updatedAt = new Date().toISOString();
        appendAuditLog(draft, {
          competitionId: comp.id,
          actorUserId: req.user!.id,
          action: 'AGREEMENT_AMENDMENT_DECLINED',
          entityType: 'agreement',
          entityId: ag.id,
        });
      }
      return ag;
    });
    res.json({ agreement });
  });

  // Custom Income Category
  app.post('/api/categories', requireAuth, async (req: AuthedRequest, res) => {
    const parsed = categoryCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid category name' });
      return;
    }
    const { competitionId, name } = parsed.data;
    const comp = resolveCompetitionForUser(req.user!.id, competitionId);
    if (!comp) {
      res.status(403).json({ error: 'Not authorized.' });
      return;
    }
    const slug = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '');
    if (!slug) {
      res.status(400).json({ error: 'Invalid category name.' });
      return;
    }

    const result = await store.mutate((draft) => {
      const existing = draft.categories.find(
        (c) => c.competitionId === comp.id && c.slug === slug
      );
      if (existing) return { error: 'Category already exists.', status: 409 as const };
      const created = {
        id: crypto.randomUUID(),
        competitionId: comp.id,
        name,
        slug,
        isDefault: false,
        createdByUserId: req.user!.id,
      };
      draft.categories.push(created);
      const ag = draft.agreements.find((a) => a.competitionId === comp.id);
      if (ag && !ag.eligibleCategories.includes(slug)) {
        ag.eligibleCategories.push(slug);
      }
      return { status: 201 as const, category: created };
    });

    if ('error' in result) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(201).json({ category: result.category });
  });

  // Create Income Record
  app.post('/api/incomes', requireAuth, async (req: AuthedRequest, res) => {
    const parsed = incomeCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid income payload' });
      return;
    }
    const compId =
      typeof req.body?.competitionId === 'string' ? req.body.competitionId : undefined;
    const comp = resolveCompetitionForUser(req.user!.id, compId);
    if (!comp) {
      res.status(403).json({ error: 'Not authorized.' });
      return;
    }

    const data = parsed.data;
    let grossAmountMinor: number;
    let directExpenseMinor: number;
    let exchangeRateMicros: number;
    try {
      grossAmountMinor = majorToMinor(data.grossAmountMajor);
      directExpenseMinor = majorToMinor(data.directExpenseMajor);
      if (grossAmountMinor <= 0) {
        res.status(400).json({ error: 'Gross income amount must be greater than zero.' });
        return;
      }
      if (directExpenseMinor < 0) {
        res.status(400).json({ error: 'Direct expenses cannot be negative.' });
        return;
      }
      const rateFallback =
        store.getState().exchangeRates[data.currency as CurrencyCode] ??
        DEFAULT_EXCHANGE_RATE_MICROS[data.currency as CurrencyCode];
      exchangeRateMicros =
        data.currency === 'NGN'
          ? 1_000_000
          : data.exchangeRateMajor !== undefined && String(data.exchangeRateMajor).trim() !== ''
            ? rateToMicros(data.exchangeRateMajor)
            : rateFallback;
      if (exchangeRateMicros <= 0) {
        res.status(400).json({ error: 'Exchange rate must be greater than zero.' });
        return;
      }
    } catch (e) {
      res.status(400).json({ error: e instanceof Error ? e.message : 'Invalid numeric amount.' });
      return;
    }

    const netAmountMinor = grossAmountMinor - directExpenseMinor;
    const grossNgnMinor = convertToNgnMinor(grossAmountMinor, exchangeRateMicros);
    const directExpenseNgnMinor = convertToNgnMinor(directExpenseMinor, exchangeRateMicros);
    const netNgnMinor = grossNgnMinor - directExpenseNgnMinor;

    const idemKey = data.idempotencyKey;
    const prevLeaderId = getLeaderUserIdForCompetition(store.getState(), comp.id);

    const result = await store.mutate((draft) => {
      if (idemKey && draft.idempotencyKeys[idemKey]) {
        const existing = draft.incomes.find((i) => i.id === draft.idempotencyKeys[idemKey]);
        if (existing) return { status: 200 as const, income: existing, deduplicated: true };
      }

      if (data.paymentReference) {
        const dupRef = draft.incomes.find(
          (i) =>
            !i.isDeleted &&
            i.competitionId === comp.id &&
            i.userId === req.user!.id &&
            i.paymentReference.toLowerCase() === data.paymentReference.toLowerCase() &&
            i.dateReceived === data.dateReceived &&
            i.grossAmountMinor === grossAmountMinor
        );
        if (dupRef) {
          return {
            error:
              'Duplicate entry blocked: an income record with this same payment reference, date, and amount already exists.',
            status: 409 as const,
          };
        }
      }

      const agreement = draft.agreements.find((a) => a.competitionId === comp.id)!;
      const eligibility = evaluateIncomeEligibility({
        sourceNature: data.sourceNature,
        categorySlug: data.categorySlug,
        dateReceived: data.dateReceived,
        isRealized: data.isRealized,
        agreement,
        competitionYear: comp.year,
      });

      const nowIso = new Date().toISOString();
      const record: IncomeRecord = {
        id: crypto.randomUUID(),
        competitionId: comp.id,
        userId: req.user!.id,
        categorySlug: data.categorySlug,
        categoryName: data.categoryName,
        sourceNature: data.sourceNature,
        sourceName: data.sourceName,
        description: data.description,
        isSensitiveDescription: data.isSensitiveDescription,
        currency: data.currency,
        grossAmountMinor,
        directExpenseMinor,
        netAmountMinor,
        exchangeRateMicros,
        conversionDate: data.conversionDate || data.dateReceived,
        grossNgnMinor,
        directExpenseNgnMinor,
        netNgnMinor,
        dateReceived: data.dateReceived,
        weekNumber: eligibility.weekNumber,
        paymentReference: data.paymentReference,
        isRealized: data.isRealized,
        isEligible: eligibility.isEligible,
        eligibilityReason: eligibility.reason,
        acknowledgedByUserId: null,
        acknowledgedAt: null,
        acknowledgmentNote: '',
        isDeleted: false,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      draft.incomes.unshift(record);
      if (data.idempotencyKey) {
        draft.idempotencyKeys[data.idempotencyKey] = record.id;
      }

      appendAuditLog(draft, {
        competitionId: comp.id,
        actorUserId: req.user!.id,
        action: 'INCOME_CREATED',
        entityType: 'income',
        entityId: record.id,
        afterObj: record,
      });

      return { status: 201 as const, income: record, deduplicated: false };
    });

    if ('error' in result) {
      res.status(result.status).json({ error: result.error });
      return;
    }

    const postState = store.getState();
    const newLeaderId = getLeaderUserIdForCompetition(postState, comp.id);
    if (
      newLeaderId &&
      newLeaderId === req.user!.id &&
      newLeaderId !== prevLeaderId &&
      !result.deduplicated
    ) {
      const compParticipants = postState.participants.filter((p) => p.competitionId === comp.id);
      const leaderUser = postState.users.find((u) => u.id === newLeaderId);
      if (leaderUser && compParticipants.length >= 2) {
        await store.mutate((draft) => {
          for (const member of compParticipants) {
            const memberUser = draft.users.find((u) => u.id === member.userId);
            if (!memberUser?.notificationPrefs.milestoneAlerts) continue;
            pushNotification(draft, {
              competitionId: comp.id,
              userId: member.userId,
              type: 'leaderboard',
              title: 'Leaderboard Position Changed',
              body:
                member.userId === newLeaderId
                  ? 'You moved into #1 place on eligible net earnings.'
                  : `${leaderUser.displayName} moved into #1 place on the leaderboard.`,
              dedupeKey: `lead:${comp.id}:${newLeaderId}:${result.income.id}`,
              actionTab: 'leaderboard',
            });
          }
        });
      }
    }

    void dispatchPendingPushNotifications(store).catch(() => {});
    res.status(result.status).json({ income: result.income, deduplicated: result.deduplicated });
  });

  // Update Income Record (Owner only, maintains audit trail)
  app.patch('/api/incomes/:id', requireAuth, async (req: AuthedRequest, res) => {
    const id = String(req.params.id);
    const parsed = incomeCreateSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid update data' });
      return;
    }

    const d = parsed.data;
    let nextGrossMinor: number | undefined;
    let nextExpenseMinor: number | undefined;
    let nextRateMicros: number | undefined;
    try {
      if (d.grossAmountMajor !== undefined) {
        nextGrossMinor = majorToMinor(d.grossAmountMajor);
        if (nextGrossMinor <= 0) {
          res.status(400).json({ error: 'Gross income amount must be greater than zero.' });
          return;
        }
      }
      if (d.directExpenseMajor !== undefined) {
        nextExpenseMinor = majorToMinor(d.directExpenseMajor);
        if (nextExpenseMinor < 0) {
          res.status(400).json({ error: 'Direct expenses cannot be negative.' });
          return;
        }
      }
      if (d.exchangeRateMajor !== undefined && String(d.exchangeRateMajor).trim() !== '') {
        nextRateMicros = rateToMicros(d.exchangeRateMajor);
        if (nextRateMicros <= 0) {
          res.status(400).json({ error: 'Exchange rate must be greater than zero.' });
          return;
        }
      }
    } catch (e) {
      res.status(400).json({ error: e instanceof Error ? e.message : 'Invalid numeric amount.' });
      return;
    }

    const result = await store.mutate((draft) => {
      const record = draft.incomes.find((i) => i.id === id && !i.isDeleted);
      if (!record) return { error: 'Income record not found.', status: 404 as const };
      if (record.userId !== req.user!.id) {
        return {
          error: 'Participant isolation: you can only modify your own financial records.',
          status: 403 as const,
        };
      }

      const before = { ...record };
      if (d.sourceName !== undefined) record.sourceName = d.sourceName;
      if (d.description !== undefined) record.description = d.description;
      if (d.isSensitiveDescription !== undefined)
        record.isSensitiveDescription = d.isSensitiveDescription;
      if (d.categorySlug !== undefined) record.categorySlug = d.categorySlug;
      if (d.categoryName !== undefined) record.categoryName = d.categoryName;
      if (d.sourceNature !== undefined) record.sourceNature = d.sourceNature;
      if (d.dateReceived !== undefined) record.dateReceived = d.dateReceived;
      if (d.conversionDate !== undefined) record.conversionDate = d.conversionDate;
      if (d.paymentReference !== undefined) record.paymentReference = d.paymentReference;
      if (d.isRealized !== undefined) record.isRealized = d.isRealized;
      if (d.currency !== undefined) record.currency = d.currency;

      if (nextGrossMinor !== undefined) record.grossAmountMinor = nextGrossMinor;
      if (nextExpenseMinor !== undefined) record.directExpenseMinor = nextExpenseMinor;
      if (record.currency === 'NGN') {
        record.exchangeRateMicros = 1_000_000;
      } else if (nextRateMicros !== undefined) {
        record.exchangeRateMicros = nextRateMicros;
      }

      record.netAmountMinor = record.grossAmountMinor - record.directExpenseMinor;
      record.grossNgnMinor = convertToNgnMinor(record.grossAmountMinor, record.exchangeRateMicros);
      record.directExpenseNgnMinor = convertToNgnMinor(
        record.directExpenseMinor,
        record.exchangeRateMicros
      );
      record.netNgnMinor = record.grossNgnMinor - record.directExpenseNgnMinor;

      const comp = draft.competitions.find((c) => c.id === record.competitionId)!;
      const agreement = draft.agreements.find((a) => a.competitionId === record.competitionId)!;
      const ev = evaluateIncomeEligibility({
        sourceNature: record.sourceNature,
        categorySlug: record.categorySlug,
        dateReceived: record.dateReceived,
        isRealized: record.isRealized,
        agreement,
        competitionYear: comp.year,
      });
      record.weekNumber = ev.weekNumber;
      record.isEligible = ev.isEligible;
      record.eligibilityReason = ev.reason;
      record.updatedAt = new Date().toISOString();

      if (before.acknowledgedAt && before.netNgnMinor !== record.netNgnMinor) {
        record.acknowledgedByUserId = null;
        record.acknowledgedAt = null;
        record.acknowledgmentNote = '';
      }

      appendAuditLog(draft, {
        competitionId: record.competitionId,
        actorUserId: req.user!.id,
        action: 'INCOME_UPDATED',
        entityType: 'income',
        entityId: record.id,
        beforeObj: before,
        afterObj: record,
      });

      return { status: 200 as const, income: record };
    });

    if ('error' in result) {
      res.status(result.status).json({ error: result.error });
      return;
    }

    res.json({ income: result.income });
  });

  // Soft Delete Income Record (Owner only)
  app.delete('/api/incomes/:id', requireAuth, async (req: AuthedRequest, res) => {
    const id = String(req.params.id);
    const result = await store.mutate((draft) => {
      const record = draft.incomes.find((i) => i.id === id && !i.isDeleted);
      if (!record) return { error: 'Income record not found.', status: 404 as const };
      if (record.userId !== req.user!.id) {
        return {
          error: 'Participant isolation: you can only delete your own records.',
          status: 403 as const,
        };
      }
      const before = { ...record };
      record.isDeleted = true;
      record.updatedAt = new Date().toISOString();
      appendAuditLog(draft, {
        competitionId: record.competitionId,
        actorUserId: req.user!.id,
        action: 'INCOME_DELETED',
        entityType: 'income',
        entityId: record.id,
        beforeObj: before,
      });
      return { status: 200 as const };
    });

    if ('error' in result) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ ok: true });
  });

  // Simple Partner Acknowledgment on Partner's Income Record
  app.post('/api/incomes/:id/acknowledge', requireAuth, async (req: AuthedRequest, res) => {
    const id = String(req.params.id);
    const parsed = incomeAcknowledgeSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid acknowledgment note' });
      return;
    }
    const note = parsed.data.note;

    const result = await store.mutate((draft) => {
      const record = draft.incomes.find((i) => i.id === id && !i.isDeleted);
      if (!record) return { error: 'Income record not found.', status: 404 as const };
      const isMember = draft.participants.some(
        (p) => p.competitionId === record.competitionId && p.userId === req.user!.id
      );
      if (!isMember) return { error: 'Not authorized.', status: 403 as const };
      if (record.userId === req.user!.id) {
        return { error: 'Only your accountability partner can acknowledge this entry.', status: 403 as const };
      }

      const nowIso = new Date().toISOString();
      record.acknowledgedByUserId = req.user!.id;
      record.acknowledgedAt = nowIso;
      record.acknowledgmentNote = note || 'Acknowledged by partner.';
      record.updatedAt = nowIso;

      pushNotification(draft, {
        competitionId: record.competitionId,
        userId: record.userId,
        type: 'acknowledgment',
        title: `Entry Acknowledged: ${record.sourceName}`,
        body: `${req.user!.displayName} acknowledged your recorded entry.`,
        dedupeKey: `ack_inc:${record.id}:${nowIso}`,
        actionTab: 'income',
      });

      appendAuditLog(draft, {
        competitionId: record.competitionId,
        actorUserId: req.user!.id,
        action: 'INCOME_ACKNOWLEDGED',
        entityType: 'income',
        entityId: record.id,
        afterObj: { acknowledgedByUserId: req.user!.id, note: record.acknowledgmentNote },
      });

      return { status: 200 as const, income: record };
    });

    if ('error' in result) {
      res.status(result.status).json({ error: result.error });
      return;
    }

    void dispatchPendingPushNotifications(store).catch(() => {});
    res.json({ income: result.income });
  });

  // Financial Income Targets (automatically measured from eligible recorded income — no manual inflation)
  app.post('/api/goals', requireAuth, async (req: AuthedRequest, res) => {
    const parsed = goalCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid target data' });
      return;
    }
    const compId =
      typeof req.body?.competitionId === 'string' ? req.body.competitionId : undefined;
    const comp = resolveCompetitionForUser(req.user!.id, compId);
    if (!comp) {
      res.status(403).json({ error: 'Not authorized.' });
      return;
    }

    const d = parsed.data;
    let targetAmountMinor: number;
    try {
      targetAmountMinor = majorToMinor(d.targetAmountMajor);
    } catch {
      res.status(400).json({ error: 'Invalid target amount.' });
      return;
    }
    if (targetAmountMinor <= 0) {
      res.status(400).json({ error: 'Target amount must be greater than zero.' });
      return;
    }

    const goal = await store.mutate((draft) => {
      const nowIso = new Date().toISOString();
      const g = {
        id: crypto.randomUUID(),
        competitionId: comp.id,
        userId: req.user!.id,
        isShared: d.isShared,
        type: d.type,
        title: d.title,
        description: d.description,
        targetAmountMinor,
        deadline: d.deadline,
        status: 'active' as const,
        completedAt: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      draft.goals.unshift(g);
      return g;
    });

    res.status(201).json({ goal });
  });

  app.delete('/api/goals/:id', requireAuth, async (req: AuthedRequest, res) => {
    const id = String(req.params.id);
    const result = await store.mutate((draft) => {
      const idx = draft.goals.findIndex((g) => g.id === id);
      if (idx === -1) return { error: 'Goal not found.', status: 404 as const };
      if (draft.goals[idx].userId !== req.user!.id) {
        return { error: 'Only the goal creator can delete this target.', status: 403 as const };
      }
      draft.goals.splice(idx, 1);
      return { status: 200 as const };
    });
    if ('error' in result) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ ok: true });
  });

  // Sunday Weekly Accountability Reviews (8 focused questions + commitments)
  app.post('/api/reviews', requireAuth, async (req: AuthedRequest, res) => {
    const parsed = weeklyReviewSchema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json({ error: parsed.error.issues[0]?.message || 'Complete all 8 accountability questions' });
      return;
    }
    const compId =
      typeof req.body?.competitionId === 'string' ? req.body.competitionId : undefined;
    const comp = resolveCompetitionForUser(req.user!.id, compId);
    if (!comp) {
      res.status(403).json({ error: 'Not authorized.' });
      return;
    }

    const d = parsed.data;
    const weekMeta = get2027Weeks().find((w) => w.weekNumber === d.weekNumber);
    if (!weekMeta) {
      res.status(400).json({ error: 'Invalid 2027 week number.' });
      return;
    }

    let nextWeekTargetMinor: number;
    try {
      nextWeekTargetMinor = majorToMinor(d.q6NextWeekTargetMajor);
      if (nextWeekTargetMinor < 0) {
        res.status(400).json({ error: 'Next week target cannot be negative.' });
        return;
      }
    } catch {
      res.status(400).json({ error: 'Invalid next week target amount.' });
      return;
    }

    const derivedCommitments =
      d.commitments && d.commitments.length > 0
        ? d.commitments
        : d.q7NextWeekActions
            .split(/\r?\n|;/)
            .map((s) => s.trim())
            .filter((s) => s.length >= 2)
            .slice(0, 6);
    const commitments =
      derivedCommitments.length > 0 ? derivedCommitments : [d.q7NextWeekActions.slice(0, 180)];

    const review = await store.mutate((draft) => {
      const existing = draft.reviews.find(
        (r) =>
          r.competitionId === comp.id &&
          r.userId === req.user!.id &&
          r.weekNumber === d.weekNumber
      );

      const weekIncomes = draft.incomes.filter(
        (i) =>
          !i.isDeleted &&
          i.competitionId === comp.id &&
          i.userId === req.user!.id &&
          i.isEligible &&
          i.weekNumber === d.weekNumber
      );
      const recordedNetNgnMinor = weekIncomes.reduce((acc, i) => acc + i.netNgnMinor, 0);
      const recordedExpenseNgnMinor = weekIncomes.reduce(
        (acc, i) => acc + i.directExpenseNgnMinor,
        0
      );
      const nowIso = new Date().toISOString();

      const answers = {
        q1EarnedSummary: d.q1EarnedSummary,
        q2IncomeDrivers: d.q2IncomeDrivers,
        q3WhatWorked: d.q3WhatWorked,
        q4Challenges: d.q4Challenges,
        q5Improvements: d.q5Improvements,
        q6NextWeekTargetMinor: nextWeekTargetMinor,
        q7NextWeekActions: d.q7NextWeekActions,
        q8PartnerSupport: d.q8PartnerSupport,
      };

      if (existing) {
        existing.answers = answers;
        existing.recordedNetNgnMinor = recordedNetNgnMinor;
        existing.recordedExpenseNgnMinor = recordedExpenseNgnMinor;
        existing.commitments = commitments;
        existing.updatedAt = nowIso;
        return existing;
      }

      const reviewId = crypto.randomUUID();
      const created = {
        id: reviewId,
        competitionId: comp.id,
        userId: req.user!.id,
        weekNumber: d.weekNumber,
        weekStart: weekMeta.startDate,
        weekEnd: weekMeta.endDate,
        answers,
        recordedNetNgnMinor,
        recordedExpenseNgnMinor,
        commitments,
        submittedAt: nowIso,
        updatedAt: nowIso,
      };
      draft.reviews.unshift(created);

      for (const text of commitments) {
        draft.commitments.push({
          id: crypto.randomUUID(),
          competitionId: comp.id,
          reviewId,
          userId: req.user!.id,
          text,
          isCompleted: false,
          acknowledgedByPartnerId: null,
          acknowledgedAt: null,
        });
      }

      const partner = draft.participants.find(
        (p) => p.competitionId === comp.id && p.userId !== req.user!.id
      );
      if (partner) {
        const partnerUser = draft.users.find((u) => u.id === partner.userId);
        if (partnerUser?.notificationPrefs.partnerReviewAlerts ?? true) {
          pushNotification(draft, {
            competitionId: comp.id,
            userId: partner.userId,
            type: 'partner_review',
            title: `Week ${d.weekNumber} Sunday Review Submitted`,
            body: `${req.user!.displayName} completed their Sunday review with ${commitments.length} commitment(s) for next week.`,
            dedupeKey: `partner_review:${reviewId}`,
            actionTab: 'reviews',
          });
        }
      }

      return created;
    });

    void dispatchPendingPushNotifications(store).catch(() => {});
    res.status(201).json({ review });
  });

  app.post('/api/commitments/:id/toggle', requireAuth, async (req: AuthedRequest, res) => {
    const id = String(req.params.id);
    const result = await store.mutate((draft) => {
      const c = draft.commitments.find((row) => row.id === id);
      if (!c) return { error: 'Commitment not found.', status: 404 as const };
      if (c.userId !== req.user!.id) {
        return { error: 'Only the commitment owner can mark completion.', status: 403 as const };
      }
      c.isCompleted = !c.isCompleted;
      return { status: 200 as const, commitment: c };
    });
    if ('error' in result) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ commitment: result.commitment });
  });

  app.post('/api/commitments/:id/acknowledge', requireAuth, async (req: AuthedRequest, res) => {
    const id = String(req.params.id);
    const result = await store.mutate((draft) => {
      const c = draft.commitments.find((row) => row.id === id);
      if (!c) return { error: 'Commitment not found.', status: 404 as const };
      if (c.userId === req.user!.id) {
        return { error: 'Your accountability partner must acknowledge this.', status: 403 as const };
      }
      const isMember = draft.participants.some(
        (p) => p.competitionId === c.competitionId && p.userId === req.user!.id
      );
      if (!isMember) return { error: 'Not authorized.', status: 403 as const };
      c.acknowledgedByPartnerId = req.user!.id;
      c.acknowledgedAt = new Date().toISOString();
      pushNotification(draft, {
        competitionId: c.competitionId,
        userId: c.userId,
        type: 'acknowledgment',
        title: 'Weekly Commitment Acknowledged',
        body: `${req.user!.displayName} acknowledged: "${c.text.slice(0, 80)}"`,
        dedupeKey: `ack:${c.id}`,
        actionTab: 'reviews',
      });
      return { status: 200 as const, commitment: c };
    });
    if ('error' in result) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    void dispatchPendingPushNotifications(store).catch(() => {});
    res.json({ commitment: result.commitment });
  });

  // Notifications Read
  app.post('/api/notifications/read', requireAuth, async (req: AuthedRequest, res) => {
    const notificationId = typeof req.body?.id === 'string' ? req.body.id : null;
    await store.mutate((draft) => {
      for (const n of draft.notifications) {
        if (n.userId === req.user!.id && (!notificationId || n.id === notificationId)) {
          n.isRead = true;
        }
      }
    });
    res.json({ ok: true });
  });

  // CSV & JSON Exports (authenticated via Bearer/Cookie only, redacts partner private notes)
  app.get('/api/export/csv', requireAuth, (req: AuthedRequest, res) => {
    const compId =
      typeof req.query.competitionId === 'string' ? req.query.competitionId : undefined;
    const comp = resolveCompetitionForUser(req.user!.id, compId);
    if (!comp) {
      res.status(404).json({ error: 'Competition not found.' });
      return;
    }
    const state = store.getState();
    const usersById: Record<string, UserPublic> = {};
    for (const u of state.users) usersById[u.id] = PersistentStore.toPublicUser(u);
    const compIncomes = sanitizeIncomesForViewer(
      state.incomes.filter((i) => i.competitionId === comp.id),
      req.user!.id
    );
    const csv = buildIncomesCsv(compIncomes, usersById);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="rival-2027-${comp.year}-ledger.csv"`
    );
    res.send(csv);
  });

  app.get('/api/export/json', requireAuth, (req: AuthedRequest, res) => {
    const compId =
      typeof req.query.competitionId === 'string' ? req.query.competitionId : undefined;
    const comp = resolveCompetitionForUser(req.user!.id, compId);
    if (!comp) {
      res.status(404).json({ error: 'Competition not found.' });
      return;
    }
    const state = store.getState();
    const exportBundle = {
      exportedAt: new Date().toISOString(),
      competition: comp,
      agreement: state.agreements.find((a) => a.competitionId === comp.id),
      agreementVersions: state.agreementVersions.filter((v) => v.competitionId === comp.id),
      incomes: sanitizeIncomesForViewer(
        state.incomes.filter((i) => i.competitionId === comp.id && !i.isDeleted),
        req.user!.id
      ),
      goals: state.goals.filter((g) => g.competitionId === comp.id),
      reviews: state.reviews.filter((r) => r.competitionId === comp.id),
      commitments: state.commitments.filter((c) => c.competitionId === comp.id),
    };
    res.setHeader('Content-Type', 'application/json');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="rival-2027-${comp.year}-backup.json"`
    );
    res.json(exportBundle);
  });

  // Delete Own Account (GDPR-safe self-deletion)
  app.delete('/api/account', requireAuth, async (req: AuthedRequest, res) => {
    const userId = req.user!.id;
    await store.mutate((draft) => {
      draft.users = draft.users.filter((u) => u.id !== userId);
      draft.sessions = draft.sessions.filter((s) => s.userId !== userId);
      draft.participants = draft.participants.filter((p) => p.userId !== userId);
      draft.incomes = draft.incomes.filter((i) => i.userId !== userId);
      draft.goals = draft.goals.filter((g) => g.userId !== userId);
      draft.reviews = draft.reviews.filter((r) => r.userId !== userId);
      draft.commitments = draft.commitments.filter((c) => c.userId !== userId);
      draft.notifications = draft.notifications.filter((n) => n.userId !== userId);
      draft.pushSubscriptions = draft.pushSubscriptions.filter((s) => s.userId !== userId);
      draft.passkeys = draft.passkeys.filter((p) => p.userId !== userId);
      draft.webauthnChallenges = draft.webauthnChallenges.filter((c) => c.userId !== userId);
    });
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  // Clean JSON 404 for unknown API endpoints
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  return app;
}
