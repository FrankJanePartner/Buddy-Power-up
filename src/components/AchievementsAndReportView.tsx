import React, { useMemo, useState } from 'react';
import { Award, CheckCircle2, Download, Printer, Sparkles, Trophy } from 'lucide-react';
import { api, getAuthToken } from '../lib/api.ts';
import {
  computeLevelFromXp,
  computeStandings,
  computeStreamProfitability,
  formatMoney,
} from '../shared/finance.ts';
import type { WorkspacePayload } from '../shared/types.ts';
import { Avatar, Button, Card, Input, ProgressBar } from './ui.tsx';

export const AchievementsAndReportView: React.FC<{
  workspace: WorkspacePayload;
  onRefresh: () => void;
  onSwitchCompetition: (compId: string) => void;
}> = ({ workspace, onRefresh, onSwitchCompetition }) => {
  const [editingThreshold, setEditingThreshold] = useState<Record<string, string>>({});
  const [nextYearName, setNextYearName] = useState('RIVAL 2028 · Next Level');
  const [creatingNext, setCreatingNext] = useState(false);

  const { standings, combinedEligibleNetNgnMinor } = useMemo(
    () =>
      computeStandings({
        participants: workspace.participants,
        incomes: workspace.incomes,
        streams: workspace.streams,
        quests: workspace.quests,
        agreement: workspace.agreement,
      }),
    [workspace]
  );

  const levelInfo = computeLevelFromXp(workspace.currentUser.xp);
  const myUnlocked = new Set(
    workspace.userAchievements
      .filter((ua) => ua.userId === workspace.currentUser.id)
      .map((ua) => ua.achievementId)
  );

  const topStreams = useMemo(
    () =>
      computeStreamProfitability(workspace.streams, workspace.incomes)
        .sort((a, b) => b.netNgnMinor - a.netNgnMinor)
        .slice(0, 4),
    [workspace.streams, workspace.incomes]
  );

  const skillsLearned = useMemo(() => {
    return workspace.reviews
      .map((r) => r.answers.q6SkillsLearned)
      .filter((s) => s && s.trim().length > 0);
  }, [workspace.reviews]);

  const officialWinner =
    standings.length >= 2 && standings[0].eligibleNetNgnMinor === standings[1].eligibleNetNgnMinor
      ? 'Shared Tie (Equal Net Eligible NGN)'
      : standings[0]?.displayName ?? 'Pending';

  const handleCreate2028 = async () => {
    setCreatingNext(true);
    try {
      const res = await api.createCompetition({
        name: nextYearName,
        year: workspace.competition.year + 1,
        sourceCompetitionId: workspace.competition.id,
      });
      onSwitchCompetition(res.competitionId);
    } finally {
      setCreatingNext(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Gamification XP & Achievements */}
      <div className="space-y-4 no-print">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
              Achievements & Year-End Report
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              XP & badges reward discipline and consistency — financial winner is determined strictly by net eligible earnings
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#13161C] px-4 py-2.5 w-full sm:w-auto sm:min-w-[220px]">
            <div className="flex justify-between text-xs font-mono mb-1">
              <span className="text-[#FF6B1A] font-semibold">Level {levelInfo.level}</span>
              <span className="text-slate-500 dark:text-slate-400">
                {workspace.currentUser.xp} / {levelInfo.nextLevelXp} XP
              </span>
            </div>
            <ProgressBar value={levelInfo.progressPct} color="orange" />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {workspace.achievements.map((ach) => {
            const unlocked = myUnlocked.has(ach.id);
            const isMoney = ach.metric === 'net_ngn_minor';
            return (
              <Card key={ach.id} className="p-5 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div
                      className={`h-9 w-9 rounded-lg flex items-center justify-center ${
                        unlocked
                          ? 'bg-emerald-500/15 text-emerald-500'
                          : 'bg-slate-100 dark:bg-white/5 text-slate-400'
                      }`}
                    >
                      {unlocked ? <CheckCircle2 className="h-5 w-5" /> : <Award className="h-5 w-5" />}
                    </div>
                    <div>
                      <div className="text-sm font-semibold text-slate-900 dark:text-white">
                        {ach.title}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        +{ach.xpReward} XP · {unlocked ? 'Unlocked' : 'Locked'}
                      </div>
                    </div>
                  </div>
                </div>

                <p className="text-xs text-slate-600 dark:text-slate-400">{ach.description}</p>

                <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-white/5 text-xs">
                  <span className="text-slate-500 dark:text-slate-400 shrink-0">Threshold:</span>
                  <Input
                    type="number"
                    min="1"
                    value={
                      editingThreshold[ach.id] ??
                      String(isMoney ? Math.round(ach.threshold / 100) : ach.threshold)
                    }
                    onChange={(e) =>
                      setEditingThreshold((prev) => ({ ...prev, [ach.id]: e.target.value }))
                    }
                    className="min-h-[36px] text-base sm:text-xs font-mono py-1"
                  />
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={async () => {
                      const raw = Number(editingThreshold[ach.id]);
                      if (!Number.isFinite(raw) || raw <= 0) return;
                      await api.updateAchievementThreshold(
                        ach.id,
                        isMoney ? Math.round(raw * 100) : Math.round(raw)
                      );
                      onRefresh();
                    }}
                  >
                    Set
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      </div>

      {/* Annual Financial Report & Celebration Card */}
      <Card className="p-6 sm:p-8 space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 dark:border-white/10 pb-5">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-mono text-[#FF6B1A]">
              <Sparkles className="h-4 w-4" />
              {workspace.competition.year} Annual Financial Report
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
              {workspace.competition.name} — Year-End Summary
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2 no-print">
            <Button variant="secondary" onClick={() => window.print()}>
              <Printer className="h-4 w-4" />
              Print / Save PDF
            </Button>
            <a
              href={`/api/export/csv?competitionId=${encodeURIComponent(
                workspace.competition.id
              )}&token=${encodeURIComponent(getAuthToken() || '')}`}
              className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 bg-white text-slate-900 hover:bg-slate-50 dark:border-white/12 dark:bg-[#191D25] dark:text-slate-100"
            >
              <Download className="h-4 w-4" />
              Export CSV
            </a>
          </div>
        </div>

        {/* Official Champion Banner */}
        <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1116] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="h-12 w-12 rounded-xl bg-[#FF6B1A]/15 text-[#FF6B1A] flex items-center justify-center">
              <Trophy className="h-6 w-6" />
            </div>
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Official {workspace.competition.year} Financial Champion
              </div>
              <div className="font-display text-xl font-bold text-slate-900 dark:text-white">
                {officialWinner}
              </div>
            </div>
          </div>

          <div className="text-left sm:text-right">
            <div className="text-xs text-slate-500 dark:text-slate-400">Combined Duo Net Wealth</div>
            <div className="font-mono text-2xl font-bold text-emerald-600 dark:text-emerald-400">
              {formatMoney(combinedEligibleNetNgnMinor, 'NGN')}
            </div>
          </div>
        </div>

        {/* Participant Breakdown */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {standings.map((s) => (
            <div
              key={s.userId}
              className="rounded-xl border border-slate-200 dark:border-white/10 p-5 space-y-3"
            >
              <div className="flex items-center gap-3">
                <Avatar src={s.avatarUrl} name={s.displayName} slot={s.slot} size="md" />
                <div>
                  <div className="font-display font-bold text-slate-900 dark:text-white">
                    {s.displayName} (#{s.rank})
                  </div>
                  <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                    {s.weeksWon} weeks won · {s.completedQuestsCount} quests completed
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2 text-xs pt-2 border-t border-slate-200 dark:border-white/10">
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block">Gross NGN</span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-white">
                    {formatMoney(s.grossNgnMinor, 'NGN', true)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block">Expenses</span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-white">
                    {formatMoney(s.directExpenseNgnMinor, 'NGN', true)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block">Net Eligible</span>
                  <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                    {formatMoney(s.eligibleNetNgnMinor, 'NGN', true)}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Top Streams & Skills */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs">
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Most Profitable Streams
            </h3>
            {topStreams.length === 0 ? (
              <p className="text-slate-500 dark:text-slate-400">No streams recorded.</p>
            ) : (
              topStreams.map((st) => (
                <div key={st.stream.id} className="flex justify-between py-1.5 border-b border-slate-100 dark:border-white/5">
                  <span className="text-slate-700 dark:text-slate-300">{st.stream.name}</span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-white">
                    {formatMoney(st.netNgnMinor, 'NGN')}
                  </span>
                </div>
              ))
            )}
          </div>

          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Skills Developed & Review Lessons ({workspace.reviews.length} reviews)
            </h3>
            {skillsLearned.length === 0 ? (
              <p className="text-slate-500 dark:text-slate-400">
                Skills logged in Sunday reviews will populate automatically here.
              </p>
            ) : (
              <ul className="space-y-1 text-slate-600 dark:text-slate-300">
                {skillsLearned.slice(0, 6).map((sk, idx) => (
                  <li key={idx}>• {sk}</li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* Archive & Start Next Season */}
        <div className="pt-5 border-t border-slate-200 dark:border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4 no-print">
          <div>
            <div className="text-sm font-semibold text-slate-900 dark:text-white">
              Archive {workspace.competition.year} & Launch {workspace.competition.year + 1}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Preserves all {workspace.competition.year} records permanently as a read-only historical archive.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
            <Input
              value={nextYearName}
              onChange={(e) => setNextYearName(e.target.value)}
              className="w-full sm:w-48 min-h-[40px] text-base sm:text-xs"
            />
            <Button onClick={handleCreate2028} disabled={creatingNext}>
              {creatingNext ? 'Creating...' : `Launch ${workspace.competition.year + 1}`}
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
};
