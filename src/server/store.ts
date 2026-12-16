import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  computeLevelFromXp,
  computeStandings,
  DEFAULT_CATEGORIES,
  DEFAULT_EXCHANGE_RATE_MICROS,
} from '../shared/finance.ts';
import type {
  AchievementDefinition,
  ActivityEvent,
  AgreementVersion,
  AuditLog,
  CommentItem,
  Competition,
  CompetitionAgreement,
  CompetitionParticipant,
  CurrencyCode,
  DailyQuest,
  FinancialGoal,
  IncomeCategory,
  IncomeRecord,
  IncomeStream,
  NotificationItem,
  SharedOpportunity,
  SupportingEvidence,
  UserAchievement,
  UserPublic,
  WeeklyCommitment,
  WeeklyReview,
} from '../shared/types.ts';

export interface StoredUser extends UserPublic {
  passwordHash: string;
  recoveryKeyHash: string;
}

export interface StoredSession {
  id: string;
  userId: string;
  expiresAt: number;
  revoked: boolean;
  createdAt: string;
}

export interface PushSubscriptionRecord {
  id: string;
  userId: string;
  endpoint: string;
  expirationTime: number | null;
  keys: {
    p256dh: string;
    auth: string;
  };
  deviceLabel: string;
  platform: 'android' | 'ios' | 'desktop' | 'unknown';
  createdAt: string;
  updatedAt: string;
}

export interface StoredPasskey {
  id: string;
  userId: string;
  credentialId: string;
  publicKeyB64: string;
  counter: number;
  transports: string[];
  deviceType: string;
  backedUp: boolean;
  label: string;
  createdAt: string;
  lastUsedAt: string | null;
}

export interface WebAuthnChallengeRecord {
  id: string;
  userId: string | null;
  type: 'registration' | 'authentication';
  challenge: string;
  expiresAt: number;
}

export interface DatabaseState {
  users: StoredUser[];
  sessions: StoredSession[];
  competitions: Competition[];
  participants: CompetitionParticipant[];
  agreements: CompetitionAgreement[];
  agreementVersions: AgreementVersion[];
  categories: IncomeCategory[];
  streams: IncomeStream[];
  incomes: IncomeRecord[];
  idempotencyKeys: Record<string, string>; // key -> incomeId
  evidence: SupportingEvidence[];
  goals: FinancialGoal[];
  reviews: WeeklyReview[];
  commitments: WeeklyCommitment[];
  quests: DailyQuest[];
  opportunities: SharedOpportunity[];
  achievements: AchievementDefinition[];
  userAchievements: UserAchievement[];
  comments: CommentItem[];
  notifications: NotificationItem[];
  dispatchedPushIds: string[];
  pushSubscriptions: PushSubscriptionRecord[];
  passkeys: StoredPasskey[];
  webauthnChallenges: WebAuthnChallengeRecord[];
  activities: ActivityEvent[];
  auditLogs: AuditLog[];
  exchangeRates: Record<CurrencyCode, number>;
}

const DEFAULT_STATE = (): DatabaseState => ({
  users: [],
  sessions: [],
  competitions: [],
  participants: [],
  agreements: [],
  agreementVersions: [],
  categories: [],
  streams: [],
  incomes: [],
  idempotencyKeys: {},
  evidence: [],
  goals: [],
  reviews: [],
  commitments: [],
  quests: [],
  opportunities: [],
  achievements: [],
  userAchievements: [],
  comments: [],
  notifications: [],
  dispatchedPushIds: [],
  pushSubscriptions: [],
  passkeys: [],
  webauthnChallenges: [],
  activities: [],
  auditLogs: [],
  exchangeRates: { ...DEFAULT_EXCHANGE_RATE_MICROS },
});

export class PersistentStore {
  private dataDir: string;
  private dbPath: string;
  private uploadsDir: string;
  private state: DatabaseState;
  private writeChain: Promise<void> = Promise.resolve();

  public getDataDir(): string {
    return this.dataDir;
  }

  constructor(customDataDir?: string) {
    this.dataDir = path.resolve(customDataDir || process.env.DATA_DIR || path.join(process.cwd(), 'data'));
    this.dbPath = path.join(this.dataDir, 'rival2027.db.json');
    this.uploadsDir = path.join(this.dataDir, 'uploads');
    fs.mkdirSync(this.dataDir, { recursive: true });
    fs.mkdirSync(this.uploadsDir, { recursive: true });
    this.state = this.load();
  }

  private load(): DatabaseState {
    if (!fs.existsSync(this.dbPath)) {
      const fresh = DEFAULT_STATE();
      this.writeSync(fresh);
      return fresh;
    }
    try {
      const raw = fs.readFileSync(this.dbPath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<DatabaseState>;
      return { ...DEFAULT_STATE(), ...parsed };
    } catch {
      const fresh = DEFAULT_STATE();
      return fresh;
    }
  }

  private writeSync(data: DatabaseState) {
    const tmpPath = `${this.dbPath}.${crypto.randomBytes(6).toString('hex')}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmpPath, this.dbPath);
  }

  public getState(): DatabaseState {
    return this.state;
  }

  public getUploadsDir(): string {
    return this.uploadsDir;
  }

  public async mutate<T>(fn: (draft: DatabaseState) => T | Promise<T>): Promise<T> {
    let result!: T;
    const next = this.writeChain.then(async () => {
      result = await fn(this.state);
      this.writeSync(this.state);
    });
    this.writeChain = next.catch(() => {});
    await next;
    return result;
  }

  public static toPublicUser(u: StoredUser): UserPublic {
    const { passwordHash: _p, recoveryKeyHash: _r, ...pub } = u;
    return pub;
  }

  public static createDefaultAchievements(competitionId: string): AchievementDefinition[] {
    const defs: Array<Omit<AchievementDefinition, 'id' | 'competitionId'>> = [
      {
        code: 'first_income',
        title: 'First Income',
        description: 'Log your first realized eligible income entry.',
        metric: 'net_ngn_minor',
        threshold: 100, // ₦1+
        xpReward: 150,
        iconKey: 'zap',
      },
      {
        code: 'first_10k',
        title: 'First ₦10,000',
        description: 'Reach ₦10,000 in eligible net earnings.',
        metric: 'net_ngn_minor',
        threshold: 1_000_000,
        xpReward: 200,
        iconKey: 'coins',
      },
      {
        code: 'first_50k',
        title: 'First ₦50,000',
        description: 'Reach ₦50,000 in eligible net earnings.',
        metric: 'net_ngn_minor',
        threshold: 5_000_000,
        xpReward: 300,
        iconKey: 'trending-up',
      },
      {
        code: 'first_100k',
        title: 'First ₦100,000',
        description: 'Cross ₦100,000 in eligible net earnings.',
        metric: 'net_ngn_minor',
        threshold: 10_000_000,
        xpReward: 500,
        iconKey: 'award',
      },
      {
        code: 'first_500k',
        title: 'First ₦500,000',
        description: 'Cross ₦500,000 in eligible net earnings.',
        metric: 'net_ngn_minor',
        threshold: 50_000_000,
        xpReward: 1000,
        iconKey: 'flame',
      },
      {
        code: 'million_club',
        title: 'Million Naira Club',
        description: 'Generate ₦1,000,000+ in eligible net earnings.',
        metric: 'net_ngn_minor',
        threshold: 100_000_000,
        xpReward: 2000,
        iconKey: 'crown',
      },
      {
        code: 'seven_day_streak',
        title: 'Seven-Day Consistency',
        description: 'Maintain a 7-day logging or quest completion streak.',
        metric: 'consistency_days',
        threshold: 7,
        xpReward: 350,
        iconKey: 'calendar-check',
      },
      {
        code: 'four_week_streak',
        title: 'Four-Week Consistency',
        description: 'Submit 4 Sunday accountability reviews.',
        metric: 'reviews_submitted',
        threshold: 4,
        xpReward: 600,
        iconKey: 'shield-check',
      },
      {
        code: 'multi_streams',
        title: 'Multiple Income Streams',
        description: 'Operate at least 3 active income streams simultaneously.',
        metric: 'active_streams',
        threshold: 3,
        xpReward: 400,
        iconKey: 'layers',
      },
      {
        code: 'monthly_champion',
        title: 'Monthly Champion',
        description: 'Win 4 weekly rounds in competition scoring.',
        metric: 'weeks_won',
        threshold: 4,
        xpReward: 500,
        iconKey: 'medal',
      },
      {
        code: 'comeback_champion',
        title: 'Comeback Champion',
        description: 'Complete 10 daily income quests with discipline.',
        metric: 'quests_completed',
        threshold: 10,
        xpReward: 450,
        iconKey: 'target',
      },
      {
        code: 'quarterly_champion',
        title: 'Quarterly Champion',
        description: 'Win 13 weekly rounds across the year.',
        metric: 'weeks_won',
        threshold: 13,
        xpReward: 1200,
        iconKey: 'trophy',
      },
      {
        code: 'annual_champion',
        title: 'Annual Champion',
        description: 'Win 26+ weekly rounds across the 52-week battle.',
        metric: 'weeks_won',
        threshold: 26,
        xpReward: 2500,
        iconKey: 'star',
      },
    ];

    return defs.map((d) => ({
      ...d,
      id: crypto.randomUUID(),
      competitionId,
    }));
  }

  public static createDefaultCategories(competitionId: string): IncomeCategory[] {
    return DEFAULT_CATEGORIES.map((c) => ({
      id: crypto.randomUUID(),
      competitionId,
      name: c.name,
      slug: c.slug,
      isDefault: true,
      createdByUserId: null,
    }));
  }
}

export function appendAuditLog(
  draft: DatabaseState,
  params: {
    competitionId: string;
    actorUserId: string;
    action: string;
    entityType: string;
    entityId: string;
    beforeObj?: unknown;
    afterObj?: unknown;
  }
) {
  draft.auditLogs.unshift({
    id: crypto.randomUUID(),
    competitionId: params.competitionId,
    actorUserId: params.actorUserId,
    action: params.action,
    entityType: params.entityType,
    entityId: params.entityId,
    beforeJson: params.beforeObj ? JSON.stringify(params.beforeObj) : null,
    afterJson: params.afterObj ? JSON.stringify(params.afterObj) : null,
    createdAt: new Date().toISOString(),
  });
  if (draft.auditLogs.length > 2000) {
    draft.auditLogs.length = 2000;
  }
}

export function pushNotification(
  draft: DatabaseState,
  params: {
    competitionId: string;
    userId: string;
    type: NotificationItem['type'];
    title: string;
    body: string;
    dedupeKey: string;
    actionTab: string;
  }
) {
  const exists = draft.notifications.some(
    (n) => n.userId === params.userId && n.dedupeKey === params.dedupeKey
  );
  if (exists) return;
  draft.notifications.unshift({
    id: crypto.randomUUID(),
    competitionId: params.competitionId,
    userId: params.userId,
    type: params.type,
    title: params.title,
    body: params.body,
    dedupeKey: params.dedupeKey,
    isRead: false,
    actionTab: params.actionTab,
    createdAt: new Date().toISOString(),
  });
  if (draft.notifications.length > 500) {
    draft.notifications.length = 500;
  }
}

export function pushActivity(
  draft: DatabaseState,
  params: {
    competitionId: string;
    userId: string;
    type: ActivityEvent['type'];
    title: string;
    summary: string;
    isPrivateAmount?: boolean;
  }
) {
  draft.activities.unshift({
    id: crypto.randomUUID(),
    competitionId: params.competitionId,
    userId: params.userId,
    type: params.type,
    title: params.title,
    summary: params.summary,
    reactions: {},
    isPrivateAmount: Boolean(params.isPrivateAmount),
    createdAt: new Date().toISOString(),
  });
  if (draft.activities.length > 500) {
    draft.activities.length = 500;
  }
}

export function evaluateAchievementsForCompetition(draft: DatabaseState, competitionId: string) {
  const agreement = draft.agreements.find((a) => a.competitionId === competitionId);
  if (!agreement) return;
  const compParticipants = draft.participants
    .filter((p) => p.competitionId === competitionId)
    .map((p) => {
      const user = draft.users.find((u) => u.id === p.userId)!;
      return { ...p, user: PersistentStore.toPublicUser(user) };
    })
    .filter((p) => Boolean(p.user));

  const compIncomes = draft.incomes.filter((i) => i.competitionId === competitionId);
  const compStreams = draft.streams.filter((s) => s.competitionId === competitionId);
  const compQuests = draft.quests.filter((q) => q.competitionId === competitionId);
  const compReviews = draft.reviews.filter((r) => r.competitionId === competitionId);

  const { standings } = computeStandings({
    participants: compParticipants,
    incomes: compIncomes,
    streams: compStreams,
    quests: compQuests,
    agreement,
  });

  const defs = draft.achievements.filter((a) => a.competitionId === competitionId);

  for (const s of standings) {
    const userRow = draft.users.find((u) => u.id === s.userId);
    if (!userRow) continue;
    const reviewCount = compReviews.filter((r) => r.userId === s.userId).length;

    for (const def of defs) {
      const alreadyUnlocked = draft.userAchievements.some(
        (ua) => ua.competitionId === competitionId && ua.userId === s.userId && ua.achievementId === def.id
      );
      if (alreadyUnlocked) continue;

      let value = 0;
      if (def.metric === 'net_ngn_minor') value = s.eligibleNetNgnMinor;
      else if (def.metric === 'consistency_days') value = s.currentConsistencyDays;
      else if (def.metric === 'consistency_weeks') value = reviewCount;
      else if (def.metric === 'reviews_submitted') value = reviewCount;
      else if (def.metric === 'active_streams') value = s.activeStreamsCount;
      else if (def.metric === 'weeks_won') value = s.weeksWon;
      else if (def.metric === 'quests_completed') value = s.completedQuestsCount;

      if (value >= def.threshold) {
        draft.userAchievements.push({
          id: crypto.randomUUID(),
          competitionId,
          userId: s.userId,
          achievementId: def.id,
          code: def.code,
          unlockedAt: new Date().toISOString(),
        });
        userRow.xp += def.xpReward;
        userRow.level = computeLevelFromXp(userRow.xp).level;

        pushNotification(draft, {
          competitionId,
          userId: s.userId,
          type: 'milestone',
          title: `Badge Unlocked: ${def.title}`,
          body: `${def.description} (+${def.xpReward} XP)`,
          dedupeKey: `ach:${competitionId}:${s.userId}:${def.code}`,
          actionTab: 'achievements',
        });

        pushActivity(draft, {
          competitionId,
          userId: s.userId,
          type: 'milestone_reached',
          title: `${userRow.displayName} unlocked "${def.title}"`,
          summary: `${def.description} (+${def.xpReward} XP)`,
        });
      }
    }
  }
}
