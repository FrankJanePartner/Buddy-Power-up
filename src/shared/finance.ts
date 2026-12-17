import type {
  CompetitionAgreement,
  CompetitionParticipant,
  CompetitionWeek,
  CurrencyCode,
  IncomeRecord,
  IncomeSourceNature,
  ParticipantStanding,
  UserPublic,
  WeeklyReview,
  WorkspacePayload,
} from './types.ts';

export const DEFAULT_EXCHANGE_RATE_MICROS: Record<CurrencyCode, number> = {
  NGN: 1_000_000,
  USD: 1_620_000_000,
  GBP: 2_050_000_000,
  EUR: 1_750_000_000,
  CAD: 1_160_000_000,
  GHS: 105_000_000,
  KES: 12_500_000,
};

export const CURRENCY_SYMBOLS: Record<CurrencyCode, string> = {
  NGN: '₦',
  USD: '$',
  GBP: '£',
  EUR: '€',
  CAD: 'CA$',
  GHS: 'GH₵',
  KES: 'KSh',
};

export const DEFAULT_CATEGORIES = [
  { name: 'Freelancing', slug: 'freelancing' },
  { name: 'Business profits', slug: 'business_profits' },
  { name: 'Software development', slug: 'software_development' },
  { name: 'Digital products', slug: 'digital_products' },
  { name: 'Consulting', slug: 'consulting' },
  { name: 'Content creation', slug: 'content_creation' },
  { name: 'Investments', slug: 'investments' },
  { name: 'Commissions', slug: 'commissions' },
  { name: 'Physical services', slug: 'physical_services' },
  { name: 'Other income', slug: 'other_income' },
];

export const EXCLUDED_SOURCE_NATURES: IncomeSourceNature[] = [
  'borrowed',
  'internal_transfer',
  'refund',
  'existing_savings',
];

export function majorToMinor(input: string | number): number {
  const str = String(input).trim().replace(/,/g, '');
  if (!/^-?\d+(\.\d+)?$/.test(str)) {
    throw new Error('Invalid monetary amount');
  }
  const negative = str.startsWith('-');
  const unsigned = negative ? str.slice(1) : str;
  const [wholePart, fracPart = ''] = unsigned.split('.');
  const paddedFrac = (fracPart + '00').slice(0, 2);
  const value = parseInt(wholePart, 10) * 100 + parseInt(paddedFrac, 10);
  return negative ? -value : value;
}

export function minorToMajorString(minor: number): string {
  const negative = minor < 0;
  const abs = Math.abs(Math.round(minor));
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  return `${negative ? '-' : ''}${whole}.${frac.toString().padStart(2, '0')}`;
}

export function formatMoney(minor: number, currency: CurrencyCode = 'NGN', compact = false): string {
  const symbol = CURRENCY_SYMBOLS[currency] ?? `${currency} `;
  const negative = minor < 0;
  const absMinor = Math.abs(Math.round(minor));
  const major = absMinor / 100;

  if (compact && major >= 1_000_000) {
    return `${negative ? '-' : ''}${symbol}${(major / 1_000_000).toFixed(2)}M`;
  }
  if (compact && major >= 100_000) {
    return `${negative ? '-' : ''}${symbol}${(major / 1_000).toFixed(1)}K`;
  }

  const whole = Math.floor(absMinor / 100);
  const frac = absMinor % 100;
  const wholeFormatted = whole.toLocaleString('en-US');
  const suffix = frac === 0 ? '' : `.${frac.toString().padStart(2, '0')}`;
  return `${negative ? '-' : ''}${symbol}${wholeFormatted}${suffix}`;
}

export function rateToMicros(rateMajor: string | number): number {
  const num = Number(rateMajor);
  if (!Number.isFinite(num) || num <= 0) {
    throw new Error('Exchange rate must be greater than zero');
  }
  return Math.round(num * 1_000_000);
}

export function microsToRateDisplay(rateMicros: number): string {
  return (rateMicros / 1_000_000).toFixed(2);
}

export function convertToNgnMinor(amountMinor: number, rateMicros: number): number {
  return Math.round((amountMinor * rateMicros) / 1_000_000);
}

let cachedWeeks2027: CompetitionWeek[] | null = null;

function formatUtcDate(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addUtcDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return formatUtcDate(dt);
}

export function get2027Weeks(): CompetitionWeek[] {
  if (cachedWeeks2027) return cachedWeeks2027;
  const weeks: CompetitionWeek[] = [];

  weeks.push({
    weekNumber: 1,
    startDate: '2027-01-01',
    endDate: '2027-01-10',
    days: 10,
    label: 'W01 · Jan 1 – Jan 10',
  });

  let cursor = '2027-01-11';
  for (let w = 2; w <= 51; w++) {
    const endDate = addUtcDays(cursor, 6);
    weeks.push({
      weekNumber: w,
      startDate: cursor,
      endDate,
      days: 7,
      label: `W${String(w).padStart(2, '0')} · ${cursor.slice(5)} – ${endDate.slice(5)}`,
    });
    cursor = addUtcDays(endDate, 1);
  }

  weeks.push({
    weekNumber: 52,
    startDate: '2027-12-27',
    endDate: '2027-12-31',
    days: 5,
    label: 'W52 · Dec 27 – Dec 31',
  });

  cachedWeeks2027 = weeks;
  return weeks;
}

export function getWeekForDate(dateStr: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  if (dateStr < '2027-01-01' || dateStr > '2027-12-31') return null;
  const weeks = get2027Weeks();
  for (const w of weeks) {
    if (dateStr >= w.startDate && dateStr <= w.endDate) {
      return w.weekNumber;
    }
  }
  return null;
}

export function getLagosDateString(now: Date = new Date()): string {
  const lagosMs = now.getTime() + 3600 * 1000;
  return formatUtcDate(new Date(lagosMs));
}

export function getCompetitionClock(now: Date = new Date()) {
  const startMs = Date.parse('2027-01-01T00:00:00+01:00');
  const endMs = Date.parse('2027-12-31T23:59:59+01:00');
  const nowMs = now.getTime();
  const lagosDate = getLagosDateString(now);
  const currentWeek = getWeekForDate(lagosDate);

  const phase: 'preparation' | 'active' | 'ended' =
    nowMs < startMs ? 'preparation' : nowMs <= endMs ? 'active' : 'ended';

  const msToStart = Math.max(0, startMs - nowMs);
  const msToEnd = Math.max(0, endMs - nowMs);

  const daysRemainingIn2027 =
    nowMs < startMs
      ? 365
      : nowMs > endMs
        ? 0
        : Math.ceil((endMs - nowMs) / (1000 * 60 * 60 * 24));

  const formatCountdown = (ms: number) => {
    const totalSeconds = Math.floor(ms / 1000);
    const days = Math.floor(totalSeconds / 86400);
    const hours = Math.floor((totalSeconds % 86400) / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    return { days, hours, minutes, seconds };
  };

  const lagosNow = new Date(nowMs + 3600 * 1000);
  const dayOfWeek = lagosNow.getUTCDay();
  const daysUntilSunday = dayOfWeek === 0 ? 0 : 7 - dayOfWeek;
  const nextSundayDate = addUtcDays(lagosDate, daysUntilSunday);

  return {
    phase,
    lagosDate,
    currentWeek,
    daysRemainingIn2027,
    countdownToStart: formatCountdown(msToStart),
    countdownToEnd: formatCountdown(msToEnd),
    nextSundayDate,
  };
}

export function evaluateIncomeEligibility(params: {
  sourceNature: IncomeSourceNature;
  categorySlug: string;
  dateReceived: string;
  isRealized: boolean;
  agreement: CompetitionAgreement;
  competitionYear?: number;
}): { isEligible: boolean; reason: string; weekNumber: number | null } {
  const {
    sourceNature,
    categorySlug,
    dateReceived,
    isRealized,
    agreement,
    competitionYear = 2027,
  } = params;

  const weekNumber = competitionYear === 2027 ? getWeekForDate(dateReceived) : null;

  if (EXCLUDED_SOURCE_NATURES.includes(sourceNature)) {
    return {
      isEligible: false,
      reason: `Excluded source type (${sourceNature.replace(/_/g, ' ')}) cannot count toward competition earnings.`,
      weekNumber,
    };
  }

  if (!isRealized) {
    return {
      isEligible: false,
      reason: 'Unrealized or expected income is excluded until payment is actually received.',
      weekNumber,
    };
  }

  if (competitionYear === 2027 && (dateReceived < '2027-01-01' || dateReceived > '2027-12-31')) {
    return {
      isEligible: false,
      reason: `Date ${dateReceived} is outside the official 2027 competition window (Jan 1 – Dec 31, 2027).`,
      weekNumber: null,
    };
  }

  if (sourceNature === 'salary' && !agreement.countSalary) {
    return {
      isEligible: false,
      reason: 'Regular employment salaries are excluded under the active Competition Agreement.',
      weekNumber,
    };
  }

  if (sourceNature === 'business_profit' && !agreement.countBusinessProfits) {
    return {
      isEligible: false,
      reason: 'Business profits are disabled under the active Competition Agreement.',
      weekNumber,
    };
  }

  if (sourceNature === 'investment_return' && !agreement.countInvestmentReturns) {
    return {
      isEligible: false,
      reason: 'Investment returns are disabled under the active Competition Agreement.',
      weekNumber,
    };
  }

  if (sourceNature === 'gift' && !agreement.countGifts) {
    return {
      isEligible: false,
      reason: 'Gifts are excluded under the active Competition Agreement.',
      weekNumber,
    };
  }

  const eligibleCategories = Array.isArray(agreement?.eligibleCategories)
    ? agreement.eligibleCategories
    : [];
  if (
    eligibleCategories.length > 0 &&
    !eligibleCategories.includes(categorySlug)
  ) {
    return {
      isEligible: false,
      reason: `Category "${categorySlug}" is not enabled in the active Competition Agreement.`,
      weekNumber,
    };
  }

  return {
    isEligible: true,
    reason: 'Eligible realized income under active competition rules.',
    weekNumber,
  };
}

export function getQuarterForDate(dateStr: string): number {
  const month = parseInt(dateStr.slice(5, 7), 10);
  if (month <= 3) return 1;
  if (month <= 6) return 2;
  if (month <= 9) return 3;
  return 4;
}

export function computeStandings(params: {
  participants: Array<CompetitionParticipant & { user: UserPublic }>;
  incomes: IncomeRecord[];
  reviews?: WeeklyReview[];
  agreement: CompetitionAgreement;
  referenceDate?: string;
}): {
  standings: ParticipantStanding[];
  weeklyWinners: Record<number, string | 'tie' | null>;
  leadDeltaNgnMinor: number;
  combinedEligibleNetNgnMinor: number;
} {
  const {
    participants: rawParticipants,
    incomes: rawIncomes,
    reviews: rawReviews,
    agreement,
    referenceDate,
  } = params;
  const participants = Array.isArray(rawParticipants) ? rawParticipants : [];
  const incomes = Array.isArray(rawIncomes) ? rawIncomes : [];
  const reviews = Array.isArray(rawReviews) ? rawReviews : [];
  const activeDate = referenceDate ?? getLagosDateString();
  const refWeek = getWeekForDate(activeDate) ?? 1;
  const refMonth = activeDate.startsWith('2027-') ? activeDate.slice(0, 7) : '2027-01';
  const refQuarter = activeDate.startsWith('2027-') ? getQuarterForDate(activeDate) : 1;

  const validIncomes = incomes.filter((i) => i && !i.isDeleted);

  const weeklyTotalsByUser: Record<string, Record<number, number>> = {};
  for (const p of participants) {
    weeklyTotalsByUser[p.userId] = {};
  }

  for (const inc of validIncomes) {
    if (!inc.isEligible) continue;
    if (inc.weekNumber !== null && weeklyTotalsByUser[inc.userId]) {
      weeklyTotalsByUser[inc.userId][inc.weekNumber] =
        (weeklyTotalsByUser[inc.userId][inc.weekNumber] ?? 0) + inc.netNgnMinor;
    }
  }

  const weeklyWinners: Record<number, string | 'tie' | null> = {};
  const weeksWonByUser: Record<string, number> = {};
  const currentStreakByUser: Record<string, number> = {};
  const longestStreakByUser: Record<string, number> = {};

  for (const p of participants) {
    weeksWonByUser[p.userId] = 0;
    currentStreakByUser[p.userId] = 0;
    longestStreakByUser[p.userId] = 0;
  }

  for (let w = 1; w <= 52; w++) {
    const entries = participants.map((p) => ({
      userId: p.userId,
      amount: weeklyTotalsByUser[p.userId]?.[w] ?? 0,
    }));
    const maxAmt = Math.max(...entries.map((e) => e.amount), 0);
    if (maxAmt <= 0) {
      weeklyWinners[w] = null;
      for (const p of participants) currentStreakByUser[p.userId] = 0;
      continue;
    }
    const winners = entries.filter((e) => e.amount === maxAmt);
    if (winners.length > 1) {
      weeklyWinners[w] = 'tie';
      for (const p of participants) currentStreakByUser[p.userId] = 0;
    } else {
      const winnerId = winners[0].userId;
      weeklyWinners[w] = winnerId;
      weeksWonByUser[winnerId] = (weeksWonByUser[winnerId] ?? 0) + 1;
      for (const p of participants) {
        if (p.userId === winnerId) {
          currentStreakByUser[p.userId] += 1;
          if (currentStreakByUser[p.userId] > longestStreakByUser[p.userId]) {
            longestStreakByUser[p.userId] = currentStreakByUser[p.userId];
          }
        } else {
          currentStreakByUser[p.userId] = 0;
        }
      }
    }
  }

  const standings: ParticipantStanding[] = participants.map((p) => {
    const userIncomes = validIncomes.filter((i) => i.userId === p.userId);
    const eligible = userIncomes.filter((i) => i.isEligible);

    let eligibleNetNgnMinor = 0;
    let acknowledgedNetNgnMinor = 0;
    let grossNgnMinor = 0;
    let directExpenseNgnMinor = 0;
    let weeklyNetNgnMinor = 0;
    let monthlyNetNgnMinor = 0;
    let quarterlyNetNgnMinor = 0;

    for (const inc of eligible) {
      eligibleNetNgnMinor += inc.netNgnMinor;
      grossNgnMinor += inc.grossNgnMinor;
      directExpenseNgnMinor += inc.directExpenseNgnMinor;
      if (inc.acknowledgedByUserId) {
        acknowledgedNetNgnMinor += inc.netNgnMinor;
      }
      if (inc.weekNumber === refWeek) {
        weeklyNetNgnMinor += inc.netNgnMinor;
      }
      if (inc.dateReceived.startsWith(refMonth)) {
        monthlyNetNgnMinor += inc.netNgnMinor;
      }
      if (inc.dateReceived.startsWith('2027-') && getQuarterForDate(inc.dateReceived) === refQuarter) {
        quarterlyNetNgnMinor += inc.netNgnMinor;
      }
    }

    let bestWeekNumber: number | null = null;
    let bestWeekNetNgnMinor = 0;
    for (const [wkStr, amt] of Object.entries(weeklyTotalsByUser[p.userId] ?? {})) {
      if (amt > bestWeekNetNgnMinor) {
        bestWeekNetNgnMinor = amt;
        bestWeekNumber = Number(wkStr);
      }
    }

    const activityDates = new Set<string>();
    for (const inc of userIncomes) activityDates.add(inc.dateReceived);
    let streak = 0;
    let cursor = activeDate;
    if (!activityDates.has(cursor)) {
      cursor = addUtcDays(cursor, -1);
    }
    while (activityDates.has(cursor)) {
      streak += 1;
      cursor = addUtcDays(cursor, -1);
    }

    const reviewsSubmittedCount = reviews.filter((r) => r.userId === p.userId).length;
    const annualTargetCompletionPct =
      agreement.annualTargetMinor > 0
        ? Math.min(999, Math.round((eligibleNetNgnMinor / agreement.annualTargetMinor) * 1000) / 10)
        : 0;

    return {
      userId: p.userId,
      slot: p.slot,
      displayName: p.user.displayName,
      username: p.user.username,
      avatarUrl: p.user.avatarUrl,
      accentColor: p.accentColor,
      eligibleNetNgnMinor,
      acknowledgedNetNgnMinor,
      grossNgnMinor,
      directExpenseNgnMinor,
      weeklyNetNgnMinor,
      monthlyNetNgnMinor,
      quarterlyNetNgnMinor,
      annualTargetCompletionPct,
      weeksWon: weeksWonByUser[p.userId] ?? 0,
      longestWinStreak: longestStreakByUser[p.userId] ?? 0,
      currentConsistencyDays: streak,
      bestWeekNumber,
      bestWeekNetNgnMinor,
      reviewsSubmittedCount,
      rank: 1,
    };
  });

  standings.sort((a, b) => {
    if (b.eligibleNetNgnMinor !== a.eligibleNetNgnMinor) {
      return b.eligibleNetNgnMinor - a.eligibleNetNgnMinor;
    }
    if (agreement.tieBreaker === 'acknowledged_first' && b.acknowledgedNetNgnMinor !== a.acknowledgedNetNgnMinor) {
      return b.acknowledgedNetNgnMinor - a.acknowledgedNetNgnMinor;
    }
    if (agreement.tieBreaker === 'most_weeks_won' && b.weeksWon !== a.weeksWon) {
      return b.weeksWon - a.weeksWon;
    }
    return a.slot - b.slot;
  });

  standings.forEach((s, idx) => {
    if (
      idx > 0 &&
      s.eligibleNetNgnMinor === standings[idx - 1].eligibleNetNgnMinor &&
      agreement.tieBreaker === 'shared_tie'
    ) {
      s.rank = standings[idx - 1].rank;
    } else if (
      idx > 0 &&
      s.eligibleNetNgnMinor === standings[idx - 1].eligibleNetNgnMinor &&
      s.acknowledgedNetNgnMinor === standings[idx - 1].acknowledgedNetNgnMinor &&
      s.weeksWon === standings[idx - 1].weeksWon
    ) {
      s.rank = standings[idx - 1].rank;
    } else {
      s.rank = idx + 1;
    }
  });

  const combinedEligibleNetNgnMinor = standings.reduce((acc, s) => acc + s.eligibleNetNgnMinor, 0);
  const leadDeltaNgnMinor =
    standings.length >= 2
      ? Math.abs(standings[0].eligibleNetNgnMinor - standings[1].eligibleNetNgnMinor)
      : 0;

  return {
    standings,
    weeklyWinners,
    leadDeltaNgnMinor,
    combinedEligibleNetNgnMinor,
  };
}

export function computeCumulativeSeries(params: {
  participants: Array<CompetitionParticipant & { user: UserPublic }>;
  incomes: IncomeRecord[];
  maxWeek?: number;
}) {
  const participants = Array.isArray(params.participants) ? params.participants : [];
  const incomes = Array.isArray(params.incomes) ? params.incomes : [];
  const maxWeek = params.maxWeek ?? 52;
  const weeks = get2027Weeks().slice(0, maxWeek);
  const p1 = participants.find((p) => p.slot === 1);
  const p2 = participants.find((p) => p.slot === 2);

  let p1Cum = 0;
  let p2Cum = 0;

  return weeks.map((w) => {
    const wIncomes = incomes.filter(
      (i) => i && !i.isDeleted && i.isEligible && i.weekNumber === w.weekNumber
    );
    const p1Week = p1
      ? wIncomes.filter((i) => i.userId === p1.userId).reduce((a, b) => a + b.netNgnMinor, 0)
      : 0;
    const p2Week = p2
      ? wIncomes.filter((i) => i.userId === p2.userId).reduce((a, b) => a + b.netNgnMinor, 0)
      : 0;

    p1Cum += p1Week;
    p2Cum += p2Week;

    return {
      week: `W${w.weekNumber}`,
      weekNumber: w.weekNumber,
      p1Weekly: Math.round(p1Week / 100),
      p2Weekly: Math.round(p2Week / 100),
      p1Cumulative: Math.round(p1Cum / 100),
      p2Cumulative: Math.round(p2Cum / 100),
      leadGap: Math.round((p1Cum - p2Cum) / 100),
    };
  });
}

export function computeProjections(params: {
  currentNetNgnMinor: number;
  annualTargetMinor: number;
  now?: Date;
}) {
  const { currentNetNgnMinor, annualTargetMinor, now = new Date() } = params;
  const clock = getCompetitionClock(now);
  const elapsedWeeks =
    clock.phase === 'preparation' ? 0 : clock.phase === 'ended' ? 52 : Math.max(1, clock.currentWeek ?? 1);
  const remainingWeeks = Math.max(0, 52 - elapsedWeeks);

  const avgWeeklyMinor = elapsedWeeks > 0 ? Math.round(currentNetNgnMinor / elapsedWeeks) : 0;
  const estimatedYearEndMinor =
    elapsedWeeks > 0 ? currentNetNgnMinor + avgWeeklyMinor * remainingWeeks : currentNetNgnMinor;

  const remainingToTargetMinor = Math.max(0, annualTargetMinor - currentNetNgnMinor);
  const requiredWeeklyPaceMinor =
    remainingWeeks > 0 ? Math.round(remainingToTargetMinor / remainingWeeks) : remainingToTargetMinor;

  return {
    isEstimate: true,
    elapsedWeeks,
    remainingWeeks,
    avgWeeklyMinor,
    estimatedYearEndMinor,
    remainingToTargetMinor,
    requiredWeeklyPaceMinor,
  };
}

export function formatCsvEscape(val: unknown): string {
  let str = String(val ?? '');
  const isFormula = /^[=+\-@\t\r]/.test(str);
  if (isFormula) {
    str = `'${str}`;
  }
  if (isFormula || str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildIncomesCsv(incomes: IncomeRecord[], usersById: Record<string, UserPublic>): string {
  const headers = [
    'ID',
    'Participant',
    'Date Received',
    'Week 2027',
    'Source Name',
    'Category',
    'Source Nature',
    'Currency',
    'Gross (Original)',
    'Direct Expense (Original)',
    'Net (Original)',
    'Exchange Rate to NGN',
    'Gross NGN',
    'Direct Expense NGN',
    'Net NGN',
    'Eligible',
    'Realized',
    'Partner Acknowledged',
    'Payment Reference',
    'Created At',
  ];

  const rows = incomes
    .filter((i) => !i.isDeleted)
    .map((i) => [
      i.id,
      usersById[i.userId]?.displayName ?? i.userId,
      i.dateReceived,
      i.weekNumber ?? 'Outside 2027',
      i.sourceName,
      i.categoryName,
      i.sourceNature,
      i.currency,
      minorToMajorString(i.grossAmountMinor),
      minorToMajorString(i.directExpenseMinor),
      minorToMajorString(i.netAmountMinor),
      microsToRateDisplay(i.exchangeRateMicros),
      minorToMajorString(i.grossNgnMinor),
      minorToMajorString(i.directExpenseNgnMinor),
      minorToMajorString(i.netNgnMinor),
      i.isEligible ? 'Yes' : 'No',
      i.isRealized ? 'Yes' : 'No',
      i.acknowledgedByUserId ? 'Yes' : 'No',
      i.paymentReference,
      i.createdAt,
    ]);

  return [headers, ...rows].map((r) => r.map(formatCsvEscape).join(',')).join('\n');
}

const DEFAULT_PREFS = {
  sundayReminder: true,
  sundayReminderHourLagos: 18,
  deadlineAlerts: true,
  partnerReviewAlerts: true,
  milestoneAlerts: true,
  hideAmountsOnLockScreen: true,
};

function normalizeTieBreakerValue(value: unknown): CompetitionAgreement['tieBreaker'] {
  if (value === 'verified_first' || value === 'acknowledged_first') return 'acknowledged_first';
  if (
    value === 'most_weeks_won' ||
    value === 'earliest_to_target' ||
    value === 'shared_tie'
  ) {
    return value;
  }
  return 'most_weeks_won';
}

function normalizeUserPublic(raw: unknown): UserPublic {
  const u = (raw && typeof raw === 'object' ? raw : {}) as Partial<UserPublic>;
  return {
    id: String(u.id ?? ''),
    email: String(u.email ?? ''),
    username: String(u.username ?? ''),
    displayName: String(u.displayName ?? 'Participant'),
    avatarUrl: String(u.avatarUrl ?? ''),
    timezone: String(u.timezone ?? 'Africa/Lagos'),
    preferredCurrency: (u.preferredCurrency ?? 'NGN') as CurrencyCode,
    bio: String(u.bio ?? ''),
    notificationPrefs: {
      ...DEFAULT_PREFS,
      ...(u.notificationPrefs && typeof u.notificationPrefs === 'object'
        ? u.notificationPrefs
        : {}),
    },
    createdAt: String(u.createdAt ?? new Date().toISOString()),
    updatedAt: String(u.updatedAt ?? new Date().toISOString()),
  };
}

export function normalizeWorkspacePayload(raw: unknown): WorkspacePayload {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Incomplete workspace response received from server.');
  }
  const obj = raw as Record<string, unknown>;
  const rawUser = obj.currentUser as Record<string, unknown> | undefined;
  const rawCompetition = obj.competition as Record<string, unknown> | undefined;

  if (!rawUser?.id || !rawCompetition?.id) {
    throw new Error('Workspace payload is missing required account or competition details.');
  }

  const competitionId = String(rawCompetition.id);
  const currentUser = normalizeUserPublic(rawUser);

  const rawParticipants = Array.isArray(obj.participants) ? obj.participants : [];
  const participants = rawParticipants
    .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === 'object'))
    .map((p) => ({
      id: String(p.id ?? ''),
      competitionId: String(p.competitionId ?? competitionId),
      userId: String(p.userId ?? ''),
      slot: (p.slot === 2 ? 2 : 1) as 1 | 2,
      accentColor: String(p.accentColor ?? (p.slot === 2 ? '#E2E8F0' : '#FF6B1A')),
      joinedAt: String(p.joinedAt ?? new Date().toISOString()),
      user: normalizeUserPublic(p.user),
    }));

  const rawAgreement =
    obj.agreement && typeof obj.agreement === 'object'
      ? (obj.agreement as Partial<CompetitionAgreement>)
      : undefined;

  const rawPending =
    rawAgreement?.pendingAmendment && typeof rawAgreement.pendingAmendment === 'object'
      ? rawAgreement.pendingAmendment
      : null;

  const agreement: CompetitionAgreement = {
    id: String(rawAgreement?.id ?? `agr_${competitionId}`),
    competitionId: String(rawAgreement?.competitionId ?? competitionId),
    activeVersion: Number(rawAgreement?.activeVersion ?? 1) || 1,
    annualTargetMinor: Number(rawAgreement?.annualTargetMinor ?? 10_000_000 * 100) || 0,
    monthlyTargetMinor: Number(rawAgreement?.monthlyTargetMinor ?? 850_000 * 100) || 0,
    weeklyTargetMinor: Number(rawAgreement?.weeklyTargetMinor ?? 200_000 * 100) || 0,
    eligibleCategories: Array.isArray(rawAgreement?.eligibleCategories)
      ? rawAgreement.eligibleCategories.map(String)
      : DEFAULT_CATEGORIES.map((c) => c.slug),
    countSalary: Boolean(rawAgreement?.countSalary ?? false),
    countBusinessProfits: Boolean(rawAgreement?.countBusinessProfits ?? true),
    countInvestmentReturns: Boolean(rawAgreement?.countInvestmentReturns ?? true),
    countGifts: Boolean(rawAgreement?.countGifts ?? false),
    weeklyDeadlineSundayHour: Number(rawAgreement?.weeklyDeadlineSundayHour ?? 22) || 22,
    scoringMetric: 'net_eligible_ngn',
    tieBreaker: normalizeTieBreakerValue(rawAgreement?.tieBreaker),
    winnerReward: String(rawAgreement?.winnerReward ?? ''),
    acceptedByUserIds: Array.isArray(rawAgreement?.acceptedByUserIds)
      ? rawAgreement.acceptedByUserIds.map(String)
      : [],
    status:
      rawAgreement?.status === 'active' || rawAgreement?.status === 'pending_amendment'
        ? rawAgreement.status
        : 'draft',
    pendingAmendment: rawPending
      ? {
          proposedByUserId: String(rawPending.proposedByUserId ?? ''),
          proposedAt: String(rawPending.proposedAt ?? new Date().toISOString()),
          summary: String(rawPending.summary ?? 'Proposed rules update'),
          annualTargetMinor: Number(rawPending.annualTargetMinor ?? 0) || 0,
          monthlyTargetMinor: Number(rawPending.monthlyTargetMinor ?? 0) || 0,
          weeklyTargetMinor: Number(rawPending.weeklyTargetMinor ?? 0) || 0,
          eligibleCategories: Array.isArray(rawPending.eligibleCategories)
            ? rawPending.eligibleCategories.map(String)
            : [],
          countSalary: Boolean(rawPending.countSalary ?? false),
          countBusinessProfits: Boolean(rawPending.countBusinessProfits ?? true),
          countInvestmentReturns: Boolean(rawPending.countInvestmentReturns ?? true),
          countGifts: Boolean(rawPending.countGifts ?? false),
          weeklyDeadlineSundayHour: Number(rawPending.weeklyDeadlineSundayHour ?? 22) || 22,
          tieBreaker: normalizeTieBreakerValue(rawPending.tieBreaker),
          winnerReward: String(rawPending.winnerReward ?? ''),
          acceptedByUserIds: Array.isArray(rawPending.acceptedByUserIds)
            ? rawPending.acceptedByUserIds.map(String)
            : [],
        }
      : null,
    updatedAt: String(rawAgreement?.updatedAt ?? new Date().toISOString()),
  };

  const agreementVersions = Array.isArray(obj.agreementVersions)
    ? obj.agreementVersions.map((v: Record<string, unknown>) => ({
        id: String(v.id ?? ''),
        competitionId: String(v.competitionId ?? competitionId),
        version: Number(v.version ?? 1) || 1,
        summary: String(v.summary ?? ''),
        snapshot: (v.snapshot && typeof v.snapshot === 'object'
          ? v.snapshot
          : {}) as WorkspacePayload['agreementVersions'][number]['snapshot'],
        acceptedByUserIds: Array.isArray(v.acceptedByUserIds)
          ? v.acceptedByUserIds.map(String)
          : [],
        createdByUserId: String(v.createdByUserId ?? ''),
        createdAt: String(v.createdAt ?? new Date().toISOString()),
      }))
    : [];

  const categories = Array.isArray(obj.categories) ? obj.categories : [];
  const incomes = Array.isArray(obj.incomes) ? obj.incomes : [];
  const goals = Array.isArray(obj.goals) ? obj.goals : [];
  const reviews = Array.isArray(obj.reviews)
    ? obj.reviews.map((r: Record<string, unknown>) => {
        const ans = (r.answers && typeof r.answers === 'object' ? r.answers : {}) as Record<
          string,
          unknown
        >;
        return {
          ...(r as unknown as WeeklyReview),
          commitments: Array.isArray(r.commitments) ? r.commitments.map(String) : [],
          answers: {
            q1EarnedSummary: String(ans.q1EarnedSummary ?? ''),
            q2IncomeDrivers: String(ans.q2IncomeDrivers ?? ''),
            q3WhatWorked: String(ans.q3WhatWorked ?? ''),
            q4Challenges: String(ans.q4Challenges ?? ''),
            q5Improvements: String(ans.q5Improvements ?? ''),
            q6NextWeekTargetMinor: Number(ans.q6NextWeekTargetMinor ?? 0) || 0,
            q7NextWeekActions: String(ans.q7NextWeekActions ?? ''),
            q8PartnerSupport: String(ans.q8PartnerSupport ?? ''),
          },
        };
      })
    : [];
  const commitments = Array.isArray(obj.commitments) ? obj.commitments : [];
  const notifications = Array.isArray(obj.notifications) ? obj.notifications : [];
  const auditLogs = Array.isArray(obj.auditLogs) ? obj.auditLogs : [];
  const passkeys = Array.isArray(obj.passkeys) ? obj.passkeys : [];
  const exchangeRates = {
    ...DEFAULT_EXCHANGE_RATE_MICROS,
    ...(obj.exchangeRates && typeof obj.exchangeRates === 'object'
      ? (obj.exchangeRates as Partial<Record<CurrencyCode, number>>)
      : {}),
  };

  return {
    currentUser,
    competition: rawCompetition as unknown as WorkspacePayload['competition'],
    participants,
    agreement,
    agreementVersions,
    categories,
    incomes,
    goals,
    reviews,
    commitments,
    notifications,
    auditLogs,
    exchangeRates,
    passkeys,
    pushSubscriptionCount: Number(obj.pushSubscriptionCount ?? 0) || 0,
  };
}
