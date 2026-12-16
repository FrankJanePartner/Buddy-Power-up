import React, { useState } from 'react';
import { Bookmark, ExternalLink, MessageSquare, Plus } from 'lucide-react';
import { api } from '../lib/api.ts';
import { formatMoney } from '../shared/finance.ts';
import type {
  OpportunityCategory,
  OpportunityStatus,
  WorkspacePayload,
} from '../shared/types.ts';
import { Button, Card, FieldLabel, Input, Select, Textarea } from './ui.tsx';

export const OpportunitiesView: React.FC<{
  workspace: WorkspacePayload;
  onRefresh: () => void;
}> = ({ workspace, onRefresh }) => {
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<OpportunityCategory>('freelance');
  const [description, setDescription] = useState('');
  const [estimatedValue, setEstimatedValue] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [assignedToUserId, setAssignedToUserId] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [commentText, setCommentText] = useState<Record<string, string>>({});
  const [error, setError] = useState('');

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await api.createOpportunity({
        competitionId: workspace.competition.id,
        title,
        category,
        description,
        estimatedValueNgnMajor: estimatedValue || null,
        linkUrl,
        assignedToUserId: assignedToUserId || null,
      });
      setTitle('');
      setDescription('');
      setEstimatedValue('');
      setLinkUrl('');
      setShowForm(false);
      onRefresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to share opportunity');
    }
  };

  const filtered = workspace.opportunities.filter(
    (o) => statusFilter === 'all' || o.status === statusFilter
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Shared Opportunity Board
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Collaborate privately on client leads, freelance gigs, product ideas, and funding
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full sm:w-40 min-h-[40px] text-base sm:text-xs"
          >
            <option value="all">All Pipeline</option>
            <option value="new">New</option>
            <option value="researching">Researching</option>
            <option value="in_progress">In Progress</option>
            <option value="converted_to_income">Converted to Income</option>
            <option value="not_pursuing">Not Pursuing</option>
          </Select>
          <Button onClick={() => setShowForm((v) => !v)}>
            <Plus className="h-4 w-4" />
            {showForm ? 'Close' : 'Share Lead'}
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
              <div>
                <FieldLabel htmlFor="op-title">Opportunity Title</FieldLabel>
                <Input
                  id="op-title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Fintech Mobile Audit Contract"
                  required
                />
              </div>
              <div>
                <FieldLabel htmlFor="op-cat">Category</FieldLabel>
                <Select
                  id="op-cat"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as OpportunityCategory)}
                >
                  <option value="business_idea">Business Idea</option>
                  <option value="freelance">Freelance</option>
                  <option value="job_opening">Job Opening</option>
                  <option value="potential_client">Potential Client</option>
                  <option value="investment_research">Investment Research</option>
                  <option value="learning_resource">Learning Resource</option>
                  <option value="partnership">Partnership Opportunity</option>
                  <option value="tool">Useful Tool</option>
                  <option value="funding">Funding Opportunity</option>
                </Select>
              </div>
              <div>
                <FieldLabel htmlFor="op-assign">Assign Lead To</FieldLabel>
                <Select
                  id="op-assign"
                  value={assignedToUserId}
                  onChange={(e) => setAssignedToUserId(e.target.value)}
                >
                  <option value="">Open / Either Rival</option>
                  {workspace.participants.map((p) => (
                    <option key={p.userId} value={p.userId}>
                      {p.user.displayName}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <FieldLabel htmlFor="op-val">Estimated Value (₦ Optional)</FieldLabel>
                <Input
                  id="op-val"
                  type="number"
                  min="0"
                  value={estimatedValue}
                  onChange={(e) => setEstimatedValue(e.target.value)}
                  placeholder="e.g. 350000"
                  className="font-mono"
                />
              </div>
              <div>
                <FieldLabel htmlFor="op-url">Reference URL (https://...)</FieldLabel>
                <Input
                  id="op-url"
                  type="url"
                  value={linkUrl}
                  onChange={(e) => setLinkUrl(e.target.value)}
                  placeholder="https://example.com/brief"
                />
              </div>
            </div>

            <div>
              <FieldLabel htmlFor="op-desc">Details & Next Step</FieldLabel>
              <Textarea
                id="op-desc"
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Context, contact strategy, skills needed..."
              />
            </div>

            <Button type="submit">Post to Shared Board</Button>
          </form>
        </Card>
      )}

      {filtered.length === 0 ? (
        <Card className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
          No opportunities in this stage yet. Share a client lead, tool, or collaboration idea with your partner.
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((opp) => {
            const creator = workspace.participants.find((p) => p.userId === opp.createdByUserId);
            const assignee = workspace.participants.find((p) => p.userId === opp.assignedToUserId);
            const isBookmarked = opp.bookmarkedByUserIds.includes(workspace.currentUser.id);
            const oppComments = workspace.comments.filter(
              (c) => c.targetType === 'opportunity' && c.targetId === opp.id
            );

            return (
              <Card key={opp.id} className="p-5 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="capitalize">{opp.category.replace(/_/g, ' ')}</span>
                      <span aria-hidden="true">·</span>
                      <span>By {creator?.user.displayName ?? 'Rival'}</span>
                      {assignee && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Assigned to {assignee.user.displayName}</span>
                        </>
                      )}
                    </div>
                    <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white mt-0.5">
                      {opp.title}
                    </h2>
                  </div>

                  <button
                    type="button"
                    onClick={async () => {
                      await api.bookmarkOpportunity(opp.id);
                      onRefresh();
                    }}
                    className={`min-h-[36px] min-w-[36px] rounded-lg flex items-center justify-center border cursor-pointer ${
                      isBookmarked
                        ? 'border-[#FF6B1A] bg-[#FF6B1A]/10 text-[#FF6B1A]'
                        : 'border-slate-200 dark:border-white/10 text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                    aria-label="Bookmark opportunity"
                  >
                    <Bookmark className="h-4 w-4" />
                  </button>
                </div>

                {opp.description && (
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {opp.description}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-white/10">
                  <div className="flex items-center gap-3 text-xs">
                    {opp.estimatedValueNgnMinor !== null && (
                      <span className="font-mono text-emerald-600 dark:text-emerald-400">
                        Est. {formatMoney(opp.estimatedValueNgnMinor, 'NGN')}
                      </span>
                    )}
                    {opp.linkUrl && (
                      <a
                        href={opp.linkUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[#FF6B1A] hover:underline"
                      >
                        <ExternalLink className="h-3.5 w-3.5" /> Link
                      </a>
                    )}
                  </div>

                  <Select
                    value={opp.status}
                    onChange={async (e) => {
                      await api.updateOpportunity(opp.id, {
                        status: e.target.value as OpportunityStatus,
                      });
                      onRefresh();
                    }}
                    className="w-full sm:w-40 min-h-[38px] text-base sm:text-xs py-1"
                  >
                    <option value="new">New</option>
                    <option value="researching">Researching</option>
                    <option value="in_progress">In Progress</option>
                    <option value="converted_to_income">Converted to Income</option>
                    <option value="not_pursuing">Not Pursuing</option>
                  </Select>
                </div>

                {/* Discussion */}
                <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-white/5">
                  {oppComments.map((c) => {
                    const cu = workspace.participants.find((p) => p.userId === c.userId)?.user;
                    return (
                      <div
                        key={c.id}
                        className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-[#0E1116] rounded-lg px-3 py-2"
                      >
                        <strong className="text-slate-900 dark:text-white mr-1.5">
                          {cu?.displayName}:
                        </strong>
                        {c.body}
                      </div>
                    );
                  })}

                  <div className="flex items-center gap-2">
                    <Input
                      value={commentText[opp.id] ?? ''}
                      onChange={(e) =>
                        setCommentText((prev) => ({ ...prev, [opp.id]: e.target.value }))
                      }
                      placeholder="Discuss strategy or next action..."
                      className="min-h-[38px] text-base sm:text-xs py-1"
                    />
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={async () => {
                        const txt = (commentText[opp.id] || '').trim();
                        if (!txt) return;
                        await api.addComment({
                          targetType: 'opportunity',
                          targetId: opp.id,
                          body: txt,
                          competitionId: workspace.competition.id,
                        });
                        setCommentText((prev) => ({ ...prev, [opp.id]: '' }));
                        onRefresh();
                      }}
                    >
                      <MessageSquare className="h-3.5 w-3.5" />
                      Post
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
