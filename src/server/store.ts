import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Pool } from 'pg';
import { DEFAULT_CATEGORIES, DEFAULT_EXCHANGE_RATE_MICROS } from '../shared/finance.ts';
import type {
  AgreementVersion,
  AuditLog,
  Competition,
  CompetitionAgreement,
  CompetitionParticipant,
  CurrencyCode,
  FinancialGoal,
  IncomeCategory,
  IncomeRecord,
  NotificationItem,
  NotificationPreferences,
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
  incomes: IncomeRecord[];
  idempotencyKeys: Record<string, string>;
  goals: FinancialGoal[];
  reviews: WeeklyReview[];
  commitments: WeeklyCommitment[];
  notifications: NotificationItem[];
  dispatchedPushIds: string[];
  pushSubscriptions: PushSubscriptionRecord[];
  passkeys: StoredPasskey[];
  webauthnChallenges: WebAuthnChallengeRecord[];
  auditLogs: AuditLog[];
  exchangeRates: Record<CurrencyCode, number>;
}

export interface SqlQueryClient {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  query(text: string, params?: unknown[]): Promise<{ rows: any[] }>;
}

export interface SqlPoolClient extends SqlQueryClient {
  release(): void;
}

export interface SqlPoolLike extends SqlQueryClient {
  connect(): Promise<SqlPoolClient>;
  end(): Promise<void>;
}

export const DEFAULT_STATE = (): DatabaseState => ({
  users: [],
  sessions: [],
  competitions: [],
  participants: [],
  agreements: [],
  agreementVersions: [],
  categories: [],
  incomes: [],
  idempotencyKeys: {},
  goals: [],
  reviews: [],
  commitments: [],
  notifications: [],
  dispatchedPushIds: [],
  pushSubscriptions: [],
  passkeys: [],
  webauthnChallenges: [],
  auditLogs: [],
  exchangeRates: { ...DEFAULT_EXCHANGE_RATE_MICROS },
});

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    recovery_key_hash TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS profiles (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    username TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL,
    avatar_url TEXT NOT NULL DEFAULT '',
    timezone TEXT NOT NULL DEFAULT 'Africa/Lagos',
    preferred_currency TEXT NOT NULL DEFAULT 'NGN',
    bio TEXT NOT NULL DEFAULT '',
    notification_prefs JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at BIGINT NOT NULL,
    revoked BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS competitions (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    year INTEGER NOT NULL,
    tagline TEXT NOT NULL DEFAULT 'Two friends. 52 weeks. One mission.',
    timezone TEXT NOT NULL DEFAULT 'Africa/Lagos',
    base_currency TEXT NOT NULL DEFAULT 'NGN',
    starts_at TIMESTAMPTZ NOT NULL,
    ends_at TIMESTAMPTZ NOT NULL,
    status TEXT NOT NULL,
    max_participants INTEGER NOT NULL DEFAULT 2,
    invite_token TEXT NOT NULL UNIQUE,
    invite_created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS competition_participants (
    id TEXT PRIMARY KEY,
    competition_id TEXT NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    slot INTEGER NOT NULL,
    accent_color TEXT NOT NULL,
    joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (competition_id, user_id),
    UNIQUE (competition_id, slot)
  )`,
  `CREATE TABLE IF NOT EXISTS competition_agreements (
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
    tie_breaker TEXT NOT NULL DEFAULT 'most_weeks_won',
    winner_reward TEXT NOT NULL DEFAULT '',
    accepted_by_user_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
    status TEXT NOT NULL,
    pending_amendment JSONB,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS agreement_versions (
    id TEXT PRIMARY KEY,
    competition_id TEXT NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
    version INTEGER NOT NULL,
    summary TEXT NOT NULL,
    snapshot JSONB NOT NULL,
    accepted_by_user_ids JSONB NOT NULL,
    created_by_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (competition_id, version)
  )`,
  `CREATE TABLE IF NOT EXISTS income_categories (
    id TEXT PRIMARY KEY,
    competition_id TEXT NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    slug TEXT NOT NULL,
    is_default BOOLEAN NOT NULL DEFAULT FALSE,
    created_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    UNIQUE (competition_id, slug)
  )`,
  `CREATE TABLE IF NOT EXISTS exchange_rates (
    base_currency TEXT PRIMARY KEY,
    rate_micros BIGINT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS income_records (
    id TEXT PRIMARY KEY,
    competition_id TEXT NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    category_slug TEXT NOT NULL,
    category_name TEXT NOT NULL,
    source_nature TEXT NOT NULL,
    source_name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    is_sensitive_description BOOLEAN NOT NULL DEFAULT FALSE,
    currency TEXT NOT NULL DEFAULT 'NGN',
    gross_amount_minor BIGINT NOT NULL,
    direct_expense_minor BIGINT NOT NULL DEFAULT 0,
    net_amount_minor BIGINT NOT NULL,
    exchange_rate_micros BIGINT NOT NULL,
    conversion_date TEXT NOT NULL,
    gross_ngn_minor BIGINT NOT NULL,
    direct_expense_ngn_minor BIGINT NOT NULL,
    net_ngn_minor BIGINT NOT NULL,
    date_received TEXT NOT NULL,
    week_number INTEGER,
    payment_reference TEXT NOT NULL DEFAULT '',
    is_realized BOOLEAN NOT NULL DEFAULT TRUE,
    is_eligible BOOLEAN NOT NULL DEFAULT TRUE,
    eligibility_reason TEXT NOT NULL,
    acknowledged_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    acknowledged_at TIMESTAMPTZ,
    acknowledgment_note TEXT NOT NULL DEFAULT '',
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS idempotency_keys (
    idem_key TEXT PRIMARY KEY,
    income_id TEXT NOT NULL REFERENCES income_records(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS financial_goals (
    id TEXT PRIMARY KEY,
    competition_id TEXT NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    is_shared BOOLEAN NOT NULL DEFAULT FALSE,
    type TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    target_amount_minor BIGINT NOT NULL,
    deadline TEXT NOT NULL,
    status TEXT NOT NULL,
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS weekly_reviews (
    id TEXT PRIMARY KEY,
    competition_id TEXT NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    week_number INTEGER NOT NULL,
    week_start TEXT NOT NULL,
    week_end TEXT NOT NULL,
    answers JSONB NOT NULL,
    recorded_net_ngn_minor BIGINT NOT NULL DEFAULT 0,
    recorded_expense_ngn_minor BIGINT NOT NULL DEFAULT 0,
    commitments JSONB NOT NULL DEFAULT '[]'::jsonb,
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (competition_id, user_id, week_number)
  )`,
  `CREATE TABLE IF NOT EXISTS weekly_commitments (
    id TEXT PRIMARY KEY,
    competition_id TEXT NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
    review_id TEXT NOT NULL REFERENCES weekly_reviews(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    text TEXT NOT NULL,
    is_completed BOOLEAN NOT NULL DEFAULT FALSE,
    acknowledged_by_partner_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    acknowledged_at TIMESTAMPTZ
  )`,
  `CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    competition_id TEXT NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type TEXT NOT NULL,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    dedupe_key TEXT NOT NULL,
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    action_tab TEXT NOT NULL DEFAULT 'dashboard',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, dedupe_key)
  )`,
  `CREATE TABLE IF NOT EXISTS dispatched_push_ids (
    notification_id TEXT PRIMARY KEY,
    dispatched_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS push_subscriptions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    endpoint TEXT NOT NULL UNIQUE,
    expiration_time BIGINT,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    device_label TEXT NOT NULL DEFAULT 'Browser',
    platform TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS user_passkeys (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    credential_id TEXT NOT NULL UNIQUE,
    public_key_b64 TEXT NOT NULL,
    counter BIGINT NOT NULL DEFAULT 0,
    transports JSONB NOT NULL DEFAULT '[]'::jsonb,
    device_type TEXT NOT NULL DEFAULT 'singleDevice',
    backed_up BOOLEAN NOT NULL DEFAULT FALSE,
    label TEXT NOT NULL DEFAULT 'Device Passkey',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_used_at TIMESTAMPTZ
  )`,
  `CREATE TABLE IF NOT EXISTS webauthn_challenges (
    id TEXT PRIMARY KEY,
    user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    type TEXT NOT NULL,
    challenge TEXT NOT NULL,
    expires_at BIGINT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    competition_id TEXT NOT NULL,
    actor_user_id TEXT NOT NULL,
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    before_json TEXT,
    after_json TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
];

const LEGACY_MIGRATION_STATEMENTS = [
  `ALTER TABLE profiles ADD COLUMN IF NOT EXISTS notification_prefs JSONB NOT NULL DEFAULT '{}'::jsonb`,
  `ALTER TABLE competition_agreements ADD COLUMN IF NOT EXISTS winner_reward TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE competition_agreements ADD COLUMN IF NOT EXISTS pending_amendment JSONB`,
  `ALTER TABLE income_records ADD COLUMN IF NOT EXISTS is_sensitive_description BOOLEAN NOT NULL DEFAULT FALSE`,
  `ALTER TABLE income_records ADD COLUMN IF NOT EXISTS acknowledged_by_user_id TEXT`,
  `ALTER TABLE income_records ADD COLUMN IF NOT EXISTS acknowledged_at TIMESTAMPTZ`,
  `ALTER TABLE income_records ADD COLUMN IF NOT EXISTS acknowledgment_note TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE income_records ADD COLUMN IF NOT EXISTS is_deleted BOOLEAN NOT NULL DEFAULT FALSE`,
  `ALTER TABLE weekly_reviews ADD COLUMN IF NOT EXISTS recorded_expense_ngn_minor BIGINT NOT NULL DEFAULT 0`,
  `ALTER TABLE weekly_reviews ADD COLUMN IF NOT EXISTS commitments JSONB NOT NULL DEFAULT '[]'::jsonb`,
  `ALTER TABLE push_subscriptions ADD COLUMN IF NOT EXISTS expiration_time BIGINT`,
];

const DEFAULT_NOTIFICATION_PREFS: NotificationPreferences = {
  sundayReminder: true,
  sundayReminderHourLagos: 19,
  deadlineAlerts: true,
  partnerReviewAlerts: true,
  milestoneAlerts: true,
  hideAmountsOnLockScreen: true,
};

function normalizeTieBreaker(val: unknown): CompetitionAgreement['tieBreaker'] {
  if (val === 'verified_first') return 'acknowledged_first';
  if (
    val === 'most_weeks_won' ||
    val === 'earliest_to_target' ||
    val === 'acknowledged_first' ||
    val === 'shared_tie'
  ) {
    return val;
  }
  return 'most_weeks_won';
}

function toIso(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (val instanceof Date) return val.toISOString();
  return String(val);
}

function toNullableIso(val: unknown): string | null {
  if (!val) return null;
  if (val instanceof Date) return val.toISOString();
  return String(val);
}

function parseJson<T>(val: unknown, fallback: T): T {
  if (val === null || val === undefined) return fallback;
  if (typeof val === 'string') {
    try {
      return JSON.parse(val) as T;
    } catch {
      return fallback;
    }
  }
  return val as T;
}

function shouldUseSsl(connectionString: string): boolean {
  const lower = connectionString.toLowerCase();
  if (lower.includes('sslmode=disable')) return false;
  if (lower.includes('localhost') || lower.includes('127.0.0.1')) return false;
  return true;
}

export class PersistentStore {
  private dataDir: string;
  private dbPath: string;
  private pool: SqlPoolLike | null = null;
  private state: DatabaseState = DEFAULT_STATE();
  private writeChain: Promise<void> = Promise.resolve();
  private initialized = false;

  constructor(
    options?: string | { dataDir?: string; databaseUrl?: string; pool?: SqlPoolLike }
  ) {
    const opts = typeof options === 'string' ? { dataDir: options } : options ?? {};
    const isProduction =
      process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);

    this.dataDir = path.resolve(
      opts.dataDir || process.env.DATA_DIR || path.join(process.cwd(), 'data')
    );
    this.dbPath = path.join(this.dataDir, 'rival2027.db.json');

    const dbUrl = opts.databaseUrl ?? process.env.DATABASE_URL?.trim();
    if (opts.pool) {
      this.pool = opts.pool;
    } else if (dbUrl) {
      this.pool = new Pool({
        connectionString: dbUrl,
        ssl: shouldUseSsl(dbUrl) ? { rejectUnauthorized: false } : false,
        max: 5,
      }) as unknown as SqlPoolLike;
    } else if (isProduction) {
      throw new Error(
        'DATABASE_URL environment variable is required in production. Local JSON storage is disabled.'
      );
    } else {
      fs.mkdirSync(this.dataDir, { recursive: true });
      this.state = this.loadLocalJson();
      this.initialized = true;
    }
  }

  public isPostgres(): boolean {
    return this.pool !== null;
  }

  public getDataDir(): string {
    return this.dataDir;
  }

  public getState(): DatabaseState {
    return this.state;
  }

  public async init(): Promise<void> {
    if (this.initialized && !this.pool) return;
    if (!this.pool) {
      this.state = this.loadLocalJson();
      this.initialized = true;
      return;
    }

    const client = await this.pool.connect();
    try {
      if (!this.initialized) {
        for (const stmt of SCHEMA_STATEMENTS) {
          await client.query(stmt);
        }
        for (const stmt of LEGACY_MIGRATION_STATEMENTS) {
          await client.query(stmt).catch(() => {});
        }
        for (const [currency, rate] of Object.entries(DEFAULT_EXCHANGE_RATE_MICROS)) {
          await client.query(
            `INSERT INTO exchange_rates (base_currency, rate_micros) VALUES ($1, $2)
             ON CONFLICT (base_currency) DO NOTHING`,
            [currency, rate]
          );
        }
        this.initialized = true;
      }
      this.state = await this.loadFromPgClient(client);
    } finally {
      client.release();
    }
  }

  public async sync(): Promise<void> {
    if (!this.pool) return;
    if (!this.initialized) {
      await this.init();
      return;
    }
    const client = await this.pool.connect();
    try {
      this.state = await this.loadFromPgClient(client);
    } finally {
      client.release();
    }
  }

  public async close(): Promise<void> {
    if (this.pool) {
      await this.pool.end();
    }
  }

  private loadLocalJson(): DatabaseState {
    if (!fs.existsSync(this.dbPath)) {
      const fresh = DEFAULT_STATE();
      this.writeLocalJsonSync(fresh);
      return fresh;
    }
    try {
      const raw = fs.readFileSync(this.dbPath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<DatabaseState>;
      return { ...DEFAULT_STATE(), ...parsed };
    } catch {
      return DEFAULT_STATE();
    }
  }

  private writeLocalJsonSync(data: DatabaseState) {
    fs.mkdirSync(this.dataDir, { recursive: true });
    const tmpPath = `${this.dbPath}.${crypto.randomBytes(6).toString('hex')}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmpPath, this.dbPath);
  }

  public async mutate<T>(fn: (draft: DatabaseState) => T | Promise<T>): Promise<T> {
    let result!: T;
    const next = this.writeChain.then(async () => {
      if (!this.pool) {
        result = await fn(this.state);
        this.writeLocalJsonSync(this.state);
        return;
      }

      if (!this.initialized) {
        await this.init();
      }

      const client = await this.pool.connect();
      try {
        await client.query('BEGIN');
        const beforeState = await this.loadFromPgClient(client);
        const draft = structuredClone(beforeState);
        result = await fn(draft);
        await this.persistPgDiff(client, beforeState, draft);
        await client.query('COMMIT');
        this.state = draft;
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
      } finally {
        client.release();
      }
    });

    this.writeChain = next.catch(() => {});
    await next;
    return result;
  }

  private async loadFromPgClient(client: SqlQueryClient): Promise<DatabaseState> {
    const [
      usersRes,
      sessionsRes,
      compsRes,
      partsRes,
      agreementsRes,
      versionsRes,
      catsRes,
      incomesRes,
      idemRes,
      goalsRes,
      reviewsRes,
      commitsRes,
      notifsRes,
      dispatchedRes,
      pushSubsRes,
      passkeysRes,
      challengesRes,
      auditRes,
      ratesRes,
    ] = await Promise.all([
      client.query(
        `SELECT u.id, u.email, u.password_hash, u.recovery_key_hash, u.created_at, u.updated_at,
                p.username, p.display_name, p.avatar_url, p.timezone, p.preferred_currency, p.bio, p.notification_prefs
         FROM users u
         JOIN profiles p ON p.user_id = u.id
         ORDER BY u.created_at ASC`
      ),
      client.query(`SELECT id, user_id, expires_at, revoked, created_at FROM sessions`),
      client.query(
        `SELECT id, name, year, tagline, timezone, base_currency, starts_at, ends_at, status,
                max_participants, invite_token, invite_created_at, created_by_user_id, created_at
         FROM competitions ORDER BY created_at ASC`
      ),
      client.query(
        `SELECT id, competition_id, user_id, slot, accent_color, joined_at
         FROM competition_participants ORDER BY slot ASC`
      ),
      client.query(
        `SELECT id, competition_id, active_version, annual_target_minor, monthly_target_minor,
                weekly_target_minor, eligible_categories, count_salary, count_business_profits,
                count_investment_returns, count_gifts, weekly_deadline_sunday_hour, scoring_metric,
                tie_breaker, winner_reward, accepted_by_user_ids, status, pending_amendment, updated_at
         FROM competition_agreements`
      ),
      client.query(
        `SELECT id, competition_id, version, summary, snapshot, accepted_by_user_ids, created_by_user_id, created_at
         FROM agreement_versions ORDER BY version DESC`
      ),
      client.query(
        `SELECT id, competition_id, name, slug, is_default, created_by_user_id FROM income_categories`
      ),
      client.query(
        `SELECT id, competition_id, user_id, category_slug, category_name, source_nature, source_name,
                description, is_sensitive_description, currency, gross_amount_minor, direct_expense_minor,
                net_amount_minor, exchange_rate_micros, conversion_date, gross_ngn_minor,
                direct_expense_ngn_minor, net_ngn_minor, date_received, week_number, payment_reference,
                is_realized, is_eligible, eligibility_reason, acknowledged_by_user_id, acknowledged_at,
                acknowledgment_note, is_deleted, created_at, updated_at
         FROM income_records ORDER BY date_received DESC, created_at DESC`
      ),
      client.query(`SELECT idem_key, income_id FROM idempotency_keys`),
      client.query(
        `SELECT id, competition_id, user_id, is_shared, type, title, description, target_amount_minor,
                deadline, status, completed_at, created_at, updated_at
         FROM financial_goals ORDER BY created_at DESC`
      ),
      client.query(
        `SELECT id, competition_id, user_id, week_number, week_start, week_end, answers,
                recorded_net_ngn_minor, recorded_expense_ngn_minor, commitments, submitted_at, updated_at
         FROM weekly_reviews ORDER BY week_number DESC, submitted_at DESC`
      ),
      client.query(
        `SELECT id, competition_id, review_id, user_id, text, is_completed, acknowledged_by_partner_id, acknowledged_at
         FROM weekly_commitments`
      ),
      client.query(
        `SELECT id, competition_id, user_id, type, title, body, dedupe_key, is_read, action_tab, created_at
         FROM notifications ORDER BY created_at DESC`
      ),
      client.query(`SELECT notification_id FROM dispatched_push_ids`),
      client.query(
        `SELECT id, user_id, endpoint, expiration_time, p256dh, auth, device_label, platform, created_at, updated_at
         FROM push_subscriptions`
      ),
      client.query(
        `SELECT id, user_id, credential_id, public_key_b64, counter, transports, device_type, backed_up, label, created_at, last_used_at
         FROM user_passkeys`
      ),
      client.query(`SELECT id, user_id, type, challenge, expires_at FROM webauthn_challenges`),
      client.query(
        `SELECT id, competition_id, actor_user_id, action, entity_type, entity_id, before_json, after_json, created_at
         FROM audit_logs ORDER BY created_at DESC LIMIT 2000`
      ),
      client.query(`SELECT base_currency, rate_micros FROM exchange_rates`),
    ]);

    const exchangeRates: Record<CurrencyCode, number> = { ...DEFAULT_EXCHANGE_RATE_MICROS };
    for (const r of ratesRes.rows) {
      exchangeRates[r.base_currency as CurrencyCode] = Number(r.rate_micros);
    }

    const idempotencyKeys: Record<string, string> = {};
    for (const row of idemRes.rows) {
      idempotencyKeys[String(row.idem_key)] = String(row.income_id);
    }

    return {
      users: usersRes.rows.map((r) => ({
        id: String(r.id),
        email: String(r.email),
        passwordHash: String(r.password_hash),
        recoveryKeyHash: String(r.recovery_key_hash),
        username: String(r.username),
        displayName: String(r.display_name),
        avatarUrl: String(r.avatar_url ?? ''),
        timezone: String(r.timezone ?? 'Africa/Lagos'),
        preferredCurrency: (r.preferred_currency ?? 'NGN') as CurrencyCode,
        bio: String(r.bio ?? ''),
        notificationPrefs: {
          ...DEFAULT_NOTIFICATION_PREFS,
          ...parseJson<Partial<NotificationPreferences>>(r.notification_prefs, {}),
        },
        createdAt: toIso(r.created_at),
        updatedAt: toIso(r.updated_at),
      })),
      sessions: sessionsRes.rows.map((r) => ({
        id: String(r.id),
        userId: String(r.user_id),
        expiresAt: Number(r.expires_at),
        revoked: Boolean(r.revoked),
        createdAt: toIso(r.created_at),
      })),
      competitions: compsRes.rows.map((r) => ({
        id: String(r.id),
        name: String(r.name),
        year: Number(r.year),
        tagline: String(r.tagline),
        timezone: String(r.timezone),
        baseCurrency: String(r.base_currency) as CurrencyCode,
        startsAt: toIso(r.starts_at),
        endsAt: toIso(r.ends_at),
        status: r.status as Competition['status'],
        maxParticipants: Number(r.max_participants),
        inviteToken: String(r.invite_token),
        inviteCreatedAt: toIso(r.invite_created_at),
        createdByUserId: String(r.created_by_user_id),
        createdAt: toIso(r.created_at),
      })),
      participants: partsRes.rows.map((r) => ({
        id: String(r.id),
        competitionId: String(r.competition_id),
        userId: String(r.user_id),
        slot: Number(r.slot) as 1 | 2,
        accentColor: String(r.accent_color),
        joinedAt: toIso(r.joined_at),
      })),
      agreements: agreementsRes.rows.map((r) => ({
        id: String(r.id),
        competitionId: String(r.competition_id),
        activeVersion: Number(r.active_version),
        annualTargetMinor: Number(r.annual_target_minor),
        monthlyTargetMinor: Number(r.monthly_target_minor),
        weeklyTargetMinor: Number(r.weekly_target_minor),
        eligibleCategories: parseJson<string[]>(r.eligible_categories, []),
        countSalary: Boolean(r.count_salary),
        countBusinessProfits: Boolean(r.count_business_profits),
        countInvestmentReturns: Boolean(r.count_investment_returns),
        countGifts: Boolean(r.count_gifts),
        weeklyDeadlineSundayHour: Number(r.weekly_deadline_sunday_hour),
        scoringMetric: 'net_eligible_ngn',
        tieBreaker: normalizeTieBreaker(r.tie_breaker),
        winnerReward: String(r.winner_reward ?? ''),
        acceptedByUserIds: parseJson<string[]>(r.accepted_by_user_ids, []),
        status: (r.status as CompetitionAgreement['status']) || 'draft',
        pendingAmendment: parseJson<CompetitionAgreement['pendingAmendment']>(
          r.pending_amendment,
          null
        ),
        updatedAt: toIso(r.updated_at),
      })),
      agreementVersions: versionsRes.rows.map((r) => ({
        id: String(r.id),
        competitionId: String(r.competition_id),
        version: Number(r.version),
        summary: String(r.summary),
        snapshot: parseJson<AgreementVersion['snapshot']>(r.snapshot, {} as AgreementVersion['snapshot']),
        acceptedByUserIds: parseJson<string[]>(r.accepted_by_user_ids, []),
        createdByUserId: String(r.created_by_user_id),
        createdAt: toIso(r.created_at),
      })),
      categories: catsRes.rows.map((r) => ({
        id: String(r.id),
        competitionId: String(r.competition_id),
        name: String(r.name),
        slug: String(r.slug),
        isDefault: Boolean(r.is_default),
        createdByUserId: r.created_by_user_id ? String(r.created_by_user_id) : null,
      })),
      incomes: incomesRes.rows.map((r) => ({
        id: String(r.id),
        competitionId: String(r.competition_id),
        userId: String(r.user_id),
        categorySlug: String(r.category_slug),
        categoryName: String(r.category_name),
        sourceNature: r.source_nature as IncomeRecord['sourceNature'],
        sourceName: String(r.source_name),
        description: String(r.description ?? ''),
        isSensitiveDescription: Boolean(r.is_sensitive_description),
        currency: String(r.currency) as CurrencyCode,
        grossAmountMinor: Number(r.gross_amount_minor),
        directExpenseMinor: Number(r.direct_expense_minor),
        netAmountMinor: Number(r.net_amount_minor),
        exchangeRateMicros: Number(r.exchange_rate_micros),
        conversionDate: String(r.conversion_date),
        grossNgnMinor: Number(r.gross_ngn_minor),
        directExpenseNgnMinor: Number(r.direct_expense_ngn_minor),
        netNgnMinor: Number(r.net_ngn_minor),
        dateReceived: String(r.date_received),
        weekNumber: r.week_number === null || r.week_number === undefined ? null : Number(r.week_number),
        paymentReference: String(r.payment_reference ?? ''),
        isRealized: Boolean(r.is_realized),
        isEligible: Boolean(r.is_eligible),
        eligibilityReason: String(r.eligibility_reason),
        acknowledgedByUserId: r.acknowledged_by_user_id ? String(r.acknowledged_by_user_id) : null,
        acknowledgedAt: toNullableIso(r.acknowledged_at),
        acknowledgmentNote: String(r.acknowledgment_note ?? ''),
        isDeleted: Boolean(r.is_deleted),
        createdAt: toIso(r.created_at),
        updatedAt: toIso(r.updated_at),
      })),
      idempotencyKeys,
      goals: goalsRes.rows.map((r) => ({
        id: String(r.id),
        competitionId: String(r.competition_id),
        userId: String(r.user_id),
        isShared: Boolean(r.is_shared),
        type: r.type as FinancialGoal['type'],
        title: String(r.title),
        description: String(r.description ?? ''),
        targetAmountMinor: Number(r.target_amount_minor),
        deadline: String(r.deadline),
        status: r.status as FinancialGoal['status'],
        completedAt: toNullableIso(r.completed_at),
        createdAt: toIso(r.created_at),
        updatedAt: toIso(r.updated_at),
      })),
      reviews: reviewsRes.rows.map((r) => ({
        id: String(r.id),
        competitionId: String(r.competition_id),
        userId: String(r.user_id),
        weekNumber: Number(r.week_number),
        weekStart: String(r.week_start),
        weekEnd: String(r.week_end),
        answers: parseJson<WeeklyReview['answers']>(r.answers, {} as WeeklyReview['answers']),
        recordedNetNgnMinor: Number(r.recorded_net_ngn_minor),
        recordedExpenseNgnMinor: Number(r.recorded_expense_ngn_minor),
        commitments: parseJson<string[]>(r.commitments, []),
        submittedAt: toIso(r.submitted_at),
        updatedAt: toIso(r.updated_at),
      })),
      commitments: commitsRes.rows.map((r) => ({
        id: String(r.id),
        competitionId: String(r.competition_id),
        reviewId: String(r.review_id),
        userId: String(r.user_id),
        text: String(r.text),
        isCompleted: Boolean(r.is_completed),
        acknowledgedByPartnerId: r.acknowledged_by_partner_id
          ? String(r.acknowledged_by_partner_id)
          : null,
        acknowledgedAt: toNullableIso(r.acknowledged_at),
      })),
      notifications: notifsRes.rows.map((r) => ({
        id: String(r.id),
        competitionId: String(r.competition_id),
        userId: String(r.user_id),
        type: r.type as NotificationItem['type'],
        title: String(r.title),
        body: String(r.body),
        dedupeKey: String(r.dedupe_key),
        isRead: Boolean(r.is_read),
        actionTab: String(r.action_tab),
        createdAt: toIso(r.created_at),
      })),
      dispatchedPushIds: dispatchedRes.rows.map((r) => String(r.notification_id)),
      pushSubscriptions: pushSubsRes.rows.map((r) => ({
        id: String(r.id),
        userId: String(r.user_id),
        endpoint: String(r.endpoint),
        expirationTime:
          r.expiration_time === null || r.expiration_time === undefined
            ? null
            : Number(r.expiration_time),
        keys: {
          p256dh: String(r.p256dh),
          auth: String(r.auth),
        },
        deviceLabel: String(r.device_label),
        platform: r.platform as PushSubscriptionRecord['platform'],
        createdAt: toIso(r.created_at),
        updatedAt: toIso(r.updated_at),
      })),
      passkeys: passkeysRes.rows.map((r) => ({
        id: String(r.id),
        userId: String(r.user_id),
        credentialId: String(r.credential_id),
        publicKeyB64: String(r.public_key_b64),
        counter: Number(r.counter),
        transports: parseJson<string[]>(r.transports, []),
        deviceType: String(r.device_type),
        backedUp: Boolean(r.backed_up),
        label: String(r.label),
        createdAt: toIso(r.created_at),
        lastUsedAt: toNullableIso(r.last_used_at),
      })),
      webauthnChallenges: challengesRes.rows.map((r) => ({
        id: String(r.id),
        userId: r.user_id ? String(r.user_id) : null,
        type: r.type as 'registration' | 'authentication',
        challenge: String(r.challenge),
        expiresAt: Number(r.expires_at),
      })),
      auditLogs: auditRes.rows.map((r) => ({
        id: String(r.id),
        competitionId: String(r.competition_id),
        actorUserId: String(r.actor_user_id),
        action: String(r.action),
        entityType: String(r.entity_type),
        entityId: String(r.entity_id),
        beforeJson: r.before_json ? String(r.before_json) : null,
        afterJson: r.after_json ? String(r.after_json) : null,
        createdAt: toIso(r.created_at),
      })),
      exchangeRates,
    };
  }

  private async syncTableById<T extends { id: string }>(
    client: SqlQueryClient,
    beforeList: T[],
    afterList: T[],
    upsertFn: (item: T) => Promise<void>,
    deleteFn: (id: string) => Promise<void>
  ) {
    const beforeMap = new Map(beforeList.map((x) => [x.id, JSON.stringify(x)]));
    const afterIds = new Set(afterList.map((x) => x.id));

    for (const item of afterList) {
      const prevJson = beforeMap.get(item.id);
      if (prevJson !== JSON.stringify(item)) {
        await upsertFn(item);
      }
    }
    for (const prev of beforeList) {
      if (!afterIds.has(prev.id)) {
        await deleteFn(prev.id);
      }
    }
  }

  private async persistPgDiff(
    client: SqlQueryClient,
    before: DatabaseState,
    after: DatabaseState
  ): Promise<void> {
    // 1. Users + Profiles (delete cascades on users; upsert users before children)
    await this.syncTableById(
      client,
      before.users,
      after.users,
      async (u) => {
        await client.query(
          `INSERT INTO users (id, email, password_hash, recovery_key_hash, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT (id) DO UPDATE SET
             email = EXCLUDED.email,
             password_hash = EXCLUDED.password_hash,
             recovery_key_hash = EXCLUDED.recovery_key_hash,
             updated_at = EXCLUDED.updated_at`,
          [u.id, u.email, u.passwordHash, u.recoveryKeyHash, u.createdAt, u.updatedAt]
        );
        await client.query(
          `INSERT INTO profiles (user_id, username, display_name, avatar_url, timezone, preferred_currency, bio, notification_prefs, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9)
           ON CONFLICT (user_id) DO UPDATE SET
             username = EXCLUDED.username,
             display_name = EXCLUDED.display_name,
             avatar_url = EXCLUDED.avatar_url,
             timezone = EXCLUDED.timezone,
             preferred_currency = EXCLUDED.preferred_currency,
             bio = EXCLUDED.bio,
             notification_prefs = EXCLUDED.notification_prefs,
             updated_at = EXCLUDED.updated_at`,
          [
            u.id,
            u.username,
            u.displayName,
            u.avatarUrl,
            u.timezone,
            u.preferredCurrency,
            u.bio,
            JSON.stringify(u.notificationPrefs),
            u.updatedAt,
          ]
        );
      },
      async (id) => {
        await client.query(`DELETE FROM users WHERE id = $1`, [id]);
      }
    );

    // 2. Sessions
    await this.syncTableById(
      client,
      before.sessions,
      after.sessions,
      async (s) => {
        await client.query(
          `INSERT INTO sessions (id, user_id, expires_at, revoked, created_at)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (id) DO UPDATE SET
             expires_at = EXCLUDED.expires_at,
             revoked = EXCLUDED.revoked`,
          [s.id, s.userId, s.expiresAt, s.revoked, s.createdAt]
        );
      },
      async (id) => {
        await client.query(`DELETE FROM sessions WHERE id = $1`, [id]);
      }
    );

    // 3. Competitions
    await this.syncTableById(
      client,
      before.competitions,
      after.competitions,
      async (c) => {
        await client.query(
          `INSERT INTO competitions (id, name, year, tagline, timezone, base_currency, starts_at, ends_at, status, max_participants, invite_token, invite_created_at, created_by_user_id, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
           ON CONFLICT (id) DO UPDATE SET
             name = EXCLUDED.name,
             status = EXCLUDED.status,
             invite_token = EXCLUDED.invite_token,
             invite_created_at = EXCLUDED.invite_created_at`,
          [
            c.id,
            c.name,
            c.year,
            c.tagline,
            c.timezone,
            c.baseCurrency,
            c.startsAt,
            c.endsAt,
            c.status,
            c.maxParticipants,
            c.inviteToken,
            c.inviteCreatedAt,
            c.createdByUserId,
            c.createdAt,
          ]
        );
      },
      async (id) => {
        await client.query(`DELETE FROM competitions WHERE id = $1`, [id]);
      }
    );

    // 4. Participants
    await this.syncTableById(
      client,
      before.participants,
      after.participants,
      async (p) => {
        await client.query(
          `INSERT INTO competition_participants (id, competition_id, user_id, slot, accent_color, joined_at)
           VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT (id) DO UPDATE SET slot = EXCLUDED.slot, accent_color = EXCLUDED.accent_color`,
          [p.id, p.competitionId, p.userId, p.slot, p.accentColor, p.joinedAt]
        );
      },
      async (id) => {
        await client.query(`DELETE FROM competition_participants WHERE id = $1`, [id]);
      }
    );

    // 5. Agreements & Versions
    await this.syncTableById(
      client,
      before.agreements,
      after.agreements,
      async (a) => {
        await client.query(
          `INSERT INTO competition_agreements (id, competition_id, active_version, annual_target_minor, monthly_target_minor, weekly_target_minor, eligible_categories, count_salary, count_business_profits, count_investment_returns, count_gifts, weekly_deadline_sunday_hour, scoring_metric, tie_breaker, winner_reward, accepted_by_user_ids, status, pending_amendment, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10, $11, $12, $13, $14, $15, $16::jsonb, $17, $18::jsonb, $19)
           ON CONFLICT (id) DO UPDATE SET
             active_version = EXCLUDED.active_version,
             annual_target_minor = EXCLUDED.annual_target_minor,
             monthly_target_minor = EXCLUDED.monthly_target_minor,
             weekly_target_minor = EXCLUDED.weekly_target_minor,
             eligible_categories = EXCLUDED.eligible_categories,
             count_salary = EXCLUDED.count_salary,
             count_business_profits = EXCLUDED.count_business_profits,
             count_investment_returns = EXCLUDED.count_investment_returns,
             count_gifts = EXCLUDED.count_gifts,
             weekly_deadline_sunday_hour = EXCLUDED.weekly_deadline_sunday_hour,
             tie_breaker = EXCLUDED.tie_breaker,
             winner_reward = EXCLUDED.winner_reward,
             accepted_by_user_ids = EXCLUDED.accepted_by_user_ids,
             status = EXCLUDED.status,
             pending_amendment = EXCLUDED.pending_amendment,
             updated_at = EXCLUDED.updated_at`,
          [
            a.id,
            a.competitionId,
            a.activeVersion,
            a.annualTargetMinor,
            a.monthlyTargetMinor,
            a.weeklyTargetMinor,
            JSON.stringify(a.eligibleCategories),
            a.countSalary,
            a.countBusinessProfits,
            a.countInvestmentReturns,
            a.countGifts,
            a.weeklyDeadlineSundayHour,
            a.scoringMetric,
            a.tieBreaker,
            a.winnerReward,
            JSON.stringify(a.acceptedByUserIds),
            a.status,
            a.pendingAmendment ? JSON.stringify(a.pendingAmendment) : null,
            a.updatedAt,
          ]
        );
      },
      async (id) => {
        await client.query(`DELETE FROM competition_agreements WHERE id = $1`, [id]);
      }
    );

    await this.syncTableById(
      client,
      before.agreementVersions,
      after.agreementVersions,
      async (v) => {
        await client.query(
          `INSERT INTO agreement_versions (id, competition_id, version, summary, snapshot, accepted_by_user_ids, created_by_user_id, created_at)
           VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7, $8)
           ON CONFLICT (id) DO UPDATE SET accepted_by_user_ids = EXCLUDED.accepted_by_user_ids`,
          [
            v.id,
            v.competitionId,
            v.version,
            v.summary,
            JSON.stringify(v.snapshot),
            JSON.stringify(v.acceptedByUserIds),
            v.createdByUserId,
            v.createdAt,
          ]
        );
      },
      async (id) => {
        await client.query(`DELETE FROM agreement_versions WHERE id = $1`, [id]);
      }
    );

    // 6. Income Categories
    await this.syncTableById(
      client,
      before.categories,
      after.categories,
      async (c) => {
        await client.query(
          `INSERT INTO income_categories (id, competition_id, name, slug, is_default, created_by_user_id)
           VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name`,
          [c.id, c.competitionId, c.name, c.slug, c.isDefault, c.createdByUserId]
        );
      },
      async (id) => {
        await client.query(`DELETE FROM income_categories WHERE id = $1`, [id]);
      }
    );

    // 7. Incomes
    await this.syncTableById(
      client,
      before.incomes,
      after.incomes,
      async (i) => {
        await client.query(
          `INSERT INTO income_records (id, competition_id, user_id, category_slug, category_name, source_nature, source_name, description, is_sensitive_description, currency, gross_amount_minor, direct_expense_minor, net_amount_minor, exchange_rate_micros, conversion_date, gross_ngn_minor, direct_expense_ngn_minor, net_ngn_minor, date_received, week_number, payment_reference, is_realized, is_eligible, eligibility_reason, acknowledged_by_user_id, acknowledged_at, acknowledgment_note, is_deleted, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26, $27, $28, $29, $30)
           ON CONFLICT (id) DO UPDATE SET
             category_slug = EXCLUDED.category_slug,
             category_name = EXCLUDED.category_name,
             source_nature = EXCLUDED.source_nature,
             source_name = EXCLUDED.source_name,
             description = EXCLUDED.description,
             is_sensitive_description = EXCLUDED.is_sensitive_description,
             currency = EXCLUDED.currency,
             gross_amount_minor = EXCLUDED.gross_amount_minor,
             direct_expense_minor = EXCLUDED.direct_expense_minor,
             net_amount_minor = EXCLUDED.net_amount_minor,
             exchange_rate_micros = EXCLUDED.exchange_rate_micros,
             conversion_date = EXCLUDED.conversion_date,
             gross_ngn_minor = EXCLUDED.gross_ngn_minor,
             direct_expense_ngn_minor = EXCLUDED.direct_expense_ngn_minor,
             net_ngn_minor = EXCLUDED.net_ngn_minor,
             date_received = EXCLUDED.date_received,
             week_number = EXCLUDED.week_number,
             payment_reference = EXCLUDED.payment_reference,
             is_realized = EXCLUDED.is_realized,
             is_eligible = EXCLUDED.is_eligible,
             eligibility_reason = EXCLUDED.eligibility_reason,
             acknowledged_by_user_id = EXCLUDED.acknowledged_by_user_id,
             acknowledged_at = EXCLUDED.acknowledged_at,
             acknowledgment_note = EXCLUDED.acknowledgment_note,
             is_deleted = EXCLUDED.is_deleted,
             updated_at = EXCLUDED.updated_at`,
          [
            i.id,
            i.competitionId,
            i.userId,
            i.categorySlug,
            i.categoryName,
            i.sourceNature,
            i.sourceName,
            i.description,
            i.isSensitiveDescription,
            i.currency,
            i.grossAmountMinor,
            i.directExpenseMinor,
            i.netAmountMinor,
            i.exchangeRateMicros,
            i.conversionDate,
            i.grossNgnMinor,
            i.directExpenseNgnMinor,
            i.netNgnMinor,
            i.dateReceived,
            i.weekNumber,
            i.paymentReference,
            i.isRealized,
            i.isEligible,
            i.eligibilityReason,
            i.acknowledgedByUserId,
            i.acknowledgedAt,
            i.acknowledgmentNote,
            i.isDeleted,
            i.createdAt,
            i.updatedAt,
          ]
        );
      },
      async (id) => {
        await client.query(`DELETE FROM income_records WHERE id = $1`, [id]);
      }
    );

    // 8. Idempotency keys
    for (const [k, incomeId] of Object.entries(after.idempotencyKeys)) {
      if (before.idempotencyKeys[k] !== incomeId) {
        await client.query(
          `INSERT INTO idempotency_keys (idem_key, income_id) VALUES ($1, $2)
           ON CONFLICT (idem_key) DO NOTHING`,
          [k, incomeId]
        );
      }
    }

    // 9. Goals
    await this.syncTableById(
      client,
      before.goals,
      after.goals,
      async (g) => {
        await client.query(
          `INSERT INTO financial_goals (id, competition_id, user_id, is_shared, type, title, description, target_amount_minor, deadline, status, completed_at, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
           ON CONFLICT (id) DO UPDATE SET
             title = EXCLUDED.title,
             description = EXCLUDED.description,
             target_amount_minor = EXCLUDED.target_amount_minor,
             deadline = EXCLUDED.deadline,
             status = EXCLUDED.status,
             completed_at = EXCLUDED.completed_at,
             updated_at = EXCLUDED.updated_at`,
          [
            g.id,
            g.competitionId,
            g.userId,
            g.isShared,
            g.type,
            g.title,
            g.description,
            g.targetAmountMinor,
            g.deadline,
            g.status,
            g.completedAt,
            g.createdAt,
            g.updatedAt,
          ]
        );
      },
      async (id) => {
        await client.query(`DELETE FROM financial_goals WHERE id = $1`, [id]);
      }
    );

    // 10. Reviews & Commitments
    await this.syncTableById(
      client,
      before.reviews,
      after.reviews,
      async (r) => {
        await client.query(
          `INSERT INTO weekly_reviews (id, competition_id, user_id, week_number, week_start, week_end, answers, recorded_net_ngn_minor, recorded_expense_ngn_minor, commitments, submitted_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10::jsonb, $11, $12)
           ON CONFLICT (id) DO UPDATE SET
             answers = EXCLUDED.answers,
             recorded_net_ngn_minor = EXCLUDED.recorded_net_ngn_minor,
             recorded_expense_ngn_minor = EXCLUDED.recorded_expense_ngn_minor,
             commitments = EXCLUDED.commitments,
             updated_at = EXCLUDED.updated_at`,
          [
            r.id,
            r.competitionId,
            r.userId,
            r.weekNumber,
            r.weekStart,
            r.weekEnd,
            JSON.stringify(r.answers),
            r.recordedNetNgnMinor,
            r.recordedExpenseNgnMinor,
            JSON.stringify(r.commitments),
            r.submittedAt,
            r.updatedAt,
          ]
        );
      },
      async (id) => {
        await client.query(`DELETE FROM weekly_reviews WHERE id = $1`, [id]);
      }
    );

    await this.syncTableById(
      client,
      before.commitments,
      after.commitments,
      async (c) => {
        await client.query(
          `INSERT INTO weekly_commitments (id, competition_id, review_id, user_id, text, is_completed, acknowledged_by_partner_id, acknowledged_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           ON CONFLICT (id) DO UPDATE SET
             text = EXCLUDED.text,
             is_completed = EXCLUDED.is_completed,
             acknowledged_by_partner_id = EXCLUDED.acknowledged_by_partner_id,
             acknowledged_at = EXCLUDED.acknowledged_at`,
          [
            c.id,
            c.competitionId,
            c.reviewId,
            c.userId,
            c.text,
            c.isCompleted,
            c.acknowledgedByPartnerId,
            c.acknowledgedAt,
          ]
        );
      },
      async (id) => {
        await client.query(`DELETE FROM weekly_commitments WHERE id = $1`, [id]);
      }
    );

    // 11. Notifications & Dispatched Push IDs
    await this.syncTableById(
      client,
      before.notifications,
      after.notifications,
      async (n) => {
        await client.query(
          `INSERT INTO notifications (id, competition_id, user_id, type, title, body, dedupe_key, is_read, action_tab, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
           ON CONFLICT (id) DO UPDATE SET is_read = EXCLUDED.is_read`,
          [
            n.id,
            n.competitionId,
            n.userId,
            n.type,
            n.title,
            n.body,
            n.dedupeKey,
            n.isRead,
            n.actionTab,
            n.createdAt,
          ]
        );
      },
      async (id) => {
        await client.query(`DELETE FROM notifications WHERE id = $1`, [id]);
      }
    );

    const beforeDispatched = new Set(before.dispatchedPushIds);
    for (const id of after.dispatchedPushIds) {
      if (!beforeDispatched.has(id)) {
        await client.query(
          `INSERT INTO dispatched_push_ids (notification_id) VALUES ($1) ON CONFLICT DO NOTHING`,
          [id]
        );
      }
    }

    // 12. Push Subscriptions
    await this.syncTableById(
      client,
      before.pushSubscriptions,
      after.pushSubscriptions,
      async (s) => {
        await client.query(
          `INSERT INTO push_subscriptions (id, user_id, endpoint, expiration_time, p256dh, auth, device_label, platform, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
           ON CONFLICT (id) DO UPDATE SET
             expiration_time = EXCLUDED.expiration_time,
             p256dh = EXCLUDED.p256dh,
             auth = EXCLUDED.auth,
             device_label = EXCLUDED.device_label,
             platform = EXCLUDED.platform,
             updated_at = EXCLUDED.updated_at`,
          [
            s.id,
            s.userId,
            s.endpoint,
            s.expirationTime,
            s.keys.p256dh,
            s.keys.auth,
            s.deviceLabel,
            s.platform,
            s.createdAt,
            s.updatedAt,
          ]
        );
      },
      async (id) => {
        await client.query(`DELETE FROM push_subscriptions WHERE id = $1`, [id]);
      }
    );

    // 13. Passkeys & Challenges
    await this.syncTableById(
      client,
      before.passkeys,
      after.passkeys,
      async (p) => {
        await client.query(
          `INSERT INTO user_passkeys (id, user_id, credential_id, public_key_b64, counter, transports, device_type, backed_up, label, created_at, last_used_at)
           VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9, $10, $11)
           ON CONFLICT (id) DO UPDATE SET
             counter = EXCLUDED.counter,
             last_used_at = EXCLUDED.last_used_at,
             label = EXCLUDED.label`,
          [
            p.id,
            p.userId,
            p.credentialId,
            p.publicKeyB64,
            p.counter,
            JSON.stringify(p.transports),
            p.deviceType,
            p.backedUp,
            p.label,
            p.createdAt,
            p.lastUsedAt,
          ]
        );
      },
      async (id) => {
        await client.query(`DELETE FROM user_passkeys WHERE id = $1`, [id]);
      }
    );

    await this.syncTableById(
      client,
      before.webauthnChallenges,
      after.webauthnChallenges,
      async (c) => {
        await client.query(
          `INSERT INTO webauthn_challenges (id, user_id, type, challenge, expires_at)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (id) DO NOTHING`,
          [c.id, c.userId, c.type, c.challenge, c.expiresAt]
        );
      },
      async (id) => {
        await client.query(`DELETE FROM webauthn_challenges WHERE id = $1`, [id]);
      }
    );

    // 14. Audit logs (append-only)
    const beforeAuditIds = new Set(before.auditLogs.map((a) => a.id));
    for (const a of after.auditLogs) {
      if (!beforeAuditIds.has(a.id)) {
        await client.query(
          `INSERT INTO audit_logs (id, competition_id, actor_user_id, action, entity_type, entity_id, before_json, after_json, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
           ON CONFLICT (id) DO NOTHING`,
          [
            a.id,
            a.competitionId,
            a.actorUserId,
            a.action,
            a.entityType,
            a.entityId,
            a.beforeJson,
            a.afterJson,
            a.createdAt,
          ]
        );
      }
    }
  }

  public static toPublicUser(u: StoredUser): UserPublic {
    const { passwordHash: _p, recoveryKeyHash: _r, ...pub } = u;
    return pub;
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
