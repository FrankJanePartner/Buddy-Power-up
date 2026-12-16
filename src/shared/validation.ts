import { z } from 'zod';

export const currencySchema = z.enum(['NGN', 'USD', 'GBP', 'EUR', 'CAD', 'GHS', 'KES']);

export const registerSchema = z.object({
  email: z.string().trim().email('Valid email is required').max(120),
  username: z
    .string()
    .trim()
    .min(3, 'Username must be at least 3 characters')
    .max(24)
    .regex(/^[a-zA-Z0-9_]+$/, 'Username can only contain letters, numbers, and underscores'),
  displayName: z.string().trim().min(2, 'Display name is required').max(60),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  inviteToken: z.string().trim().optional(),
  competitionName: z.string().trim().min(3).max(80).optional(),
  timezone: z.string().trim().default('Africa/Lagos'),
  preferredCurrency: currencySchema.default('NGN'),
  avatarUrl: z.string().trim().max(300).optional(),
});

export const loginSchema = z.object({
  identifier: z.string().trim().min(1, 'Email or username is required'),
  password: z.string().min(1, 'Password is required'),
});

export const recoverPasswordSchema = z.object({
  email: z.string().trim().email(),
  recoveryKey: z.string().trim().min(8),
  newPassword: z.string().min(8).max(128),
});

export const profileUpdateSchema = z.object({
  displayName: z.string().trim().min(2).max(60).optional(),
  username: z
    .string()
    .trim()
    .min(3)
    .max(24)
    .regex(/^[a-zA-Z0-9_]+$/)
    .optional(),
  bio: z.string().trim().max(240).optional(),
  avatarUrl: z.string().trim().max(500).optional(),
  timezone: z.string().trim().max(64).optional(),
  preferredCurrency: currencySchema.optional(),
  notificationPrefs: z
    .object({
      sundayReminder: z.boolean(),
      sundayReminderHourLagos: z.number().int().min(0).max(23),
      deadlineAlerts: z.boolean(),
      verificationAlerts: z.boolean(),
      opportunityAlerts: z.boolean(),
      milestoneAlerts: z.boolean(),
      leaderboardAlerts: z.boolean(),
      hideAmountsOnLockScreen: z.boolean().default(true),
      digestFrequency: z.enum(['instant', 'daily']),
    })
    .optional(),
});

export const pushSubscribeSchema = z.object({
  subscription: z.object({
    endpoint: z.string().url().max(2000),
    expirationTime: z.number().nullable().optional(),
    keys: z.object({
      p256dh: z.string().min(10).max(500),
      auth: z.string().min(6).max(500),
    }),
  }),
  deviceLabel: z.string().trim().max(80).default('Mobile Device'),
  platform: z.enum(['android', 'ios', 'desktop', 'unknown']).default('unknown'),
});

export const pushUnsubscribeSchema = z.object({
  endpoint: z.string().url().max(2000).optional(),
  subscriptionId: z.string().trim().max(120).optional(),
});

export const agreementProposalSchema = z.object({
  summary: z.string().trim().min(3).max(200),
  annualTargetMajor: z.union([z.string(), z.number()]),
  monthlyTargetMajor: z.union([z.string(), z.number()]),
  weeklyTargetMajor: z.union([z.string(), z.number()]),
  eligibleCategories: z.array(z.string().trim().min(1)).min(1),
  countSalary: z.boolean(),
  countBusinessProfits: z.boolean(),
  countInvestmentReturns: z.boolean(),
  countGifts: z.boolean(),
  requireVerificationOverMajor: z.union([z.string(), z.number()]),
  weeklyDeadlineSundayHour: z.number().int().min(0).max(23),
  tieBreaker: z.enum(['verified_first', 'most_weeks_won', 'earliest_to_target', 'shared_tie']),
  winnerReward: z.string().trim().max(240),
});

export const incomeCreateSchema = z.object({
  streamId: z.string().nullable().optional(),
  categorySlug: z.string().trim().min(1).max(64),
  categoryName: z.string().trim().min(1).max(64),
  sourceNature: z.enum([
    'eligible_earned',
    'salary',
    'business_profit',
    'investment_return',
    'gift',
    'borrowed',
    'internal_transfer',
    'refund',
    'existing_savings',
  ]),
  sourceName: z.string().trim().min(2).max(120),
  description: z.string().trim().max(600).default(''),
  isSensitiveDescription: z.boolean().default(false),
  currency: currencySchema.default('NGN'),
  grossAmountMajor: z.union([z.string(), z.number()]),
  directExpenseMajor: z.union([z.string(), z.number()]).default('0'),
  exchangeRateMajor: z.union([z.string(), z.number()]).optional(),
  conversionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  dateReceived: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format'),
  paymentReference: z.string().trim().max(120).default(''),
  isRealized: z.boolean().default(true),
  requestVerification: z.boolean().default(false),
  idempotencyKey: z.string().trim().max(80).optional(),
});

export const incomeVerificationActionSchema = z.object({
  action: z.enum(['submit', 'confirm', 'request_clarification', 'dispute', 'resolve']),
  note: z.string().trim().max(400).default(''),
});

export const streamCreateSchema = z.object({
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(400).default(''),
  model: z.string().trim().min(2).max(80),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  status: z.enum(['planned', 'active', 'paused', 'discontinued']).default('active'),
  monthlyTargetMajor: z.union([z.string(), z.number()]).default('0'),
  hoursInvested: z.number().min(0).max(10000).default(0),
});

export const goalCreateSchema = z.object({
  isShared: z.boolean().default(false),
  type: z.enum([
    'weekly_income',
    'monthly_income',
    'quarterly_income',
    'annual_income',
    'savings',
    'emergency_fund',
    'investment_contribution',
    'business_revenue',
    'custom',
  ]),
  title: z.string().trim().min(2).max(120),
  description: z.string().trim().max(400).default(''),
  targetAmountMajor: z.union([z.string(), z.number()]),
  currentManualMajor: z.union([z.string(), z.number()]).default('0'),
  deadline: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export const weeklyReviewSchema = z.object({
  weekNumber: z.number().int().min(1).max(52),
  q1EarnedSummary: z.string().trim().min(2).max(1000),
  q2MoneySources: z.string().trim().min(2).max(1000),
  q3WinningActions: z.string().trim().min(2).max(1000),
  q4MissedOpportunities: z.string().trim().min(2).max(1000),
  q5Challenges: z.string().trim().min(2).max(1000),
  q6SkillsLearned: z.string().trim().min(2).max(1000),
  q7DirectExpenses: z.string().trim().min(2).max(1000),
  q8NextWeekChanges: z.string().trim().min(2).max(1000),
  q9NextWeekTargetMajor: z.union([z.string(), z.number()]),
  q10PartnerSupportNeeded: z.string().trim().min(2).max(1000),
  commitments: z.array(z.string().trim().min(2).max(200)).min(1).max(6),
});

export const questCreateSchema = z.object({
  title: z.string().trim().min(2).max(140),
  description: z.string().trim().max(500).default(''),
  deadline: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  priority: z.enum(['low', 'medium', 'high', 'critical']).default('medium'),
  relatedStreamId: z.string().nullable().optional(),
  expectedOutcome: z.string().trim().max(240).default(''),
  assignToPartner: z.boolean().default(false),
});

export const opportunityCreateSchema = z.object({
  title: z.string().trim().min(2).max(140),
  description: z.string().trim().max(1000).default(''),
  category: z.enum([
    'business_idea',
    'freelance',
    'job_opening',
    'potential_client',
    'investment_research',
    'learning_resource',
    'partnership',
    'tool',
    'funding',
  ]),
  assignedToUserId: z.string().nullable().optional(),
  estimatedValueNgnMajor: z.union([z.string(), z.number()]).nullable().optional(),
  linkUrl: z
    .string()
    .trim()
    .max(400)
    .refine(
      (val) => val === '' || /^https?:\/\//i.test(val),
      'Link URL must start with http:// or https://'
    )
    .default(''),
});

export const commentCreateSchema = z.object({
  targetType: z.enum(['activity', 'review', 'opportunity', 'income']),
  targetId: z.string().min(1),
  body: z.string().trim().min(1).max(600),
});
