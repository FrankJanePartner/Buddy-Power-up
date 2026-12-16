import React, { useMemo, useState } from 'react';
import { Clock, Layers, Plus, Trash2 } from 'lucide-react';
import { api } from '../lib/api.ts';
import {
  computeStreamProfitability,
  formatMoney,
  getLagosDateString,
} from '../shared/finance.ts';
import type { StreamStatus, WorkspacePayload } from '../shared/types.ts';
import { Button, Card, FieldLabel, Input, Select, Textarea } from './ui.tsx';

export const StreamsSection: React.FC<{
  workspace: WorkspacePayload;
  onRefresh: () => void;
}> = ({ workspace, onRefresh }) => {
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [model, setModel] = useState('Retainer / Project Billing');
  const [description, setDescription] = useState('');
  const [startDate, setStartDate] = useState(() => getLagosDateString());
  const [status, setStatus] = useState<StreamStatus>('active');
  const [monthlyTargetMajor, setMonthlyTargetMajor] = useState('150000');
  const [hoursInvested, setHoursInvested] = useState('0');
  const [error, setError] = useState('');

  const profitability = useMemo(
    () => computeStreamProfitability(workspace.streams, workspace.incomes),
    [workspace.streams, workspace.incomes]
  );

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await api.createStream({
        competitionId: workspace.competition.id,
        name,
        model,
        description,
        startDate,
        status,
        monthlyTargetMajor,
        hoursInvested: Number(hoursInvested) || 0,
      });
      setName('');
      setDescription('');
      setHoursInvested('0');
      setShowForm(false);
      onRefresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to create stream');
    }
  };

  const handleLogHours = async (streamId: string, currentHours: number) => {
    await api.updateStream(streamId, { hoursInvested: currentHours + 5 });
    onRefresh();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            Income Streams & Return on Time
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Compare profitability and NGN-per-hour return across every active venture
          </p>
        </div>
        <Button size="sm" onClick={() => setShowForm((v) => !v)}>
          <Plus className="h-4 w-4" />
          {showForm ? 'Close' : 'New Stream'}
        </Button>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-500">
          {error}
        </div>
      )}

      {showForm && (
        <Card className="p-5">
          <form onSubmit={handleCreate} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <FieldLabel htmlFor="st-name">Stream Name</FieldLabel>
                <Input
                  id="st-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Lagos Fintech UI Consulting"
                  required
                />
              </div>
              <div>
                <FieldLabel htmlFor="st-model">Business / Income Model</FieldLabel>
                <Input
                  id="st-model"
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  placeholder="Retainer, Digital Product, SaaS..."
                  required
                />
              </div>
              <div>
                <FieldLabel htmlFor="st-status">Status</FieldLabel>
                <Select
                  id="st-status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as StreamStatus)}
                >
                  <option value="planned">Planned</option>
                  <option value="active">Active</option>
                  <option value="paused">Paused</option>
                  <option value="discontinued">Discontinued</option>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <FieldLabel htmlFor="st-target">Monthly Target (₦)</FieldLabel>
                <Input
                  id="st-target"
                  type="number"
                  min="0"
                  value={monthlyTargetMajor}
                  onChange={(e) => setMonthlyTargetMajor(e.target.value)}
                  className="font-mono"
                />
              </div>
              <div>
                <FieldLabel htmlFor="st-hours">Hours Invested So Far</FieldLabel>
                <Input
                  id="st-hours"
                  type="number"
                  min="0"
                  step="0.5"
                  value={hoursInvested}
                  onChange={(e) => setHoursInvested(e.target.value)}
                  className="font-mono"
                />
              </div>
              <div>
                <FieldLabel htmlFor="st-date">Start Date</FieldLabel>
                <Input
                  id="st-date"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="font-mono"
                />
              </div>
            </div>

            <div>
              <FieldLabel htmlFor="st-desc">Description</FieldLabel>
              <Textarea
                id="st-desc"
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Target audience, pricing strategy, key deliverables..."
              />
            </div>

            <Button type="submit">Create Income Stream</Button>
          </form>
        </Card>
      )}

      {profitability.length === 0 ? (
        <Card className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
          No income streams created yet. Add your first income-generating channel to track profitability and hourly ROI.
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {profitability.map(({ stream, grossNgnMinor, expenseNgnMinor, netNgnMinor, ngnPerHourMinor, entryCount }) => {
            const owner = workspace.participants.find((p) => p.userId === stream.userId);
            const isMine = stream.userId === workspace.currentUser.id;
            return (
              <Card key={stream.id} className="p-5 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span
                        className={`font-semibold ${
                          owner?.slot === 1
                            ? 'text-[#FF6B1A]'
                            : 'text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        {owner?.user.displayName ?? 'Rival'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{stream.model}</span>
                      <span aria-hidden="true">·</span>
                      <span className="capitalize">{stream.status}</span>
                    </div>
                    <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white mt-0.5">
                      {stream.name}
                    </h3>
                  </div>

                  {isMine && (
                    <div className="flex items-center gap-1">
                      <Select
                        value={stream.status}
                        onChange={async (e) => {
                          await api.updateStream(stream.id, { status: e.target.value });
                          onRefresh();
                        }}
                        className="min-h-[36px] py-1 px-2 text-base sm:text-xs w-28"
                      >
                        <option value="planned">Planned</option>
                        <option value="active">Active</option>
                        <option value="paused">Paused</option>
                        <option value="discontinued">Discontinued</option>
                      </Select>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={async () => {
                          await api.deleteStream(stream.id);
                          onRefresh();
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                      </Button>
                    </div>
                  )}
                </div>

                {stream.description && (
                  <p className="text-xs text-slate-600 dark:text-slate-400">{stream.description}</p>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-slate-200 dark:border-white/10 text-xs">
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">Net Profit</div>
                    <div className="font-mono font-semibold text-emerald-600 dark:text-emerald-400 mt-0.5">
                      {formatMoney(netNgnMinor, 'NGN', true)}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">Gross / Exp</div>
                    <div className="font-mono text-slate-900 dark:text-white mt-0.5">
                      {formatMoney(grossNgnMinor, 'NGN', true)} / {formatMoney(expenseNgnMinor, 'NGN', true)}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">Hours</div>
                    <div className="font-mono text-slate-900 dark:text-white mt-0.5">
                      {stream.hoursInvested}h ({entryCount} logs)
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">Return / Hr</div>
                    <div className="font-mono font-semibold text-slate-900 dark:text-white mt-0.5">
                      {formatMoney(ngnPerHourMinor, 'NGN', true)}/h
                    </div>
                  </div>
                </div>

                {isMine && (
                  <div className="flex items-center justify-between pt-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="flex items-center gap-1">
                      <Layers className="h-3.5 w-3.5" />
                      Monthly Target: <strong className="font-mono">{formatMoney(stream.monthlyTargetMinor, 'NGN')}</strong>
                    </span>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => handleLogHours(stream.id, stream.hoursInvested)}
                    >
                      <Clock className="h-3.5 w-3.5" />
                      +5 hrs invested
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
