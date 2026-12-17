import { z } from 'zod';

export const ALLOWED_PRESET_AVATARS = [
  '',
  '/src/assets/images/avatar_rival_orange_1797261931928.jpg',
  '/src/assets/images/avatar_rival_silver_1797261932576.jpg',
] as const;

export const currencySchema = z.enum(['NGN', 'USD', 'GBP', 'EUR', 'CAD', 'GHS', 'KES']);

const avatarSchema = z
  .string()
  .trim()
  .refine(
    (val) => (ALLOWED_PRESET_AVATARS as readonly string[]).includes(val),
    'Avatar must be one of the built-in participant avatars.'
  );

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
  avatarUrl: avatarSchema.optional(),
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
  avatarUrl: avatarSchema.optional(),
  timezone: z.string().trim().max(64).optional(),
  preferredCurrency: currencySchema.optional(),
  notificationPrefs: z
    .object({
      sundayReminder: z.boolean(),
      sundayReminderHourLagos: z.number().int().min(0).max(23),
      deadlineAlerts: z.boolean(),
      partnerReviewAlerts: z.boolean(),
      milestoneAlerts: z.boolean(),
      hideAmountsOnLockScreen: z.boolean().default(true),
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
  weeklyDeadlineSundayHour: z.number().int().min(0).max(23),
  tieBreaker: z.enum(['most_weeks_won', 'earliest_to_target', 'acknowledged_first', 'shared_tie']),
  winnerReward: z.string().trim().max(240),
});

export const categoryCreateSchema = z.object({
  competitionId: z.string().trim().min(1),
  name: z.string().trim().min(2).max(48),
});

export const incomeCreateSchema = z.object({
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
  idempotencyKey: z.string().trim().max(80).optional(),
});

export const incomeAcknowledgeSchema = z.object({
  note: z.string().trim().max(300).default(''),
});

export const goalCreateSchema = z.object({
  isShared: z.boolean().default(false),
  type: z.enum(['weekly_income', 'monthly_income', 'quarterly_income', 'annual_income']),
  title: z.string().trim().min(2).max(120),
  description: z.string().trim().max(400).default(''),
  targetAmountMajor: z.union([z.string(), z.number()]),
  deadline: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export const weeklyReviewSchema = z.object({
  weekNumber: z.number().int().min(1).max(52),
  q1EarnedSummary: z.string().trim().min(2).max(1000),
  q2IncomeDrivers: z.string().trim().min(2).max(1000),
  q3WhatWorked: z.string().trim().min(2).max(1000),
  q4Challenges: z.string().trim().min(2).max(1000),
  q5Improvements: z.string().trim().min(2).max(1000),
  q6NextWeekTargetMajor: z.union([z.string(), z.number()]),
  q7NextWeekActions: z.string().trim().min(2).max(1200),
  q8PartnerSupport: z.string().trim().min(2).max(1000),
  commitments: z.array(z.string().trim().min(2).max(200)).min(1).max(6).optional(),
});
