-- RIVAL 2027 Normalized PostgreSQL Schema (Production Migration Reference)
-- Compatible with PostgreSQL 15+ (Supabase, Neon, Cloud SQL)
-- All financial amounts stored as BIGINT minor units (kobo / cents) to eliminate floating-point drift.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  recovery_key_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE profiles (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  username TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  avatar_url TEXT NOT NULL DEFAULT '',
  timezone TEXT NOT NULL DEFAULT 'Africa/Lagos',
  preferred_currency CHAR(3) NOT NULL DEFAULT 'NGN',
  bio TEXT NOT NULL DEFAULT '',
  xp INTEGER NOT NULL DEFAULT 0 CHECK (xp >= 0),
  level INTEGER NOT NULL DEFAULT 1 CHECK (level >= 1),
  notification_prefs JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE competitions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  year INTEGER NOT NULL CHECK (year >= 2027),
  tagline TEXT NOT NULL DEFAULT 'Two friends. 52 weeks. One mission.',
  timezone TEXT NOT NULL DEFAULT 'Africa/Lagos',
  base_currency CHAR(3) NOT NULL DEFAULT 'NGN',
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('preparation', 'active', 'archived')),
  max_participants INTEGER NOT NULL DEFAULT 2 CHECK (max_participants >= 2),
  invite_token TEXT NOT NULL UNIQUE,
  invite_created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by_user_id UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE competition_participants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  slot INTEGER NOT NULL CHECK (slot IN (1, 2)),
  accent_color TEXT NOT NULL,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (competition_id, user_id),
  UNIQUE (competition_id, slot)
);

CREATE TABLE competition_agreements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID NOT NULL UNIQUE REFERENCES competitions(id) ON DELETE CASCADE,
  active_version INTEGER NOT NULL DEFAULT 1,
  annual_target_minor BIGINT NOT NULL CHECK (annual_target_minor >= 0),
  monthly_target_minor BIGINT NOT NULL CHECK (monthly_target_minor >= 0),
  weekly_target_minor BIGINT NOT NULL CHECK (weekly_target_minor >= 0),
  eligible_categories JSONB NOT NULL DEFAULT '[]'::jsonb,
  count_salary BOOLEAN NOT NULL DEFAULT FALSE,
  count_business_profits BOOLEAN NOT NULL DEFAULT TRUE,
  count_investment_returns BOOLEAN NOT NULL DEFAULT TRUE,
  count_gifts BOOLEAN NOT NULL DEFAULT FALSE,
  require_verification_over_minor BIGINT NOT NULL DEFAULT 0,
  weekly_deadline_sunday_hour INTEGER NOT NULL DEFAULT 22,
  scoring_metric TEXT NOT NULL DEFAULT 'net_eligible_ngn',
  tie_breaker TEXT NOT NULL DEFAULT 'verified_first',
  winner_reward TEXT NOT NULL DEFAULT '',
  accepted_by_user_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL CHECK (status IN ('draft', 'active', 'pending_amendment')),
  pending_amendment JSONB,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE agreement_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  summary TEXT NOT NULL,
  snapshot JSONB NOT NULL,
  accepted_by_user_ids JSONB NOT NULL,
  created_by_user_id UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (competition_id, version)
);

CREATE TABLE income_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_by_user_id UUID REFERENCES users(id),
  UNIQUE (competition_id, slug)
);

CREATE TABLE income_streams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  model TEXT NOT NULL,
  start_date DATE NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('planned', 'active', 'paused', 'discontinued')),
  monthly_target_minor BIGINT NOT NULL DEFAULT 0 CHECK (monthly_target_minor >= 0),
  hours_invested NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (hours_invested >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE exchange_rates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  base_currency CHAR(3) NOT NULL,
  quote_currency CHAR(3) NOT NULL DEFAULT 'NGN',
  rate_micros BIGINT NOT NULL CHECK (rate_micros > 0),
  effective_date DATE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE income_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  stream_id UUID REFERENCES income_streams(id) ON DELETE SET NULL,
  category_slug TEXT NOT NULL,
  category_name TEXT NOT NULL,
  source_nature TEXT NOT NULL,
  source_name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  is_sensitive_description BOOLEAN NOT NULL DEFAULT FALSE,
  currency CHAR(3) NOT NULL DEFAULT 'NGN',
  gross_amount_minor BIGINT NOT NULL CHECK (gross_amount_minor >= 0),
  direct_expense_minor BIGINT NOT NULL DEFAULT 0 CHECK (direct_expense_minor >= 0),
  net_amount_minor BIGINT NOT NULL,
  exchange_rate_micros BIGINT NOT NULL CHECK (exchange_rate_micros > 0),
  conversion_date DATE NOT NULL,
  gross_ngn_minor BIGINT NOT NULL,
  direct_expense_ngn_minor BIGINT NOT NULL,
  net_ngn_minor BIGINT NOT NULL,
  date_received DATE NOT NULL,
  week_number INTEGER CHECK (week_number BETWEEN 1 AND 52),
  payment_reference TEXT NOT NULL DEFAULT '',
  is_realized BOOLEAN NOT NULL DEFAULT TRUE,
  is_eligible BOOLEAN NOT NULL DEFAULT TRUE,
  eligibility_reason TEXT NOT NULL,
  verification_status TEXT NOT NULL DEFAULT 'provisional',
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  income_record_id UUID NOT NULL REFERENCES income_records(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount_minor BIGINT NOT NULL CHECK (amount_minor >= 0),
  currency CHAR(3) NOT NULL DEFAULT 'NGN',
  note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE income_verifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  income_record_id UUID NOT NULL REFERENCES income_records(id) ON DELETE CASCADE,
  actor_user_id UUID NOT NULL REFERENCES users(id),
  status TEXT NOT NULL CHECK (status IN ('provisional', 'pending_verification', 'verified', 'clarification_requested', 'disputed', 'resolved')),
  note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE supporting_evidence (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
  income_record_id UUID NOT NULL REFERENCES income_records(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  original_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  storage_key TEXT NOT NULL,
  redacted_note TEXT NOT NULL DEFAULT '',
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE financial_goals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  is_shared BOOLEAN NOT NULL DEFAULT FALSE,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  target_amount_minor BIGINT NOT NULL CHECK (target_amount_minor > 0),
  current_manual_minor BIGINT NOT NULL DEFAULT 0 CHECK (current_manual_minor >= 0),
  contributions JSONB NOT NULL DEFAULT '[]'::jsonb,
  deadline DATE NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active', 'completed', 'missed')),
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE weekly_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  week_number INTEGER NOT NULL CHECK (week_number BETWEEN 1 AND 52),
  week_start DATE NOT NULL,
  week_end DATE NOT NULL,
  answers JSONB NOT NULL,
  recorded_net_ngn_minor BIGINT NOT NULL DEFAULT 0,
  recorded_expense_ngn_minor BIGINT NOT NULL DEFAULT 0,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (competition_id, user_id, week_number)
);

CREATE TABLE weekly_commitments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
  review_id UUID NOT NULL REFERENCES weekly_reviews(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  is_completed BOOLEAN NOT NULL DEFAULT FALSE,
  acknowledged_by_partner_id UUID REFERENCES users(id),
  acknowledged_at TIMESTAMPTZ
);

CREATE TABLE daily_quests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_by_user_id UUID NOT NULL REFERENCES users(id),
  is_mutual_challenge BOOLEAN NOT NULL DEFAULT FALSE,
  accepted_by_assignee BOOLEAN NOT NULL DEFAULT TRUE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  deadline DATE NOT NULL,
  priority TEXT NOT NULL CHECK (priority IN ('low', 'medium', 'high', 'critical')),
  status TEXT NOT NULL CHECK (status IN ('pending', 'in_progress', 'completed', 'missed')),
  related_stream_id UUID REFERENCES income_streams(id) ON DELETE SET NULL,
  expected_outcome TEXT NOT NULL DEFAULT '',
  actual_outcome TEXT NOT NULL DEFAULT '',
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE shared_opportunities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
  created_by_user_id UUID NOT NULL REFERENCES users(id),
  assigned_to_user_id UUID REFERENCES users(id),
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('new', 'researching', 'in_progress', 'converted_to_income', 'not_pursuing')),
  estimated_value_ngn_minor BIGINT,
  link_url TEXT NOT NULL DEFAULT '',
  bookmarked_by_user_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE achievements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  metric TEXT NOT NULL,
  threshold BIGINT NOT NULL,
  xp_reward INTEGER NOT NULL DEFAULT 100,
  icon_key TEXT NOT NULL,
  UNIQUE (competition_id, code)
);

CREATE TABLE user_achievements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  achievement_id UUID NOT NULL REFERENCES achievements(id) ON DELETE CASCADE,
  unlocked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, achievement_id)
);

CREATE TABLE comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_type TEXT NOT NULL CHECK (target_type IN ('activity', 'review', 'opportunity', 'income')),
  target_id UUID NOT NULL,
  body TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  dedupe_key TEXT NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  action_tab TEXT NOT NULL DEFAULT 'dashboard',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, dedupe_key)
);

CREATE TABLE activity_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  reactions JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_private_amount BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID NOT NULL,
  actor_user_id UUID NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  before_json JSONB,
  after_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE push_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  device_label TEXT NOT NULL DEFAULT 'Browser',
  platform TEXT NOT NULL CHECK (platform IN ('android', 'ios', 'desktop', 'unknown')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE user_passkeys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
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

CREATE INDEX idx_income_competition_date ON income_records(competition_id, date_received) WHERE is_deleted = FALSE;
CREATE INDEX idx_income_user_week ON income_records(user_id, week_number) WHERE is_deleted = FALSE;
CREATE INDEX idx_reviews_comp_week ON weekly_reviews(competition_id, week_number);
CREATE INDEX idx_quests_comp_user ON daily_quests(competition_id, user_id, status);
CREATE INDEX idx_notifications_user_read ON notifications(user_id, is_read, created_at DESC);
CREATE INDEX idx_audit_comp_created ON audit_logs(competition_id, created_at DESC);
CREATE INDEX idx_push_subs_user ON push_subscriptions(user_id);
CREATE INDEX idx_passkeys_user ON user_passkeys(user_id);
