-- RIVAL 2027 Normalized PostgreSQL Schema (Production & Test Reference)
-- Compatible with PostgreSQL 15+ (Supabase, Neon, Cloud SQL)
-- All financial amounts stored as BIGINT minor units (kobo / cents) to eliminate floating-point drift.

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  recovery_key_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS profiles (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  username TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  avatar_url TEXT NOT NULL DEFAULT '',
  timezone TEXT NOT NULL DEFAULT 'Africa/Lagos',
  preferred_currency TEXT NOT NULL DEFAULT 'NGN',
  bio TEXT NOT NULL DEFAULT '',
  notification_prefs JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at BIGINT NOT NULL,
  revoked BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS competitions (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  year INTEGER NOT NULL CHECK (year >= 2027),
  tagline TEXT NOT NULL DEFAULT 'Two friends. 52 weeks. One mission.',
  timezone TEXT NOT NULL DEFAULT 'Africa/Lagos',
  base_currency TEXT NOT NULL DEFAULT 'NGN',
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('preparation', 'active', 'archived')),
  max_participants INTEGER NOT NULL DEFAULT 2 CHECK (max_participants >= 2),
  invite_token TEXT NOT NULL UNIQUE,
  invite_created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS competition_participants (
  id TEXT PRIMARY KEY,
  competition_id TEXT NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  slot INTEGER NOT NULL CHECK (slot IN (1, 2)),
  accent_color TEXT NOT NULL,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (competition_id, user_id),
  UNIQUE (competition_id, slot)
);

CREATE TABLE IF NOT EXISTS competition_agreements (
  id TEXT PRIMARY KEY,
  competition_id TEXT NOT NULL UNIQUE REFERENCES competitions(id) ON DELETE CASCADE,
  active_version INTEGER NOT NULL DEFAULT 1,
  annual_target_minor BIGINT NOT NULL CHECK (annual_target_minor >= 0),
  monthly_target_minor BIGINT NOT NULL CHECK (monthly_target_minor >= 0),
  weekly_target_minor BIGINT NOT NULL CHECK (weekly_target_minor >= 0),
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
  status TEXT NOT NULL CHECK (status IN ('draft', 'active', 'pending_amendment')),
  pending_amendment JSONB,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS agreement_versions (
  id TEXT PRIMARY KEY,
  competition_id TEXT NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  summary TEXT NOT NULL,
  snapshot JSONB NOT NULL,
  accepted_by_user_ids JSONB NOT NULL,
  created_by_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (competition_id, version)
);

CREATE TABLE IF NOT EXISTS income_categories (
  id TEXT PRIMARY KEY,
  competition_id TEXT NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  UNIQUE (competition_id, slug)
);

CREATE TABLE IF NOT EXISTS exchange_rates (
  base_currency TEXT PRIMARY KEY,
  rate_micros BIGINT NOT NULL CHECK (rate_micros > 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS income_records (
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
  gross_amount_minor BIGINT NOT NULL CHECK (gross_amount_minor > 0),
  direct_expense_minor BIGINT NOT NULL DEFAULT 0 CHECK (direct_expense_minor >= 0),
  net_amount_minor BIGINT NOT NULL,
  exchange_rate_micros BIGINT NOT NULL CHECK (exchange_rate_micros > 0),
  conversion_date TEXT NOT NULL,
  gross_ngn_minor BIGINT NOT NULL,
  direct_expense_ngn_minor BIGINT NOT NULL,
  net_ngn_minor BIGINT NOT NULL,
  date_received TEXT NOT NULL,
  week_number INTEGER CHECK (week_number IS NULL OR (week_number BETWEEN 1 AND 52)),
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
);

CREATE TABLE IF NOT EXISTS idempotency_keys (
  idem_key TEXT PRIMARY KEY,
  income_id TEXT NOT NULL REFERENCES income_records(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS financial_goals (
  id TEXT PRIMARY KEY,
  competition_id TEXT NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  is_shared BOOLEAN NOT NULL DEFAULT FALSE,
  type TEXT NOT NULL CHECK (type IN ('weekly_income', 'monthly_income', 'quarterly_income', 'annual_income')),
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  target_amount_minor BIGINT NOT NULL CHECK (target_amount_minor > 0),
  deadline TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active', 'completed', 'missed')),
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS weekly_reviews (
  id TEXT PRIMARY KEY,
  competition_id TEXT NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  week_number INTEGER NOT NULL CHECK (week_number BETWEEN 1 AND 52),
  week_start TEXT NOT NULL,
  week_end TEXT NOT NULL,
  answers JSONB NOT NULL,
  recorded_net_ngn_minor BIGINT NOT NULL DEFAULT 0,
  recorded_expense_ngn_minor BIGINT NOT NULL DEFAULT 0,
  commitments JSONB NOT NULL DEFAULT '[]'::jsonb,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (competition_id, user_id, week_number)
);

CREATE TABLE IF NOT EXISTS weekly_commitments (
  id TEXT PRIMARY KEY,
  competition_id TEXT NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
  review_id TEXT NOT NULL REFERENCES weekly_reviews(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  is_completed BOOLEAN NOT NULL DEFAULT FALSE,
  acknowledged_by_partner_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  acknowledged_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS notifications (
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
);

CREATE TABLE IF NOT EXISTS dispatched_push_ids (
  notification_id TEXT PRIMARY KEY,
  dispatched_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS push_subscriptions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  expiration_time BIGINT,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  device_label TEXT NOT NULL DEFAULT 'Browser',
  platform TEXT NOT NULL CHECK (platform IN ('android', 'ios', 'desktop', 'unknown')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS user_passkeys (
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
);

CREATE TABLE IF NOT EXISTS webauthn_challenges (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('registration', 'authentication')),
  challenge TEXT NOT NULL,
  expires_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  competition_id TEXT NOT NULL,
  actor_user_id TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  before_json TEXT,
  after_json TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_income_competition_date ON income_records(competition_id, date_received) WHERE is_deleted = FALSE;
CREATE INDEX IF NOT EXISTS idx_income_user_week ON income_records(user_id, week_number) WHERE is_deleted = FALSE;
CREATE INDEX IF NOT EXISTS idx_reviews_comp_week ON weekly_reviews(competition_id, week_number);
CREATE INDEX IF NOT EXISTS idx_notifications_user_read ON notifications(user_id, is_read, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_comp_created ON audit_logs(competition_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_push_subs_user ON push_subscriptions(user_id);
CREATE INDEX IF NOT EXISTS idx_passkeys_user ON user_passkeys(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
