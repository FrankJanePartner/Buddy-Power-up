import React, { useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowUpRight,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  Flame,
  Plus,
  ShieldAlert,
  TrendingUp,
  Trophy,
} from 'lucide-react';
import {
  computeCumulativeSeries,
  computeStandings,
  formatMoney,
  getCompetitionClock,
} from '../shared/finance.ts';
import type { WorkspacePayload } from '../shared/types.ts';
import { Avatar, Button, Card, ProgressBar } from './ui.tsx';

interface DashboardViewProps {
  workspace: WorkspacePayload;
  onNavigate: (tab: string) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({ workspace, onNavigate }) => {
  const [clock, setClock] = useState(() => getCompetitionClock());
  const [copiedInvite, setCopiedInvite] = useState(false);

  useEffect(() => {
    const id = setInterval(() => setClock(getCompetitionClock()), 1000);
    return () => clearInterval(id);
  }, []);

  const participants = workspace.participants ?? [];
  const incomes = workspace.incomes ?? [];
  const reviews = workspace.reviews ?? [];
  const acceptedByUserIds = workspace.agreement?.acceptedByUserIds ?? [];
  const tieBreakerLabel = (workspace.agreement?.tieBreaker ?? 'most_weeks_won').replace(/_/g, ' ');

  const { standings, leadDeltaNgnMinor, combinedEligibleNetNgnMinor } = useMemo(
    () =>
      computeStandings({
        participants,
        incomes,
        reviews,
        agreement: workspace.agreement,
      }),
    [participants, incomes, reviews, workspace.agreement]
  );

  const myStanding = standings.find((s) => s.userId === workspace.currentUser.id) ?? standings[0];
  const partnerStanding = standings.find((s) => s.userId !== workspace.currentUser.id);
  const p1 = standings.find((s) => s.slot === 1) ?? standings[0];
  const p2 = standings.find((s) => s.slot === 2);

  const series = useMemo(
    () =>
      computeCumulativeSeries({
        participants,
        incomes,
      }),
    [participants, incomes]
  );

  const currentWeekNum = clock.currentWeek ?? 1;
  const myCurrentWeekReview = reviews.find(
    (r) => r.userId === workspace.currentUser.id && r.weekNumber === currentWeekNum
  );
  const partnerReviewCount = partnerStanding?.reviewsSubmittedCount ?? 0;

  const recentIncomes = useMemo(
    () =>
      incomes
        .filter((i) => !i.isDeleted)
        .slice(0, 6),
    [incomes]
  );

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const inviteUrl = `${origin}/?invite=${workspace.competition.inviteToken}`;

  const handleCopyInvite = () => {
    if (typeof navigator !== 'undefined') {
      navigator.clipboard?.writeText(inviteUrl);
    }
    setCopiedInvite(true);
    setTimeout(() => setCopiedInvite(false), 2000);
  };

  const needsPartner = participants.length < 2;
  const needsMySignature = !acceptedByUserIds.includes(workspace.currentUser.id);
  const hasPendingAmendment = Boolean(workspace.agreement?.pendingAmendment);

  return (
    <div className="space-y-6">
      {/* Top Countdown & Arena Status Banner */}
      <Card className="p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>{workspace.competition.name}</span>
              <span aria-hidden="true">·</span>
              <span>
                {clock.phase === 'preparation'
                  ? 'Preparation Phase'
                  : clock.phase === 'active'
                    ? `Week ${clock.currentWeek} of 52`
                    : '2027 Season Complete'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {clock.daysRemainingIn2027} days left in 2027
              </span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
              {clock.phase === 'preparation'
                ? 'Pre-Season Launch Countdown'
                : clock.phase === 'active'
                  ? `Week ${clock.currentWeek} Arena Overview`
                  : '2027 Final Arena Standings'}
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Next Sunday Accountability Session:{' '}
              <span className="font-mono text-slate-900 dark:text-slate-200">
                {clock.nextSundayDate}
              </span>{' '}
              (Africa/Lagos)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <div className="rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1116] px-4 py-2.5">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {clock.phase === 'preparation' ? 'Starts Jan 1, 2027' : 'Ends Dec 31, 2027'}
              </div>
              <div className="font-mono text-lg font-semibold text-slate-900 dark:text-white tabular-nums">
                {clock.phase === 'preparation'
                  ? `${clock.countdownToStart.days}d : ${String(clock.countdownToStart.hours).padStart(2, '0')}h : ${String(clock.countdownToStart.minutes).padStart(2, '0')}m : ${String(clock.countdownToStart.seconds).padStart(2, '0')}s`
                  : `${clock.countdownToEnd.days}d : ${String(clock.countdownToEnd.hours).padStart(2, '0')}h : ${String(clock.countdownToEnd.minutes).padStart(2, '0')}m`}
              </div>
            </div>

            <Button onClick={() => onNavigate('income')}>
              <Plus className="h-4 w-4" />
              Log Income
            </Button>
          </div>
        </div>
      </Card>

      {/* Onboarding Action Prompts (only when needed) */}
      {(needsPartner || needsMySignature || hasPendingAmendment) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {needsPartner && (
            <Card className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="text-sm font-semibold text-slate-900 dark:text-white">
                  Invite Your Accountability Partner
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Share this private link so Rival #2 can register and enter the 2027 arena.
                </p>
                <div className="font-mono text-xs text-slate-500 dark:text-slate-400 truncate max-w-sm">
                  {inviteUrl}
                </div>
              </div>
              <Button variant="secondary" size="sm" onClick={handleCopyInvite}>
                {copiedInvite ? (
                  <Check className="h-4 w-4 text-emerald-500" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
                {copiedInvite ? 'Copied Link' : 'Copy Invite Link'}
              </Button>
            </Card>
          )}

          {(needsMySignature || hasPendingAmendment) && (
            <Card className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                  <ShieldAlert className="h-4 w-4 text-[#FF6B1A]" />
                  {hasPendingAmendment
                    ? 'Agreement Amendment Awaiting Acceptance'
                    : 'Sign Competition Agreement'}
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Both participants must accept the rules in Settings to lock the 2027 charter.
                </p>
              </div>
              <Button variant="secondary" size="sm" onClick={() => onNavigate('settings')}>
                Review Rules
                <ArrowUpRight className="h-4 w-4" />
              </Button>
            </Card>
          )}
        </div>
      )}

      {/* 4-Column Primary KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Card className="p-5 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Your Eligible Net</span>
            <span className="font-mono text-[#FF6B1A]">Rank #{myStanding?.rank ?? 1}</span>
          </div>
          <div className="font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {formatMoney(myStanding?.eligibleNetNgnMinor ?? 0, 'NGN')}
          </div>
          <div className="space-y-1.5">
            <ProgressBar
              value={myStanding?.annualTargetCompletionPct ?? 0}
              color={myStanding?.slot === 1 ? 'orange' : 'silver'}
            />
            <div className="flex justify-between text-xs text-slate-500 dark:text-slate-400 font-mono">
              <span>{myStanding?.annualTargetCompletionPct ?? 0}% of annual target</span>
              <span>{formatMoney(workspace.agreement.annualTargetMinor, 'NGN', true)}</span>
            </div>
          </div>
        </Card>

        <Card className="p-5 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>{partnerStanding ? `${partnerStanding.displayName}'s Net` : "Partner's Net"}</span>
            <span className="font-mono">
              {partnerStanding ? `Rank #${partnerStanding.rank}` : 'Slot Open'}
            </span>
          </div>
          <div className="font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {partnerStanding ? formatMoney(partnerStanding.eligibleNetNgnMinor, 'NGN') : '₦0'}
          </div>
          <div className="space-y-1.5">
            <ProgressBar
              value={partnerStanding?.annualTargetCompletionPct ?? 0}
              color={partnerStanding?.slot === 1 ? 'orange' : 'silver'}
            />
            <div className="flex justify-between text-xs text-slate-500 dark:text-slate-400 font-mono">
              <span>{partnerStanding?.annualTargetCompletionPct ?? 0}% of annual target</span>
              <span>{partnerStanding ? `${partnerStanding.weeksWon} wks won` : 'Awaiting join'}</span>
            </div>
          </div>
        </Card>

        <Card className="p-5 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Combined Duo Earnings</span>
            <TrendingUp className="h-4 w-4 text-emerald-500" />
          </div>
          <div className="font-mono text-2xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
            {formatMoney(combinedEligibleNetNgnMinor, 'NGN')}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Combined eligible net wealth built together in 2027
          </div>
        </Card>

        <Card className="p-5 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Leaderboard Spread</span>
            <span className="font-mono">
              {participants.length < 2
                ? 'Solo'
                : standings[0]?.userId === workspace.currentUser.id
                  ? 'Leading'
                  : 'Chasing'}
            </span>
          </div>
          <div className="font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {formatMoney(leadDeltaNgnMinor, 'NGN')}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {participants.length < 2
              ? 'Awaiting Rival #2 to join'
              : leadDeltaNgnMinor === 0
                ? `Tied · ${tieBreakerLabel}`
                : `${standings[0]?.displayName ?? 'Leader'} holds the lead`}
          </div>
        </Card>
      </div>

      {/* Side-by-Side Participant Comparison */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {[p1, p2].map((participant, index) => {
          if (!participant) {
            return (
              <Card key={`empty-${index}`} className="p-6 flex flex-col justify-center items-start gap-3">
                <div className="text-sm font-semibold text-slate-900 dark:text-white">
                  Rival #2 Spot Available
                </div>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Once your friend registers using the private invite link, their head-to-head
                  metrics will appear here.
                </p>
                <Button variant="secondary" size="sm" onClick={handleCopyInvite}>
                  <Copy className="h-4 w-4" />
                  Copy Invite Link
                </Button>
              </Card>
            );
          }

          const isOrange = participant.slot === 1;

          return (
            <Card key={participant.userId} className="p-6 space-y-5">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar
                    src={participant.avatarUrl}
                    name={participant.displayName}
                    slot={participant.slot}
                    size="lg"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white truncate">
                        {participant.displayName}
                      </h2>
                      <span
                        className={`text-xs font-mono ${
                          isOrange ? 'text-[#FF6B1A]' : 'text-slate-500 dark:text-slate-300'
                        }`}
                      >
                        #{participant.rank}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      @{participant.username}
                    </div>
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <div className="text-xs text-slate-500 dark:text-slate-400">Logging Streak</div>
                  <div className="flex items-center justify-end gap-1 font-mono text-sm font-semibold text-slate-900 dark:text-white">
                    <Flame className={`h-4 w-4 ${isOrange ? 'text-[#FF6B1A]' : 'text-slate-400'}`} />
                    {participant.currentConsistencyDays}d
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 pt-4 border-t border-slate-200 dark:border-white/10">
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">This Week</div>
                  <div className="font-mono text-sm font-semibold text-slate-900 dark:text-white tabular-nums mt-0.5">
                    {formatMoney(participant.weeklyNetNgnMinor, 'NGN', true)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">This Month</div>
                  <div className="font-mono text-sm font-semibold text-slate-900 dark:text-white tabular-nums mt-0.5">
                    {formatMoney(participant.monthlyNetNgnMinor, 'NGN', true)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Best Week</div>
                  <div className="font-mono text-sm font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums mt-0.5">
                    {participant.bestWeekNumber
                      ? `W${participant.bestWeekNumber} · ${formatMoney(participant.bestWeekNetNgnMinor, 'NGN', true)}`
                      : '—'}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 pt-3 border-t border-slate-200 dark:border-white/10 text-xs text-slate-600 dark:text-slate-400">
                <div>
                  Weeks Won:{' '}
                  <span className="font-mono text-slate-900 dark:text-white">
                    {participant.weeksWon}
                  </span>
                </div>
                <div>
                  Sunday Reviews:{' '}
                  <span className="font-mono text-slate-900 dark:text-white">
                    {participant.reviewsSubmittedCount}
                  </span>
                </div>
                <div>
                  Acknowledged:{' '}
                  <span className="font-mono text-slate-900 dark:text-white">
                    {formatMoney(participant.acknowledgedNetNgnMinor, 'NGN', true)}
                  </span>
                </div>
              </div>
            </Card>
          );
        })}
      </div>

      {/* Main Cumulative Chart & Sunday Accountability Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-8 p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                52-Week Cumulative Earnings Race
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Realized eligible net NGN across all 52 weeks of 2027
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs">
              {p1 && (
                <span className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                  <span className="h-2.5 w-2.5 rounded-sm bg-[#FF6B1A]" />
                  {p1.displayName}
                </span>
              )}
              {p2 && (
                <span className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                  <span className="h-2.5 w-2.5 rounded-sm bg-slate-400 dark:bg-slate-200" />
                  {p2.displayName}
                </span>
              )}
            </div>
          </div>

          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={series} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="gradP1" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#FF6B1A" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#FF6B1A" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="gradP2" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#94A3B8" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#94A3B8" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                <XAxis
                  dataKey="week"
                  tick={{ fontSize: 11, fill: '#94A3B8' }}
                  interval={4}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: '#94A3B8' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `₦${Number(v).toLocaleString()}`}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#13161C',
                    border: '1px solid rgba(255,255,255,0.12)',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: '#F8FAFC',
                  }}
                  formatter={(value: unknown, name: unknown) => [
                    `₦${Number(value ?? 0).toLocaleString()}`,
                    String(name),
                  ]}
                />
                <Area
                  type="monotone"
                  dataKey="p1Cumulative"
                  name={p1?.displayName ?? 'Rival 1'}
                  stroke="#FF6B1A"
                  strokeWidth={2}
                  fill="url(#gradP1)"
                />
                {p2 && (
                  <Area
                    type="monotone"
                    dataKey="p2Cumulative"
                    name={p2.displayName}
                    stroke="#E2E8F0"
                    strokeWidth={2}
                    fill="url(#gradP2)"
                  />
                )}
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        {/* Sunday Check-In & Season Prize Card */}
        <Card className="lg:col-span-4 p-6 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Sunday Check-In
              </h2>
              <Calendar className="h-4 w-4 text-slate-400" />
            </div>

            <div className="rounded-lg border border-slate-200 dark:border-white/10 p-3.5 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-900 dark:text-white">
                  Week {currentWeekNum} Reflection
                </span>
                <span
                  className={`font-mono ${
                    myCurrentWeekReview ? 'text-emerald-500' : 'text-amber-500'
                  }`}
                >
                  {myCurrentWeekReview ? 'Submitted' : 'Pending'}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Complete the 8 focused Sunday accountability questions and set commitments for next
                week.
              </p>
              <Button
                variant="secondary"
                size="sm"
                className="w-full"
                onClick={() => onNavigate('reviews')}
              >
                {myCurrentWeekReview ? 'View Weekly Review' : 'Start Sunday Review'}
              </Button>
            </div>

            <div className="rounded-lg border border-slate-200 dark:border-white/10 p-3.5 space-y-1.5 text-xs">
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                <span>Your Weekly Target</span>
                <span className="font-mono text-slate-900 dark:text-white">
                  {formatMoney(workspace.agreement.weeklyTargetMinor, 'NGN')}
                </span>
              </div>
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                <span>Your Monthly Target</span>
                <span className="font-mono text-slate-900 dark:text-white">
                  {formatMoney(workspace.agreement.monthlyTargetMinor, 'NGN')}
                </span>
              </div>
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                <span>Partner Reviews Logged</span>
                <span className="font-mono text-slate-900 dark:text-white">
                  {partnerReviewCount} / 52
                </span>
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-200 dark:border-white/10 space-y-1.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
              <Trophy className="h-3.5 w-3.5 text-[#FF6B1A]" />
              2027 Stakes
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {workspace.agreement.winnerReward || 'Agreement stakes not yet set.'}
            </p>
          </div>
        </Card>
      </div>

      {/* Recent Recorded Income Entries */}
      <Card className="p-6 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Recent Income Entries
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Latest entries recorded by you and your accountability partner
            </p>
          </div>
          <Button variant="secondary" size="sm" onClick={() => onNavigate('income')}>
            Open Ledger
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Button>
        </div>

        {recentIncomes.length === 0 ? (
          <div className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
            No income entries recorded yet. Log your first payment to kick off the 2027 standings.
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-white/10">
            {recentIncomes.map((inc) => {
              const owner = participants.find((p) => p.userId === inc.userId);
              return (
                <div
                  key={inc.id}
                  className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar
                      src={owner?.user.avatarUrl}
                      name={owner?.user.displayName ?? 'Rival'}
                      slot={owner?.slot}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 dark:text-white truncate">
                        {inc.sourceName}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {owner?.user.displayName ?? 'Rival'} · {inc.categoryName} ·{' '}
                        <span className="font-mono">{inc.dateReceived}</span>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                    {inc.acknowledgedAt && (
                      <span className="inline-flex items-center gap-1 text-xs text-emerald-500">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Ack
                      </span>
                    )}
                    <div className="font-mono text-sm font-semibold text-slate-900 dark:text-white tabular-nums">
                      {formatMoney(inc.netNgnMinor, 'NGN')}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
};
