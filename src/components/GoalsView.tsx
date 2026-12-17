import React, { useMemo, useState } from 'react';
import { CheckCircle2, Plus, Target, Trash2, Users } from 'lucide-react';
import { api } from '../lib/api.ts';
import { computeStandings, formatMoney } from '../shared/finance.ts';
import type { GoalType, WorkspacePayload } from '../shared/types.ts';
import { Button, Card, FieldLabel, Input, ProgressBar, Select } from './ui.tsx';

export const GoalsView: React.FC<{
  workspace: WorkspacePayload;
  onRefresh: () => void;
}> = ({ workspace, onRefresh }) => {
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [type, setType] = useState<GoalType>('monthly_income');
  const [isShared, setIsShared] = useState(false);
  const [targetMajor, setTargetMajor] = useState('500000');
  const [deadline, setDeadline] = useState('2027-06-30');
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');

  const goals = workspace.goals ?? [];
  const participants = workspace.participants ?? [];

  const { standings } = useMemo(
    () =>
      computeStandings({
        participants,
        incomes: workspace.incomes ?? [],
        reviews: workspace.reviews ?? [],
        agreement: workspace.agreement,
      }),
    [participants, workspace.incomes, workspace.reviews, workspace.agreement]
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
        deadline,
        description,
      });
      setTitle('');
      setDescription('');
      setShowForm(false);
      onRefresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to create target');
    }
  };

  const getTargetProgressMinor = (goal: WorkspacePayload['goals'][number]) => {
    if (goal.isShared) {
      if (goal.type === 'weekly_income') {
        return standings.reduce((acc, s) => acc + s.weeklyNetNgnMinor, 0);
      }
      if (goal.type === 'monthly_income') {
        return standings.reduce((acc, s) => acc + s.monthlyNetNgnMinor, 0);
      }
      if (goal.type === 'quarterly_income') {
        return standings.reduce((acc, s) => acc + s.quarterlyNetNgnMinor, 0);
      }
      return standings.reduce((acc, s) => acc + s.eligibleNetNgnMinor, 0);
    }

    const ownerStanding = standings.find((s) => s.userId === goal.userId);
    if (goal.type === 'weekly_income') return ownerStanding?.weeklyNetNgnMinor ?? 0;
    if (goal.type === 'monthly_income') return ownerStanding?.monthlyNetNgnMinor ?? 0;
    if (goal.type === 'quarterly_income') return ownerStanding?.quarterlyNetNgnMinor ?? 0;
    return ownerStanding?.eligibleNetNgnMinor ?? 0;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Income Targets
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Weekly, monthly, quarterly, and annual targets auto-calculated directly from eligible
            income
          </p>
        </div>
        <Button onClick={() => setShowForm((v) => !v)}>
          <Plus className="h-4 w-4" />
          {showForm ? 'Close' : 'Add Target'}
        </Button>
      </div>

      {/* Charter Baseline Targets */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="p-4 space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">Agreement Weekly Target</div>
          <div className="font-mono text-lg font-bold text-slate-900 dark:text-white tabular-nums">
            {formatMoney(workspace.agreement.weeklyTargetMinor, 'NGN')}
          </div>
        </Card>
        <Card className="p-4 space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">Agreement Monthly Target</div>
          <div className="font-mono text-lg font-bold text-slate-900 dark:text-white tabular-nums">
            {formatMoney(workspace.agreement.monthlyTargetMinor, 'NGN')}
          </div>
        </Card>
        <Card className="p-4 space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">Agreement Annual Target</div>
          <div className="font-mono text-lg font-bold text-slate-900 dark:text-white tabular-nums">
            {formatMoney(workspace.agreement.annualTargetMinor, 'NGN')}
          </div>
        </Card>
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
                <FieldLabel htmlFor="g-title">Target Title</FieldLabel>
                <Input
                  id="g-title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Q2 Consulting Sprint"
                  required
                />
              </div>
              <div>
                <FieldLabel htmlFor="g-type">Measurement Period</FieldLabel>
                <Select
                  id="g-type"
                  value={type}
                  onChange={(e) => setType(e.target.value as GoalType)}
                >
                  <option value="weekly_income">Weekly Income Target</option>
                  <option value="monthly_income">Monthly Income Target</option>
                  <option value="quarterly_income">Quarterly Income Target</option>
                  <option value="annual_income">Annual Income Target</option>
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

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <FieldLabel htmlFor="g-dead">Target Deadline</FieldLabel>
                <Input
                  id="g-dead"
                  type="date"
                  value={deadline}
                  onChange={(e) => setDeadline(e.target.value)}
                  className="font-mono"
                  required
                />
              </div>
              <div className="flex items-end pb-2">
                <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isShared}
                    onChange={(e) => setIsShared(e.target.checked)}
                    className="h-4 w-4 rounded accent-[#FF6B1A]"
                  />
                  Shared Duo Target (combines both friends&apos; eligible net income)
                </label>
              </div>
            </div>

            <div>
              <FieldLabel htmlFor="g-desc">Notes</FieldLabel>
              <Input
                id="g-desc"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Success criteria or focus area..."
              />
            </div>

            <Button type="submit">Save Income Target</Button>
          </form>
        </Card>
      )}

      {goals.length === 0 ? (
        <Card className="p-10 text-center space-y-2">
          <Target className="h-8 w-8 mx-auto text-slate-400" />
          <div className="text-sm font-medium text-slate-900 dark:text-white">
            No custom income targets defined yet
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Add personal or combined duo targets alongside your baseline 2027 agreement goals.
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {goals.map((goal) => {
            const currentMinor = getTargetProgressMinor(goal);
            const pct =
              goal.targetAmountMinor > 0
                ? Math.min(100, Math.round((currentMinor / goal.targetAmountMinor) * 1000) / 10)
                : 0;
            const isComplete = currentMinor >= goal.targetAmountMinor || goal.status === 'completed';
            const owner = participants.find((p) => p.userId === goal.userId);

            return (
              <Card key={goal.id} className="p-5 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="inline-flex items-center gap-1">
                        {goal.isShared ? (
                          <>
                            <Users className="h-3.5 w-3.5 text-[#FF6B1A]" /> Shared Target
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
                        <CheckCircle2 className="h-4 w-4" /> Reached
                      </span>
                    )}
                    {goal.userId === workspace.currentUser.id && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={async () => {
                          setError('');
                          try {
                            await api.deleteGoal(goal.id);
                            onRefresh();
                          } catch (err: unknown) {
                            setError(
                              err instanceof Error ? err.message : 'Failed to delete target'
                            );
                          }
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
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
};
