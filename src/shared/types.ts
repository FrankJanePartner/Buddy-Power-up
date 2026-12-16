export type CurrencyCode = 'NGN' | 'USD' | 'GBP' | 'EUR' | 'CAD' | 'GHS' | 'KES';

export type ParticipantSlot = 1 | 2;

export type VerificationStatus =
  | 'provisional'
  | 'pending_verification'
  | 'verified'
  | 'clarification_requested'
  | 'disputed'
  | 'resolved';

export type IncomeSourceNature =
  | 'eligible_earned'
  | 'salary'
  | 'business_profit'
  | 'investment_return'
  | 'gift'
  | 'borrowed'
  | 'internal_transfer'
  | 'refund'
  | 'existing_savings';

export type StreamStatus = 'planned' | 'active' | 'paused' | 'discontinued';

export type GoalType =
  | 'weekly_income'
  | 'monthly_income'
  | 'quarterly_income'
  | 'annual_income'
  | 'savings'
  | 'emergency_fund'
  | 'investment_contribution'
  | 'business_revenue'
  | 'custom';

export type QuestPriority = 'low' | 'medium' | 'high' | 'critical';
export type QuestStatus = 'pending' | 'in_progress' | 'completed' | 'missed';

export type OpportunityCategory =
  | 'business_idea'
  | 'freelance'
  | 'job_opening'
  | 'potential_client'
  | 'investment_research'
  | 'learning_resource'
  | 'partnership'
  | 'tool'
  | 'funding';

export type OpportunityStatus =
  | 'new'
  | 'researching'
  | 'in_progress'
  | 'converted_to_income'
  | 'not_pursuing';

export type TieBreakerRule =
  | 'verified_first'
  | 'most_weeks_won'
  | 'earliest_to_target'
  | 'shared_tie';

export interface UserPublic {
  id: string;
  email: string;
  username: string;
  displayName: string;
  avatarUrl: string;
  timezone: string;
  preferredCurrency: CurrencyCode;
  bio: string;
  xp: number;
  level: number;
  notificationPrefs: NotificationPreferences;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationPreferences {
  sundayReminder: boolean;
  sundayReminderHourLagos: number; // 0-23
  deadlineAlerts: boolean;
  verificationAlerts: boolean;
  opportunityAlerts: boolean;
  milestoneAlerts: boolean;
  leaderboardAlerts: boolean;
  hideAmountsOnLockScreen: boolean;
  digestFrequency: 'instant' | 'daily';
}

export interface StoredPasskeyPublic {
  id: string;
  label: string;
  deviceType: string;
  backedUp: boolean;
  createdAt: string;
  lastUsedAt: string | null;
}

export interface PushNotificationStatus {
  supported: boolean;
  vapidConfigured: boolean;
  deviceSubscriptions: Array<{
    id: string;
    deviceLabel: string;
    platform: string;
    updatedAt: string;
  }>;
}

export interface PublicArenaStatus {
  initialized: boolean;
  rosterFull: boolean;
  registrationOpen: boolean;
  inviteRequired: boolean;
}

export interface Competition {
  id: string;
  name: string;
  year: number;
  tagline: string;
  timezone: string;
  baseCurrency: CurrencyCode;
  startsAt: string; // ISO in Africa/Lagos
  endsAt: string;
  status: 'preparation' | 'active' | 'archived';
  maxParticipants: number;
  inviteToken: string;
  inviteCreatedAt: string;
  createdByUserId: string;
  createdAt: string;
}

export interface CompetitionParticipant {
  id: string;
  competitionId: string;
  userId: string;
  slot: ParticipantSlot;
  accentColor: string;
  joinedAt: string;
}

export interface CompetitionAgreement {
  id: string;
  competitionId: string;
  activeVersion: number;
  annualTargetMinor: number;
  monthlyTargetMinor: number;
  weeklyTargetMinor: number;
  eligibleCategories: string[];
  countSalary: boolean;
  countBusinessProfits: boolean;
  countInvestmentReturns: boolean;
  countGifts: boolean;
  requireVerificationOverMinor: number; // 0 = optional, >0 requires verification above threshold
  weeklyDeadlineSundayHour: number; // e.g., 22 (10 PM Lagos)
  scoringMetric: 'net_eligible_ngn';
  tieBreaker: TieBreakerRule;
  winnerReward: string;
  acceptedByUserIds: string[];
  status: 'draft' | 'active' | 'pending_amendment';
  pendingAmendment?: AgreementAmendmentDraft | null;
  updatedAt: string;
}

export interface AgreementAmendmentDraft {
  proposedByUserId: string;
  proposedAt: string;
  summary: string;
  annualTargetMinor: number;
  monthlyTargetMinor: number;
  weeklyTargetMinor: number;
  eligibleCategories: string[];
  countSalary: boolean;
  countBusinessProfits: boolean;
  countInvestmentReturns: boolean;
  countGifts: boolean;
  requireVerificationOverMinor: number;
  weeklyDeadlineSundayHour: number;
  tieBreaker: TieBreakerRule;
  winnerReward: string;
  acceptedByUserIds: string[];
}

export interface AgreementVersion {
  id: string;
  competitionId: string;
  version: number;
  summary: string;
  snapshot: Omit<AgreementAmendmentDraft, 'proposedByUserId' | 'proposedAt' | 'acceptedByUserIds'>;
  acceptedByUserIds: string[];
  createdByUserId: string;
  createdAt: string;
}

export interface IncomeCategory {
  id: string;
  competitionId: string;
  name: string;
  slug: string;
  isDefault: boolean;
  createdByUserId: string | null;
}

export interface IncomeStream {
  id: string;
  competitionId: string;
  userId: string;
  name: string;
  description: string;
  model: string;
  startDate: string; // YYYY-MM-DD
  status: StreamStatus;
  monthlyTargetMinor: number;
  hoursInvested: number;
  createdAt: string;
  updatedAt: string;
}

export interface SupportingEvidence {
  id: string;
  competitionId: string;
  incomeRecordId: string;
  userId: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  storageKey: string;
  redactedNote: string;
  uploadedAt: string;
}

export interface IncomeRecord {
  id: string;
  competitionId: string;
  userId: string;
  streamId: string | null;
  categorySlug: string;
  categoryName: string;
  sourceNature: IncomeSourceNature;
  sourceName: string;
  description: string;
  isSensitiveDescription: boolean;
  currency: CurrencyCode;
  grossAmountMinor: number; // in original currency
  directExpenseMinor: number; // in original currency
  netAmountMinor: number; // in original currency
  exchangeRateMicros: number; // 1 unit of currency = (exchangeRateMicros / 1_000_000) NGN
  conversionDate: string; // YYYY-MM-DD
  grossNgnMinor: number;
  directExpenseNgnMinor: number;
  netNgnMinor: number;
  dateReceived: string; // YYYY-MM-DD
  weekNumber: number | null; // 1..52 for 2027, null if outside 2027
  paymentReference: string;
  isRealized: boolean;
  isEligible: boolean;
  eligibilityReason: string;
  verificationStatus: VerificationStatus;
  verifiedByUserId: string | null;
  verifiedAt: string | null;
  verificationNote: string;
  disputeReason: string;
  evidenceIds: string[];
  isDeleted: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface FinancialGoal {
  id: string;
  competitionId: string;
  userId: string;
  isShared: boolean;
  type: GoalType;
  title: string;
  description: string;
  targetAmountMinor: number; // NGN minor units
  currentManualMinor: number; // Used for savings/emergency/investment goals separate from earned income
  contributions: Array<{ userId: string; amountMinor: number; updatedAt: string }>;
  deadline: string; // YYYY-MM-DD
  status: 'active' | 'completed' | 'missed';
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WeeklyCommitment {
  id: string;
  competitionId: string;
  reviewId: string;
  userId: string;
  text: string;
  isCompleted: boolean;
  acknowledgedByPartnerId: string | null;
  acknowledgedAt: string | null;
}

export interface WeeklyReview {
  id: string;
  competitionId: string;
  userId: string;
  weekNumber: number; // 1..52
  weekStart: string;
  weekEnd: string;
  answers: {
    q1EarnedSummary: string;
    q2MoneySources: string;
    q3WinningActions: string;
    q4MissedOpportunities: string;
    q5Challenges: string;
    q6SkillsLearned: string;
    q7DirectExpenses: string;
    q8NextWeekChanges: string;
    q9NextWeekTargetMinor: number;
    q10PartnerSupportNeeded: string;
  };
  recordedNetNgnMinor: number;
  recordedExpenseNgnMinor: number;
  commitments: string[];
  submittedAt: string;
  updatedAt: string;
}

export interface DailyQuest {
  id: string;
  competitionId: string;
  userId: string; // assignee
  createdByUserId: string;
  isMutualChallenge: boolean;
  acceptedByAssignee: boolean;
  title: string;
  description: string;
  deadline: string; // YYYY-MM-DD
  priority: QuestPriority;
  status: QuestStatus;
  relatedStreamId: string | null;
  expectedOutcome: string;
  actualOutcome: string;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SharedOpportunity {
  id: string;
  competitionId: string;
  createdByUserId: string;
  assignedToUserId: string | null;
  title: string;
  description: string;
  category: OpportunityCategory;
  status: OpportunityStatus;
  estimatedValueNgnMinor: number | null;
  linkUrl: string;
  bookmarkedByUserIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface AchievementDefinition {
  id: string;
  competitionId: string;
  code: string;
  title: string;
  description: string;
  metric: 'net_ngn_minor' | 'consistency_days' | 'consistency_weeks' | 'active_streams' | 'weeks_won' | 'quests_completed' | 'reviews_submitted';
  threshold: number;
  xpReward: number;
  iconKey: string;
}

export interface UserAchievement {
  id: string;
  competitionId: string;
  userId: string;
  achievementId: string;
  code: string;
  unlockedAt: string;
}

export interface CommentItem {
  id: string;
  competitionId: string;
  userId: string;
  targetType: 'activity' | 'review' | 'opportunity' | 'income';
  targetId: string;
  body: string;
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  competitionId: string;
  userId: string;
  type:
    | 'sunday_session'
    | 'deadline'
    | 'verification'
    | 'goal_deadline'
    | 'opportunity'
    | 'commitment'
    | 'milestone'
    | 'leaderboard'
    | 'agreement';
  title: string;
  body: string;
  dedupeKey: string;
  isRead: boolean;
  actionTab: string;
  createdAt: string;
}

export interface ActivityEvent {
  id: string;
  competitionId: string;
  userId: string;
  type:
    | 'income_recorded'
    | 'income_verified'
    | 'income_disputed'
    | 'milestone_reached'
    | 'review_submitted'
    | 'leaderboard_changed'
    | 'goal_completed'
    | 'opportunity_shared'
    | 'quest_completed'
    | 'agreement_updated'
    | 'participant_joined';
  title: string;
  summary: string;
  reactions: Record<string, string[]>; // emoji -> userIds
  isPrivateAmount: boolean;
  createdAt: string;
}

export interface AuditLog {
  id: string;
  competitionId: string;
  actorUserId: string;
  action: string;
  entityType: string;
  entityId: string;
  beforeJson: string | null;
  afterJson: string | null;
  createdAt: string;
}

export interface CompetitionWeek {
  weekNumber: number;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  days: number;
  label: string;
}

export interface ParticipantStanding {
  userId: string;
  slot: ParticipantSlot;
  displayName: string;
  username: string;
  avatarUrl: string;
  accentColor: string;
  eligibleNetNgnMinor: number;
  verifiedNetNgnMinor: number;
  provisionalNetNgnMinor: number;
  disputedNetNgnMinor: number;
  grossNgnMinor: number;
  directExpenseNgnMinor: number;
  weeklyNetNgnMinor: number;
  monthlyNetNgnMinor: number;
  quarterlyNetNgnMinor: number;
  annualTargetCompletionPct: number;
  weeksWon: number;
  longestWinStreak: number;
  currentConsistencyDays: number;
  bestWeekNumber: number | null;
  bestWeekNetNgnMinor: number;
  activeStreamsCount: number;
  completedQuestsCount: number;
  xp: number;
  level: number;
  rank: number;
}

export interface WorkspacePayload {
  currentUser: UserPublic;
  competition: Competition;
  allCompetitions: Competition[];
  participants: Array<CompetitionParticipant & { user: UserPublic }>;
  agreement: CompetitionAgreement;
  agreementVersions: AgreementVersion[];
  categories: IncomeCategory[];
  streams: IncomeStream[];
  incomes: IncomeRecord[];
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
  activities: ActivityEvent[];
  auditLogs: AuditLog[];
  exchangeRates: Record<CurrencyCode, number>; // rateMicros to NGN
  passkeys: StoredPasskeyPublic[];
  pushSubscriptionCount: number;
}
