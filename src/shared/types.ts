export type CurrencyCode = 'NGN' | 'USD' | 'GBP' | 'EUR' | 'CAD' | 'GHS' | 'KES';

export type ParticipantSlot = 1 | 2;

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

export type GoalType =
  | 'weekly_income'
  | 'monthly_income'
  | 'quarterly_income'
  | 'annual_income';

export type TieBreakerRule =
  | 'most_weeks_won'
  | 'earliest_to_target'
  | 'acknowledged_first'
  | 'shared_tie';

export interface NotificationPreferences {
  sundayReminder: boolean;
  sundayReminderHourLagos: number; // 0-23
  deadlineAlerts: boolean;
  partnerReviewAlerts: boolean;
  milestoneAlerts: boolean;
  hideAmountsOnLockScreen: boolean;
}

export interface UserPublic {
  id: string;
  email: string;
  username: string;
  displayName: string;
  avatarUrl: string;
  timezone: string;
  preferredCurrency: CurrencyCode;
  bio: string;
  notificationPrefs: NotificationPreferences;
  createdAt: string;
  updatedAt: string;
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
  startsAt: string;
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
  weeklyDeadlineSundayHour: number;
  tieBreaker: TieBreakerRule;
  winnerReward: string;
  acceptedByUserIds: string[];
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
  weeklyDeadlineSundayHour: number;
  scoringMetric: 'net_eligible_ngn';
  tieBreaker: TieBreakerRule;
  winnerReward: string;
  acceptedByUserIds: string[];
  status: 'draft' | 'active' | 'pending_amendment';
  pendingAmendment?: AgreementAmendmentDraft | null;
  updatedAt: string;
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

export interface IncomeRecord {
  id: string;
  competitionId: string;
  userId: string;
  categorySlug: string;
  categoryName: string;
  sourceNature: IncomeSourceNature;
  sourceName: string;
  description: string;
  isSensitiveDescription: boolean;
  currency: CurrencyCode;
  grossAmountMinor: number;
  directExpenseMinor: number;
  netAmountMinor: number;
  exchangeRateMicros: number;
  conversionDate: string;
  grossNgnMinor: number;
  directExpenseNgnMinor: number;
  netNgnMinor: number;
  dateReceived: string;
  weekNumber: number | null;
  paymentReference: string;
  isRealized: boolean;
  isEligible: boolean;
  eligibilityReason: string;
  acknowledgedByUserId: string | null;
  acknowledgedAt: string | null;
  acknowledgmentNote: string;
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
  targetAmountMinor: number;
  deadline: string;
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
  weekNumber: number;
  weekStart: string;
  weekEnd: string;
  answers: {
    q1EarnedSummary: string;
    q2IncomeDrivers: string;
    q3WhatWorked: string;
    q4Challenges: string;
    q5Improvements: string;
    q6NextWeekTargetMinor: number;
    q7NextWeekActions: string;
    q8PartnerSupport: string;
  };
  recordedNetNgnMinor: number;
  recordedExpenseNgnMinor: number;
  commitments: string[];
  submittedAt: string;
  updatedAt: string;
}

export interface NotificationItem {
  id: string;
  competitionId: string;
  userId: string;
  type:
    | 'sunday_session'
    | 'deadline'
    | 'partner_review'
    | 'goal_deadline'
    | 'milestone'
    | 'leaderboard'
    | 'agreement'
    | 'acknowledgment';
  title: string;
  body: string;
  dedupeKey: string;
  isRead: boolean;
  actionTab: string;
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
  startDate: string;
  endDate: string;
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
  acknowledgedNetNgnMinor: number;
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
  reviewsSubmittedCount: number;
  rank: number;
}

export interface WorkspacePayload {
  currentUser: UserPublic;
  competition: Competition;
  participants: Array<CompetitionParticipant & { user: UserPublic }>;
  agreement: CompetitionAgreement;
  agreementVersions: AgreementVersion[];
  categories: IncomeCategory[];
  incomes: IncomeRecord[];
  goals: FinancialGoal[];
  reviews: WeeklyReview[];
  commitments: WeeklyCommitment[];
  notifications: NotificationItem[];
  auditLogs: AuditLog[];
  exchangeRates: Record<CurrencyCode, number>;
  passkeys: StoredPasskeyPublic[];
  pushSubscriptionCount: number;
}
