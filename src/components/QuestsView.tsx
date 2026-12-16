import React, { useState } from 'react';
import { CheckCircle2, Circle, Plus, ShieldAlert, Trash2 } from 'lucide-react';
import { api } from '../lib/api.ts';
import { getLagosDateString } from '../shared/finance.ts';
import type { QuestPriority, WorkspacePayload } from '../shared/types.ts';
import { Button, Card, FieldLabel, Input, Select } from './ui.tsx';

export const QuestsView: React.FC<{
  workspace: WorkspacePayload;
  onRefresh: () => void;
}> = ({ workspace, onRefresh }) => {
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [deadline, setDeadline] = useState(() => getLagosDateString());
  const [priority, setPriority] = useState<QuestPriority>('high');
  const [relatedStreamId, setRelatedStreamId] = useState('');
  const [expectedOutcome, setExpectedOutcome] = useState('');
  const [assignToPartner, setAssignToPartner] = useState(false);
  const [outcomeDraft, setOutcomeDraft] = useState<Record<string, string>>({});
  const [error, setError] = useState('');

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await api.createQuest({
        competitionId: workspace.competition.id,
        title,
        description,
        deadline,
        priority,
        relatedStreamId: relatedStreamId || null,
        expectedOutcome,
        assignToPartner,
      });
      setTitle('');
      setDescription('');
      setExpectedOutcome('');
      setAssignToPartner(false);
      setShowForm(false);
      onRefresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to create quest');
    }
  };

  const myCompleted = workspace.quests.filter(
    (q) => q.userId === workspace.currentUser.id && q.status === 'completed'
  ).length;
  const myTotal = workspace.quests.filter((q) => q.userId === workspace.currentUser.id).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Daily Income Quests
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Action-focused execution tasks · Expected quest outcomes never count as actual income
          </p>
        </div>

        <div className="flex items-center gap-3">
          <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
            Completed: <strong className="text-slate-900 dark:text-white">{myCompleted}/{myTotal}</strong>
          </span>
          <Button onClick={() => setShowForm((v) => !v)}>
            <Plus className="h-4 w-4" />
            {showForm ? 'Close' : 'New Quest'}
          </Button>
        </div>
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
              <div className="md:col-span-2">
                <FieldLabel htmlFor="q-title">Quest Action Title</FieldLabel>
                <Input
                  id="q-title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Contact 5 potential SaaS clients on LinkedIn"
                  required
                />
              </div>
              <div>
                <FieldLabel htmlFor="q-prio">Priority</FieldLabel>
                <Select
                  id="q-prio"
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as QuestPriority)}
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="critical">Critical</option>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <FieldLabel htmlFor="q-dead">Deadline</FieldLabel>
                <Input
                  id="q-dead"
                  type="date"
                  value={deadline}
                  onChange={(e) => setDeadline(e.target.value)}
                  className="font-mono"
                  required
                />
              </div>
              <div>
                <FieldLabel htmlFor="q-stream">Related Income Stream</FieldLabel>
                <Select
                  id="q-stream"
                  value={relatedStreamId}
                  onChange={(e) => setRelatedStreamId(e.target.value)}
                >
                  <option value="">General / Unlinked</option>
                  {workspace.streams
                    .filter((s) => s.userId === workspace.currentUser.id)
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                </Select>
              </div>
              <div>
                <FieldLabel htmlFor="q-exp">Expected Outcome (Not Income)</FieldLabel>
                <Input
                  id="q-exp"
                  value={expectedOutcome}
                  onChange={(e) => setExpectedOutcome(e.target.value)}
                  placeholder="e.g. 2 discovery calls booked"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4">
              {workspace.participants.length > 1 ? (
                <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={assignToPartner}
                    onChange={(e) => setAssignToPartner(e.target.checked)}
                    className="h-4 w-4 rounded accent-[#FF6B1A]"
                  />
                  Assign as mutual challenge to accountability partner
                </label>
              ) : (
                <span />
              )}
              <Button type="submit">Create Quest</Button>
            </div>
          </form>
        </Card>
      )}

      {workspace.quests.length === 0 ? (
        <Card className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
          No quests logged yet. Break your income targets into daily outreach, shipping, and follow-up actions.
        </Card>
      ) : (
        <div className="space-y-3">
          {workspace.quests.map((q) => {
            const assignee = workspace.participants.find((p) => p.userId === q.userId);
            const isAssignee = q.userId === workspace.currentUser.id;
            const stream = workspace.streams.find((s) => s.id === q.relatedStreamId);
            const isDone = q.status === 'completed';

            return (
              <Card key={q.id} className="p-5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <button
                      type="button"
                      disabled={!isAssignee}
                      onClick={async () => {
                        await api.updateQuest(q.id, {
                          status: isDone ? 'pending' : 'completed',
                          actualOutcome: outcomeDraft[q.id] || q.actualOutcome,
                        });
                        onRefresh();
                      }}
                      className="mt-0.5 text-slate-400 hover:text-emerald-500 disabled:opacity-40 cursor-pointer"
                      aria-label={isDone ? 'Mark pending' : 'Mark completed'}
                    >
                      {isDone ? (
                        <CheckCircle2 className="h-5 w-5 text-emerald-500" />
                      ) : (
                        <Circle className="h-5 w-5" />
                      )}
                    </button>

                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span
                          className={`font-semibold ${
                            assignee?.slot === 1
                              ? 'text-[#FF6B1A]'
                              : 'text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          {assignee?.user.displayName ?? 'Rival'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">Due {q.deadline}</span>
                        <span aria-hidden="true">·</span>
                        <span className="capitalize">{q.priority} priority</span>
                        {stream && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{stream.name}</span>
                          </>
                        )}
                      </div>

                      <div
                        className={`text-sm font-semibold ${
                          isDone
                            ? 'line-through text-slate-400'
                            : 'text-slate-900 dark:text-white'
                        }`}
                      >
                        {q.title}
                      </div>

                      {(q.expectedOutcome || q.actualOutcome) && (
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {q.expectedOutcome && <span>Expected: {q.expectedOutcome}</span>}
                          {q.expectedOutcome && q.actualOutcome && <span> · </span>}
                          {q.actualOutcome && (
                            <span className="text-emerald-600 dark:text-emerald-400">
                              Actual: {q.actualOutcome}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {q.isMutualChallenge && !q.acceptedByAssignee && isAssignee && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={async () => {
                          await api.updateQuest(q.id, { acceptedByAssignee: true });
                          onRefresh();
                        }}
                      >
                        <ShieldAlert className="h-3.5 w-3.5 text-[#FF6B1A]" />
                        Accept Challenge
                      </Button>
                    )}

                    {isAssignee && !isDone && (
                      <Input
                        value={outcomeDraft[q.id] ?? ''}
                        onChange={(e) =>
                          setOutcomeDraft((prev) => ({ ...prev, [q.id]: e.target.value }))
                        }
                        placeholder="Actual outcome..."
                        className="w-full sm:w-40 min-h-[38px] text-base sm:text-xs py-1"
                      />
                    )}

                    {(isAssignee || q.createdByUserId === workspace.currentUser.id) && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={async () => {
                          await api.deleteQuest(q.id);
                          onRefresh();
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                      </Button>
                    )}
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
