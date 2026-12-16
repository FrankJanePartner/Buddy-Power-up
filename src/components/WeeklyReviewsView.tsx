import React, { useEffect, useMemo, useState } from 'react';
import { Check, CheckCircle2, MessageSquare, Trophy } from 'lucide-react';
import { api } from '../lib/api.ts';
import { clearFormDraft, loadFormDraft, saveFormDraft } from '../lib/offlineDrafts.ts';
import { formatMoney, get2027Weeks, getCompetitionClock } from '../shared/finance.ts';
import type { WorkspacePayload } from '../shared/types.ts';
import { Button, Card, FieldLabel, Input, Select, Textarea } from './ui.tsx';

export const WeeklyReviewsView: React.FC<{
  workspace: WorkspacePayload;
  onRefresh: () => void;
}> = ({ workspace, onRefresh }) => {
  const clock = getCompetitionClock();
  const weeks = get2027Weeks();
  const [selectedWeek, setSelectedWeek] = useState<number>(clock.currentWeek ?? 1);
  const [showForm, setShowForm] = useState(false);

  const [q1, setQ1] = useState('');
  const [q2, setQ2] = useState('');
  const [q3, setQ3] = useState('');
  const [q4, setQ4] = useState('');
  const [q5, setQ5] = useState('');
  const [q6, setQ6] = useState('');
  const [q7, setQ7] = useState('');
  const [q8, setQ8] = useState('');
  const [q9Target, setQ9Target] = useState('100000');
  const [q10, setQ10] = useState('');
  const [commitmentsText, setCommitmentsText] = useState('');
  const [commentBody, setCommentBody] = useState<Record<string, string>>({});
  const [error, setError] = useState('');

  const weekMeta = weeks.find((w) => w.weekNumber === selectedWeek) ?? weeks[0];

  const weekSummary = useMemo(() => {
    const wIncomes = workspace.incomes.filter(
      (i) =>
        !i.isDeleted &&
        i.isEligible &&
        i.verificationStatus !== 'disputed' &&
        i.weekNumber === selectedWeek
    );
    const byParticipant = workspace.participants.map((p) => {
      const mine = wIncomes.filter((i) => i.userId === p.userId);
      const netMinor = mine.reduce((acc, i) => acc + i.netNgnMinor, 0);
      const targetHit =
        workspace.agreement.weeklyTargetMinor > 0 &&
        netMinor >= workspace.agreement.weeklyTargetMinor;
      return { participant: p, netMinor, targetHit };
    });
    const combinedMinor = byParticipant.reduce((acc, b) => acc + b.netMinor, 0);
    const sorted = [...byParticipant].sort((a, b) => b.netMinor - a.netMinor);
    const winner =
      sorted.length >= 2 && sorted[0].netMinor === sorted[1].netMinor
        ? sorted[0].netMinor === 0
          ? 'No earnings recorded'
          : 'Tie'
        : sorted[0]?.netMinor > 0
          ? sorted[0].participant.user.displayName
          : 'Pending';

    const weekReviews = workspace.reviews.filter((r) => r.weekNumber === selectedWeek);
    const reviewIds = new Set(weekReviews.map((r) => r.id));
    const weekCommitments = workspace.commitments.filter((c) => reviewIds.has(c.reviewId));
    const uncompleted = weekCommitments.filter((c) => !c.isCompleted);

    return {
      byParticipant,
      combinedMinor,
      winner,
      weekReviews,
      weekCommitments,
      uncompleted,
    };
  }, [workspace, selectedWeek]);

  const draftKey = `review_form:${workspace.competition.id}:${selectedWeek}`;

  useEffect(() => {
    if (!showForm) return;
    const timer = setTimeout(() => {
      void saveFormDraft(workspace.currentUser.id, draftKey, {
        q1,
        q2,
        q3,
        q4,
        q5,
        q6,
        q7,
        q8,
        q9Target,
        q10,
        commitmentsText,
      });
    }, 300);
    return () => clearTimeout(timer);
  }, [
    showForm,
    workspace.currentUser.id,
    draftKey,
    q1,
    q2,
    q3,
    q4,
    q5,
    q6,
    q7,
    q8,
    q9Target,
    q10,
    commitmentsText,
  ]);

  const openEditor = async () => {
    const savedDraft = await loadFormDraft<{
      q1: string;
      q2: string;
      q3: string;
      q4: string;
      q5: string;
      q6: string;
      q7: string;
      q8: string;
      q9Target: string;
      q10: string;
      commitmentsText: string;
    }>(workspace.currentUser.id, draftKey);

    if (savedDraft) {
      setQ1(savedDraft.q1 || '');
      setQ2(savedDraft.q2 || '');
      setQ3(savedDraft.q3 || '');
      setQ4(savedDraft.q4 || '');
      setQ5(savedDraft.q5 || '');
      setQ6(savedDraft.q6 || '');
      setQ7(savedDraft.q7 || '');
      setQ8(savedDraft.q8 || '');
      setQ9Target(savedDraft.q9Target || '100000');
      setQ10(savedDraft.q10 || '');
      setCommitmentsText(savedDraft.commitmentsText || '');
      setShowForm(true);
      setError('');
      return;
    }

    const existing = weekSummary.weekReviews.find((r) => r.userId === workspace.currentUser.id);
    if (existing) {
      setQ1(existing.answers.q1EarnedSummary);
      setQ2(existing.answers.q2MoneySources);
      setQ3(existing.answers.q3WinningActions);
      setQ4(existing.answers.q4MissedOpportunities);
      setQ5(existing.answers.q5Challenges);
      setQ6(existing.answers.q6SkillsLearned);
      setQ7(existing.answers.q7DirectExpenses);
      setQ8(existing.answers.q8NextWeekChanges);
      setQ9Target(String(Math.round(existing.answers.q9NextWeekTargetMinor / 100)));
      setQ10(existing.answers.q10PartnerSupportNeeded);
      setCommitmentsText(existing.commitments.join('\n'));
    } else {
      const mySummary = weekSummary.byParticipant.find(
        (b) => b.participant.userId === workspace.currentUser.id
      );
      setQ1(mySummary ? formatMoney(mySummary.netMinor, 'NGN') : '₦0');
      setQ2('');
      setQ3('');
      setQ4('');
      setQ5('');
      setQ6('');
      setQ7('₦0');
      setQ8('');
      setQ9Target(String(Math.round(workspace.agreement.weeklyTargetMinor / 100)));
      setQ10('');
      setCommitmentsText('');
    }
    setShowForm(true);
    setError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const commitments = commitmentsText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    if (commitments.length === 0) {
      setError('Add at least one commitment for next week (one per line).');
      return;
    }
    try {
      await api.submitReview({
        competitionId: workspace.competition.id,
        weekNumber: selectedWeek,
        q1EarnedSummary: q1,
        q2MoneySources: q2,
        q3WinningActions: q3,
        q4MissedOpportunities: q4,
        q5Challenges: q5,
        q6SkillsLearned: q6,
        q7DirectExpenses: q7,
        q8NextWeekChanges: q8,
        q9NextWeekTargetMajor: q9Target,
        q10PartnerSupportNeeded: q10,
        commitments,
      });
      await clearFormDraft(workspace.currentUser.id, draftKey);
      setShowForm(false);
      onRefresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to submit weekly review');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Sunday Accountability Sessions
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Permanent 52-week archive of reflections, commitments, and partner feedback
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
          <Select
            value={selectedWeek}
            onChange={(e) => setSelectedWeek(Number(e.target.value))}
            className="w-full sm:w-56 min-h-[40px] text-base sm:text-xs font-mono"
          >
            {weeks.map((w) => (
              <option key={w.weekNumber} value={w.weekNumber}>
                {w.label}
              </option>
            ))}
          </Select>
          <Button onClick={() => void openEditor()}>
            {weekSummary.weekReviews.some((r) => r.userId === workspace.currentUser.id)
              ? 'Update My Review'
              : 'Submit Review'}
          </Button>
        </div>
      </div>

      {/* Auto-Generated Weekly Head-to-Head Summary */}
      <Card className="p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
              {weekMeta.label} ({weekMeta.days} days)
            </div>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Automated Weekly Summary
            </h2>
          </div>
          <div className="flex items-center gap-2 text-xs font-mono text-[#FF6B1A]">
            <Trophy className="h-4 w-4" />
            Weekly Winner: {weekSummary.winner}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-200 dark:border-white/10">
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Combined Weekly Net</div>
            <div className="font-mono text-xl font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">
              {formatMoney(weekSummary.combinedMinor, 'NGN')}
            </div>
          </div>
          {weekSummary.byParticipant.map((b) => (
            <div key={b.participant.userId}>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {b.participant.user.displayName} ·{' '}
                {b.targetHit ? 'Target Hit' : 'Below Weekly Target'}
              </div>
              <div className="font-mono text-xl font-bold text-slate-900 dark:text-white mt-0.5">
                {formatMoney(b.netMinor, 'NGN')}
              </div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-200 dark:border-white/10 text-xs">
          <div>
            <div className="font-semibold text-slate-900 dark:text-white mb-1">
              Uncompleted Commitments ({weekSummary.uncompleted.length})
            </div>
            {weekSummary.uncompleted.length === 0 ? (
              <p className="text-slate-500 dark:text-slate-400">
                All commitments for this week are completed or none logged yet.
              </p>
            ) : (
              <ul className="space-y-1 text-slate-600 dark:text-slate-300">
                {weekSummary.uncompleted.map((u) => (
                  <li key={u.id}>• {u.text}</li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <div className="font-semibold text-slate-900 dark:text-white mb-1">
              New Opportunities Shared This Week
            </div>
            <p className="text-slate-600 dark:text-slate-300">
              {workspace.opportunities.length} total active leads on the Shared Opportunity Board.
            </p>
          </div>
        </div>
      </Card>

      {/* 10-Question Sunday Review Form */}
      {showForm && (
        <Card className="p-6 space-y-5">
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            Week {selectedWeek} Reflection (All 10 Accountability Questions)
          </h2>

          {error && (
            <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-500">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <FieldLabel>1. How much did I earn this week?</FieldLabel>
                <Input value={q1} onChange={(e) => setQ1(e.target.value)} required />
              </div>
              <div>
                <FieldLabel>2. Where did the money come from?</FieldLabel>
                <Input value={q2} onChange={(e) => setQ2(e.target.value)} required />
              </div>
              <div>
                <FieldLabel>3. What actions generated the income?</FieldLabel>
                <Textarea rows={2} value={q3} onChange={(e) => setQ3(e.target.value)} required />
              </div>
              <div>
                <FieldLabel>4. What opportunities did I miss?</FieldLabel>
                <Textarea rows={2} value={q4} onChange={(e) => setQ4(e.target.value)} required />
              </div>
              <div>
                <FieldLabel>5. What challenges did I encounter?</FieldLabel>
                <Textarea rows={2} value={q5} onChange={(e) => setQ5(e.target.value)} required />
              </div>
              <div>
                <FieldLabel>6. What new skills did I learn?</FieldLabel>
                <Textarea rows={2} value={q6} onChange={(e) => setQ6(e.target.value)} required />
              </div>
              <div>
                <FieldLabel>7. What did I spend on generating income?</FieldLabel>
                <Input value={q7} onChange={(e) => setQ7(e.target.value)} required />
              </div>
              <div>
                <FieldLabel>8. What will I do differently next week?</FieldLabel>
                <Textarea rows={2} value={q8} onChange={(e) => setQ8(e.target.value)} required />
              </div>
              <div>
                <FieldLabel>9. What is my income target for next week (₦)?</FieldLabel>
                <Input
                  type="number"
                  min="0"
                  value={q9Target}
                  onChange={(e) => setQ9Target(e.target.value)}
                  className="font-mono"
                  required
                />
              </div>
              <div>
                <FieldLabel>10. What support do I need from my accountability partner?</FieldLabel>
                <Input value={q10} onChange={(e) => setQ10(e.target.value)} required />
              </div>
            </div>

            <div>
              <FieldLabel>Next Week&apos;s Commitments (one per line)</FieldLabel>
              <Textarea
                rows={3}
                value={commitmentsText}
                onChange={(e) => setCommitmentsText(e.target.value)}
                placeholder={'Send 10 outreach messages to Lagos startups\nShip client landing page before Thursday'}
                required
              />
            </div>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setShowForm(false)}>
                Cancel
              </Button>
              <Button type="submit">Archive Week {selectedWeek} Review</Button>
            </div>
          </form>
        </Card>
      )}

      {/* Archived Reviews for Selected Week */}
      {weekSummary.weekReviews.length === 0 ? (
        <Card className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
          No Sunday reviews archived for Week {selectedWeek} yet.
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {weekSummary.weekReviews.map((rev) => {
            const author = workspace.participants.find((p) => p.userId === rev.userId);
            const revCommits = workspace.commitments.filter((c) => c.reviewId === rev.id);
            const revComments = workspace.comments.filter(
              (c) => c.targetType === 'review' && c.targetId === rev.id
            );

            return (
              <Card key={rev.id} className="p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <div
                      className={`text-xs font-semibold ${
                        author?.slot === 1
                          ? 'text-[#FF6B1A]'
                          : 'text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {author?.user.displayName ?? 'Rival'} · Week {rev.weekNumber}
                    </div>
                    <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                      Next Target: {formatMoney(rev.answers.q9NextWeekTargetMinor, 'NGN')}
                    </div>
                  </div>
                  <span className="text-xs font-mono text-slate-400">
                    {new Date(rev.submittedAt).toLocaleDateString()}
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-2 text-xs text-slate-600 dark:text-slate-300">
                  <div><strong>1. Earned:</strong> {rev.answers.q1EarnedSummary}</div>
                  <div><strong>2. Sources:</strong> {rev.answers.q2MoneySources}</div>
                  <div><strong>3. Winning Actions:</strong> {rev.answers.q3WinningActions}</div>
                  <div><strong>4. Missed:</strong> {rev.answers.q4MissedOpportunities}</div>
                  <div><strong>5. Challenges:</strong> {rev.answers.q5Challenges}</div>
                  <div><strong>6. Skills Learned:</strong> {rev.answers.q6SkillsLearned}</div>
                  <div><strong>7. Direct Spend:</strong> {rev.answers.q7DirectExpenses}</div>
                  <div><strong>8. Next Week Shift:</strong> {rev.answers.q8NextWeekChanges}</div>
                  <div><strong>10. Partner Support:</strong> {rev.answers.q10PartnerSupportNeeded}</div>
                </div>

                {/* Commitments & Acknowledgments */}
                <div className="pt-3 border-t border-slate-200 dark:border-white/10 space-y-2">
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">
                    Commitments
                  </div>
                  {revCommits.map((c) => (
                    <div
                      key={c.id}
                      className="flex items-center justify-between gap-2 text-xs bg-slate-50 dark:bg-[#0E1116] rounded-lg px-3 py-2"
                    >
                      <button
                        type="button"
                        disabled={c.userId !== workspace.currentUser.id}
                        onClick={async () => {
                          await api.toggleCommitment(c.id);
                          onRefresh();
                        }}
                        className={`flex items-center gap-2 text-left cursor-pointer ${
                          c.isCompleted ? 'line-through text-slate-400' : 'text-slate-800 dark:text-slate-200'
                        }`}
                      >
                        <CheckCircle2
                          className={`h-4 w-4 shrink-0 ${
                            c.isCompleted ? 'text-emerald-500' : 'text-slate-400'
                          }`}
                        />
                        {c.text}
                      </button>

                      {c.acknowledgedByPartnerId ? (
                        <span className="text-[11px] font-mono text-emerald-500 shrink-0">
                          Ack&apos;d
                        </span>
                      ) : c.userId !== workspace.currentUser.id ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={async () => {
                            await api.acknowledgeCommitment(c.id);
                            onRefresh();
                          }}
                        >
                          <Check className="h-3.5 w-3.5" />
                          Acknowledge
                        </Button>
                      ) : null}
                    </div>
                  ))}
                </div>

                {/* Partner Review Comments */}
                <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-white/10">
                  {revComments.map((cm) => {
                    const cUser = workspace.participants.find((p) => p.userId === cm.userId)?.user;
                    return (
                      <div key={cm.id} className="text-xs text-slate-600 dark:text-slate-300">
                        <strong className="text-slate-900 dark:text-white mr-1">
                          {cUser?.displayName}:
                        </strong>
                        {cm.body}
                      </div>
                    );
                  })}
                  <div className="flex items-center gap-2">
                    <Input
                      value={commentBody[rev.id] ?? ''}
                      onChange={(e) =>
                        setCommentBody((prev) => ({ ...prev, [rev.id]: e.target.value }))
                      }
                      placeholder="Comment on your partner's review..."
                      className="min-h-[38px] text-base sm:text-xs py-1"
                    />
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={async () => {
                        const txt = (commentBody[rev.id] || '').trim();
                        if (!txt) return;
                        await api.addComment({
                          targetType: 'review',
                          targetId: rev.id,
                          body: txt,
                          competitionId: workspace.competition.id,
                        });
                        setCommentBody((prev) => ({ ...prev, [rev.id]: '' }));
                        onRefresh();
                      }}
                    >
                      <MessageSquare className="h-3.5 w-3.5" />
                      Reply
                    </Button>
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
