import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CheckCircle2, Download, Flame, ShieldCheck, Trophy } from 'lucide-react';
import { api } from '../lib/api.ts';
import {
  computeStandings,
  formatMoney,
  get2027Weeks,
  getCompetitionClock,
  getQuarterForDate,
} from '../shared/finance.ts';
import type { WorkspacePayload } from '../shared/types.ts';
import { Avatar, Button, Card, ProgressBar } from './ui.tsx';

export const LeaderboardView: React.FC<{ workspace: WorkspacePayload }> = ({ workspace }) => {
  const [timeframe, setTimeframe] = useState<'weekly' | 'monthly' | 'quarterly' | 'annual'>(
    'annual'
  );
  const [weekHalf, setWeekHalf] = useState<'h1' | 'h2'>('h1');
  const [exportError, setExportError] = useState('');
  const clock = getCompetitionClock();
  const weeks = get2027Weeks();

  const participants = workspace.participants ?? [];
  const incomes = workspace.incomes ?? [];
  const reviews = workspace.reviews ?? [];
  const tieBreakerLabel = (workspace.agreement?.tieBreaker ?? 'most_weeks_won').replace(/_/g, ' ');

  const { standings, weeklyWinners } = useMemo(
    () =>
      computeStandings({
        participants,
        incomes,
        reviews,
        agreement: workspace.agreement,
      }),
    [participants, incomes, reviews, workspace.agreement]
  );

  const timeframeMetrics = useMemo(() => {
    const activeDate = clock.lagosDate;
    const activeWeek = clock.currentWeek ?? 1;
    const activeMonth = activeDate.startsWith('2027-') ? activeDate.slice(0, 7) : '2027-01';
    const activeQuarter = activeDate.startsWith('2027-') ? getQuarterForDate(activeDate) : 1;

    return standings
      .map((s) => {
        const userIncomes = workspace.incomes.filter(
          (i) => !i.isDeleted && i.userId === s.userId && i.isEligible
        );

        const filtered = userIncomes.filter((i) => {
          if (timeframe === 'weekly') return i.weekNumber === activeWeek;
          if (timeframe === 'monthly') return i.dateReceived.startsWith(activeMonth);
          if (timeframe === 'quarterly')
            return (
              i.dateReceived.startsWith('2027-') &&
              getQuarterForDate(i.dateReceived) === activeQuarter
            );
          return true;
        });

        const netMinor = filtered.reduce((acc, i) => acc + i.netNgnMinor, 0);
        const acknowledgedMinor = filtered
          .filter((i) => Boolean(i.acknowledgedAt))
          .reduce((acc, i) => acc + i.netNgnMinor, 0);
        const unacknowledgedMinor = netMinor - acknowledgedMinor;

        const targetMinor =
          timeframe === 'weekly'
            ? workspace.agreement.weeklyTargetMinor
            : timeframe === 'monthly'
              ? workspace.agreement.monthlyTargetMinor
              : timeframe === 'quarterly'
                ? workspace.agreement.monthlyTargetMinor * 3
                : workspace.agreement.annualTargetMinor;

        const completionPct =
          targetMinor > 0 ? Math.min(999, Math.round((netMinor / targetMinor) * 1000) / 10) : 0;

        return {
          ...s,
          periodNetMinor: netMinor,
          periodAcknowledgedMinor: acknowledgedMinor,
          periodUnacknowledgedMinor: unacknowledgedMinor,
          periodCompletionPct: completionPct,
        };
      })
      .sort((a, b) => b.periodNetMinor - a.periodNetMinor);
  }, [standings, workspace, timeframe, clock]);

  const weeklyBarData = useMemo(() => {
    const p1 = workspace.participants.find((p) => p.slot === 1);
    const p2 = workspace.participants.find((p) => p.slot === 2);
    const slice = weekHalf === 'h1' ? weeks.slice(0, 26) : weeks.slice(26, 52);
    return slice.map((w) => {
      const wIncs = workspace.incomes.filter(
        (i) => !i.isDeleted && i.isEligible && i.weekNumber === w.weekNumber
      );
      return {
        week: `W${w.weekNumber}`,
        p1: Math.round(
          (p1
            ? wIncs.filter((i) => i.userId === p1.userId).reduce((a, b) => a + b.netNgnMinor, 0)
            : 0) / 100
        ),
        p2: Math.round(
          (p2
            ? wIncs.filter((i) => i.userId === p2.userId).reduce((a, b) => a + b.netNgnMinor, 0)
            : 0) / 100
        ),
      };
    });
  }, [workspace, weeks, weekHalf]);

  const leadGap =
    timeframeMetrics.length >= 2
      ? timeframeMetrics[0].periodNetMinor - timeframeMetrics[1].periodNetMinor
      : 0;

  const seasonLeader = standings[0];
  const seasonRunnerUp = standings[1];
  const seasonLeadGap =
    seasonLeader && seasonRunnerUp
      ? seasonLeader.eligibleNetNgnMinor - seasonRunnerUp.eligibleNetNgnMinor
      : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Competition Leaderboard
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Ranked strictly by eligible realized net NGN across 2027
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-[#13161C] border border-slate-200 dark:border-white/10">
          {(['weekly', 'monthly', 'quarterly', 'annual'] as const).map((tf) => (
            <button
              key={tf}
              type="button"
              onClick={() => setTimeframe(tf)}
              className={`min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-md capitalize whitespace-nowrap transition-colors cursor-pointer ${
                timeframe === tf
                  ? 'bg-white dark:bg-[#1E242E] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {tf}
            </button>
          ))}
        </div>
      </div>

      {/* Standings Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {timeframeMetrics.map((m, idx) => {
          const hasTwoParticipants = timeframeMetrics.length >= 2;
          const isLeader = hasTwoParticipants && idx === 0 && leadGap > 0;
          const isTied = hasTwoParticipants && leadGap === 0;
          return (
            <Card key={m.userId} className="p-6 space-y-5">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <div
                    className={`h-10 w-10 rounded-lg font-mono text-base font-bold flex items-center justify-center ${
                      m.slot === 1
                        ? 'bg-[#FF6B1A]/15 text-[#FF6B1A]'
                        : 'bg-slate-200 dark:bg-white/10 text-slate-800 dark:text-slate-200'
                    }`}
                  >
                    #{isTied ? 1 : idx + 1}
                  </div>
                  <Avatar src={m.avatarUrl} name={m.displayName} slot={m.slot} size="md" />
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                        {m.displayName}
                      </h2>
                      {isLeader && <Trophy className="h-4 w-4 text-[#FF6B1A]" />}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {!hasTwoParticipants
                        ? 'Solo pace · Awaiting Rival #2'
                        : isTied
                          ? `Tied · Tie-breaker: ${tieBreakerLabel}`
                          : isLeader
                            ? `Leading by ${formatMoney(leadGap, 'NGN')}`
                            : `Trailing by ${formatMoney(leadGap, 'NGN')}`}
                    </div>
                  </div>
                </div>

                <div className="text-right">
                  <div className="text-xs text-slate-500 dark:text-slate-400 capitalize">
                    {timeframe} Net
                  </div>
                  <div className="font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                    {formatMoney(m.periodNetMinor, 'NGN')}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <ProgressBar
                  value={m.periodCompletionPct}
                  color={m.slot === 1 ? 'orange' : 'silver'}
                />
                <div className="flex justify-between text-xs text-slate-500 dark:text-slate-400 font-mono">
                  <span>{m.periodCompletionPct}% of {timeframe} target</span>
                  <span>Annual: {formatMoney(m.eligibleNetNgnMinor, 'NGN', true)}</span>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4 border-t border-slate-200 dark:border-white/10">
                <div>
                  <div className="flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Acknowledged
                  </div>
                  <div className="font-mono text-sm font-semibold text-slate-900 dark:text-white tabular-nums mt-0.5">
                    {formatMoney(m.periodAcknowledgedMinor, 'NGN', true)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Pending Ack</div>
                  <div className="font-mono text-sm font-semibold text-slate-900 dark:text-white tabular-nums mt-0.5">
                    {formatMoney(m.periodUnacknowledgedMinor, 'NGN', true)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Weeks Won</div>
                  <div className="font-mono text-sm font-semibold text-slate-900 dark:text-white tabular-nums mt-0.5">
                    {m.weeksWon} / 52
                  </div>
                </div>
                <div>
                  <div className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                    <Flame className="h-3.5 w-3.5" />
                    Win Streak
                  </div>
                  <div className="font-mono text-sm font-semibold text-slate-900 dark:text-white tabular-nums mt-0.5">
                    {m.longestWinStreak} wks
                  </div>
                </div>
              </div>
            </Card>
          );
        })}
      </div>

      {/* Weekly Head-to-Head Chart (26-week toggle so all 52 weeks fit cleanly) */}
      <Card className="p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Weekly Net Earnings Comparison ({weekHalf === 'h1' ? 'Weeks 1–26' : 'Weeks 27–52'})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Weekly round totals used to compute weekly round winners and win streaks
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0B0D10] self-start">
            <button
              type="button"
              onClick={() => setWeekHalf('h1')}
              className={`min-h-[34px] px-3 text-xs font-medium rounded-md cursor-pointer ${
                weekHalf === 'h1'
                  ? 'bg-white dark:bg-[#191D25] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-500'
              }`}
            >
              Weeks 1–26
            </button>
            <button
              type="button"
              onClick={() => setWeekHalf('h2')}
              className={`min-h-[34px] px-3 text-xs font-medium rounded-md cursor-pointer ${
                weekHalf === 'h2'
                  ? 'bg-white dark:bg-[#191D25] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-500'
              }`}
            >
              Weeks 27–52
            </button>
          </div>
        </div>
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={weeklyBarData}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
              <XAxis
                dataKey="week"
                tick={{ fontSize: 11, fill: '#94A3B8' }}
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
              <Bar
                dataKey="p1"
                name={workspace.participants.find((p) => p.slot === 1)?.user.displayName ?? 'Rival 1'}
                fill="#FF6B1A"
                radius={[4, 4, 0, 0]}
              />
              {workspace.participants.some((p) => p.slot === 2) && (
                <Bar
                  dataKey="p2"
                  name={
                    workspace.participants.find((p) => p.slot === 2)?.user.displayName ?? 'Rival 2'
                  }
                  fill="#CBD5E1"
                  radius={[4, 4, 0, 0]}
                />
              )}
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>

      {/* 52-Week Victory Matrix */}
      <Card className="p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              52-Week Victory Matrix
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Every day of 2027 mapped cleanly without gaps or overlap (Week 1: Jan 1–10 · Weeks
              2–51: Mon–Sun · Week 52: Dec 27–31)
            </p>
          </div>
          <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#FF6B1A]" /> Rival #1
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-slate-300" /> Rival #2
            </span>
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /> Tie
            </span>
          </div>
        </div>

        <div className="grid grid-cols-4 sm:grid-cols-8 md:grid-cols-13 gap-2">
          {weeks.map((w) => {
            const winner = weeklyWinners[w.weekNumber];
            const p1 = workspace.participants.find((p) => p.slot === 1);
            const p2 = workspace.participants.find((p) => p.slot === 2);
            const isP1 = winner && p1 && winner === p1.userId;
            const isP2 = winner && p2 && winner === p2.userId;
            const isTie = winner === 'tie';

            return (
              <div
                key={w.weekNumber}
                title={`${w.label}`}
                className={`rounded-lg border p-2 text-center font-mono text-xs transition-colors ${
                  isP1
                    ? 'border-[#FF6B1A]/50 bg-[#FF6B1A]/15 text-[#FF6B1A] font-semibold'
                    : isP2
                      ? 'border-slate-400/50 bg-slate-200/70 dark:bg-white/15 text-slate-900 dark:text-white font-semibold'
                      : isTie
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-500'
                        : 'border-slate-200 dark:border-white/8 text-slate-400'
                }`}
              >
                W{String(w.weekNumber).padStart(2, '0')}
              </div>
            );
          })}
        </div>
      </Card>

      {/* Season Champion & Year-End Summary */}
      <Card className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-mono text-[#FF6B1A]">
            <Trophy className="h-4 w-4" />
            {clock.phase === 'ended' ? 'Official 2027 Champion Determination' : 'Current 2027 Pace Leader'}
          </div>
          <div className="text-lg font-display font-bold text-slate-900 dark:text-white">
            {seasonLeadGap > 0 && seasonLeader
              ? `${seasonLeader.displayName} (${formatMoney(seasonLeader.eligibleNetNgnMinor, 'NGN')})`
              : standings.length >= 2
                ? `Deadlocked Tie (${tieBreakerLabel})`
                : seasonLeader
                  ? `${seasonLeader.displayName} (${formatMoney(seasonLeader.eligibleNetNgnMinor, 'NGN')})`
                  : 'Awaiting participants'}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Reward: {workspace.agreement.winnerReward || 'Set reward in Rules & Settings.'}
          </p>
          {exportError && <p className="text-xs text-rose-500">{exportError}</p>}
        </div>

        <Button
          variant="secondary"
          onClick={async () => {
            setExportError('');
            try {
              await api.downloadExport('csv', workspace.competition.id);
            } catch (err: unknown) {
              setExportError(err instanceof Error ? err.message : 'Export failed');
            }
          }}
        >
          <Download className="h-4 w-4" />
          Export Season CSV
        </Button>
      </Card>
    </div>
  );
};
