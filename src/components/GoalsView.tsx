import React, { useMemo, useState } from 'react';
import { CheckCircle2, Plus, Target, Trash2, Users } from 'lucide-react';
import { api } from '../lib/api.ts';
import { computeStandings, formatMoney } from '../shared/finance.ts';
import type { GoalType, WorkspacePayload } from '../shared/types.ts';
import { Button, Card, FieldLabel, Input, ProgressBar, Select } from './ui.tsx';

const EARNINGS_LINKED_TYPES: GoalType[] = [
  'weekly_income',
  'monthly_income',
  'quarterly_income',
  'annual_income',
  'business_revenue',
];

export const GoalsView: React.FC<{
  workspace: WorkspacePayload;
  onRefresh: () => void;
}> = ({ workspace, onRefresh }) => {
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [type, setType] = useState<GoalType>('monthly_income');
  const [isShared, setIsShared] = useState(false);
  const [targetMajor, setTargetMajor] = useState('500000');
  const [initialMajor, setInitialMajor] = useState('0');
  const [deadline, setDeadline] = useState('2027-06-30');
  const [description, setDescription] = useState('');
  const [contribInput, setContribInput] = useState<Record<string, string>>({});
  const [error, setError] = useState('');

  const { standings } = useMemo(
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

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await api.createGoal({
        competitionId: workspace.competition.id,
        title,
        type,
        isShared,
        targetAmountMajor: targetMajor,
        currentManualMajor: initialMajor || '0',
        deadline,
        description,
      });
      setTitle('');
      setDescription('');
      setInitialMajor('0');
      setShowForm(false);
      onRefresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to create goal');
    }
  };

  const handleContribute = async (goalId: string) => {
    const val = contribInput[goalId];
    if (!val || Number(val) <= 0) return;
    try {
      await api.contributeGoal(goalId, val);
      setContribInput((prev) => ({ ...prev, [goalId]: '' }));
      onRefresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Contribution failed');
    }
  };

  const getGoalProgressMinor = (goal: WorkspacePayload['goals'][number]) => {
    if (EARNINGS_LINKED_TYPES.includes(goal.type) && !goal.isShared) {
      const ownerStanding = standings.find((s) => s.userId === goal.userId);
      if (goal.type === 'weekly_income') return ownerStanding?.weeklyNetNgnMinor ?? 0;
      if (goal.type === 'monthly_income') return ownerStanding?.monthlyNetNgnMinor ?? 0;
      if (goal.type === 'quarterly_income') return ownerStanding?.quarterlyNetNgnMinor ?? 0;
      if (goal.type === 'annual_income') return ownerStanding?.eligibleNetNgnMinor ?? 0;
      return ownerStanding?.eligibleNetNgnMinor ?? 0;
    }
    if (EARNINGS_LINKED_TYPES.includes(goal.type) && goal.isShared) {
      return standings.reduce((acc, s) => acc + s.eligibleNetNgnMinor, 0);
    }
    // Savings, emergency fund, investment contributions remain strictly isolated from earned income
    return goal.currentManualMinor;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Financial Goals & Milestones
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Savings & investment goals track contributions separately from earned income to prevent double counting
          </p>
        </div>
        <Button onClick={() => setShowForm((v) => !v)}>
          <Plus className="h-4 w-4" />
          {showForm ? 'Close' : 'Create Goal'}
        </Button>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-500">
          {error}
        </div>
      )}

      {showForm && (
        <Card className="p-6">
          <form onSubmit={handleCreate} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <FieldLabel htmlFor="g-title">Goal Title</FieldLabel>
                <Input
                  id="g-title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. 6-Month Emergency Reserve"
                  required
                />
              </div>
              <div>
                <FieldLabel htmlFor="g-type">Goal Category</FieldLabel>
                <Select
                  id="g-type"
                  value={type}
                  onChange={(e) => setType(e.target.value as GoalType)}
                >
                  <option value="weekly_income">Weekly Income Goal</option>
                  <option value="monthly_income">Monthly Income Goal</option>
                  <option value="quarterly_income">Quarterly Income Goal</option>
                  <option value="annual_income">Annual Income Goal</option>
                  <option value="savings">Savings Goal (Separate)</option>
                  <option value="emergency_fund">Emergency Fund (Separate)</option>
                  <option value="investment_contribution">Investment Contribution (Separate)</option>
                  <option value="business_revenue">Business Revenue Goal</option>
                  <option value="custom">Custom Financial Milestone</option>
                </Select>
              </div>
              <div>
                <FieldLabel htmlFor="g-target">Target Amount (₦)</FieldLabel>
                <Input
                  id="g-target"
                  type="number"
                  min="1"
                  value={targetMajor}
                  onChange={(e) => setTargetMajor(e.target.value)}
                  className="font-mono"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <FieldLabel htmlFor="g-dead">Deadline</FieldLabel>
                <Input
                  id="g-dead"
                  type="date"
                  value={deadline}
                  onChange={(e) => setDeadline(e.target.value)}
                  className="font-mono"
                  required
                />
              </div>
              {!EARNINGS_LINKED_TYPES.includes(type) && (
                <div>
                  <FieldLabel htmlFor="g-init">Starting Allocation (₦)</FieldLabel>
                  <Input
                    id="g-init"
                    type="number"
                    min="0"
                    value={initialMajor}
                    onChange={(e) => setInitialMajor(e.target.value)}
                    className="font-mono"
                  />
                </div>
              )}
              <div className="flex items-end pb-2">
                <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isShared}
                    onChange={(e) => setIsShared(e.target.checked)}
                    className="h-4 w-4 rounded accent-[#FF6B1A]"
                  />
                  Shared Duo Goal (both partners contribute)
                </label>
              </div>
            </div>

            <div>
              <FieldLabel htmlFor="g-desc">Notes</FieldLabel>
              <Input
                id="g-desc"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Success criteria or milestone breakdown..."
              />
            </div>

            <Button type="submit">Save Goal</Button>
          </form>
        </Card>
      )}

      {workspace.goals.length === 0 ? (
        <Card className="p-10 text-center space-y-2">
          <Target className="h-8 w-8 mx-auto text-slate-400" />
          <div className="text-sm font-medium text-slate-900 dark:text-white">
            No financial goals defined yet
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Create individual income milestones or shared savings/investment goals for 2027.
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {workspace.goals.map((goal) => {
            const currentMinor = getGoalProgressMinor(goal);
            const pct =
              goal.targetAmountMinor > 0
                ? Math.min(100, Math.round((currentMinor / goal.targetAmountMinor) * 1000) / 10)
                : 0;
            const isComplete = currentMinor >= goal.targetAmountMinor || goal.status === 'completed';
            const owner = workspace.participants.find((p) => p.userId === goal.userId);
            const isManualBucket = !EARNINGS_LINKED_TYPES.includes(goal.type);

            return (
              <Card key={goal.id} className="p-5 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="inline-flex items-center gap-1">
                        {goal.isShared ? (
                          <>
                            <Users className="h-3.5 w-3.5 text-[#FF6B1A]" /> Shared Goal
                          </>
                        ) : (
                          owner?.user.displayName ?? 'Personal'
                        )}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="capitalize">{goal.type.replace(/_/g, ' ')}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">Due {goal.deadline}</span>
                    </div>
                    <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white mt-0.5">
                      {goal.title}
                    </h2>
                  </div>

                  <div className="flex items-center gap-2">
                    {isComplete && (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-500">
                        <CheckCircle2 className="h-4 w-4" /> Complete
                      </span>
                    )}
                    {goal.userId === workspace.currentUser.id && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={async () => {
                          await api.deleteGoal(goal.id);
                          onRefresh();
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                      </Button>
                    )}
                  </div>
                </div>

                {goal.description && (
                  <p className="text-xs text-slate-600 dark:text-slate-400">{goal.description}</p>
                )}

                <div className="space-y-1.5">
                  <ProgressBar
                    value={pct}
                    color={isComplete ? 'emerald' : owner?.slot === 1 ? 'orange' : 'silver'}
                  />
                  <div className="flex justify-between text-xs font-mono text-slate-600 dark:text-slate-300">
                    <span>
                      {formatMoney(currentMinor, 'NGN')} ({pct}%)
                    </span>
                    <span>Target {formatMoney(goal.targetAmountMinor, 'NGN')}</span>
                  </div>
                </div>

                {goal.isShared && goal.contributions.length > 0 && (
                  <div className="pt-2 border-t border-slate-200 dark:border-white/10 space-y-1 text-xs">
                    <div className="text-slate-500 dark:text-slate-400">Partner Contributions:</div>
                    <div className="flex flex-wrap gap-4">
                      {goal.contributions.map((c) => {
                        const cu = workspace.participants.find((p) => p.userId === c.userId);
                        return (
                          <span key={c.userId} className="font-mono text-slate-800 dark:text-slate-200">
                            {cu?.user.displayName ?? 'Rival'}: {formatMoney(c.amountMinor, 'NGN')}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                )}

                {isManualBucket && (goal.isShared || goal.userId === workspace.currentUser.id) && (
                  <div className="flex items-center gap-2 pt-2">
                    <Input
                      type="number"
                      min="1"
                      placeholder="Add contribution (₦)"
                      value={contribInput[goal.id] ?? ''}
                      onChange={(e) =>
                        setContribInput((prev) => ({ ...prev, [goal.id]: e.target.value }))
                      }
                      className="min-h-[38px] text-base sm:text-xs font-mono"
                    />
                    <Button size="sm" variant="secondary" onClick={() => handleContribute(goal.id)}>
                      Log Deposit
                    </Button>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
};
