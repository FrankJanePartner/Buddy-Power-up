import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  CloudOff,
  Download,
  Eye,
  FileUp,
  HelpCircle,
  Lock,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { api, getAuthToken, OfflineNetworkError } from '../lib/api.ts';
import {
  clearFormDraft,
  listPendingOfflineIncomes,
  loadFormDraft,
  queueOfflineIncome,
  removePendingOfflineIncome,
  saveFormDraft,
  updatePendingOfflineIncomeError,
  type PendingOfflineIncome,
} from '../lib/offlineDrafts.ts';
import {
  CURRENCY_SYMBOLS,
  DEFAULT_EXCHANGE_RATE_MICROS,
  formatMoney,
  getLagosDateString,
  getWeekForDate,
  microsToRateDisplay,
  minorToMajorString,
} from '../shared/finance.ts';
import type {
  CurrencyCode,
  IncomeRecord,
  IncomeSourceNature,
  WorkspacePayload,
} from '../shared/types.ts';
import { Button, Card, FieldLabel, Input, Select, Textarea } from './ui.tsx';
import { StreamsSection } from './StreamsSection.tsx';

interface IncomeViewProps {
  workspace: WorkspacePayload;
  onRefresh: () => void;
  onQueueChanged?: () => void;
}

interface IncomeDraftData {
  sourceName: string;
  categorySlug: string;
  sourceNature: IncomeSourceNature;
  streamId: string;
  currency: CurrencyCode;
  grossMajor: string;
  expenseMajor: string;
  exchangeRateMajor: string;
  dateReceived: string;
  paymentReference: string;
  description: string;
  isSensitive: boolean;
  isRealized: boolean;
  requestVerification: boolean;
}

const INCOME_DRAFT_KEY = 'income_form';

export const IncomeView: React.FC<IncomeViewProps> = ({
  workspace,
  onRefresh,
  onQueueChanged,
}) => {
  const [subTab, setSubTab] = useState<'ledger' | 'streams'>('ledger');
  const [showForm, setShowForm] = useState(false);
  const [editingRecord, setEditingRecord] = useState<IncomeRecord | null>(null);
  const [showAudit, setShowAudit] = useState(false);

  // Filters
  const [ownerFilter, setOwnerFilter] = useState<'all' | 'mine' | 'partner'>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [search, setSearch] = useState('');

  // Form states
  const [sourceName, setSourceName] = useState('');
  const [categorySlug, setCategorySlug] = useState(workspace.categories[0]?.slug || 'freelancing');
  const [customCategoryName, setCustomCategoryName] = useState('');
  const [sourceNature, setSourceNature] = useState<IncomeSourceNature>('eligible_earned');
  const [streamId, setStreamId] = useState<string>('');
  const [currency, setCurrency] = useState<CurrencyCode>('NGN');
  const [grossMajor, setGrossMajor] = useState('');
  const [expenseMajor, setExpenseMajor] = useState('0');
  const [exchangeRateMajor, setExchangeRateMajor] = useState('');
  const [dateReceived, setDateReceived] = useState(() => {
    const today = getLagosDateString();
    return today < '2027-01-01' ? '2027-01-01' : today;
  });
  const [paymentReference, setPaymentReference] = useState('');
  const [description, setDescription] = useState('');
  const [isSensitive, setIsSensitive] = useState(false);
  const [isRealized, setIsRealized] = useState(true);
  const [requestVerification, setRequestVerification] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [verifNote, setVerifNote] = useState<Record<string, string>>({});
  const [pendingQueue, setPendingQueue] = useState<PendingOfflineIncome[]>([]);
  const [draftLoaded, setDraftLoaded] = useState(false);
  const [syncingId, setSyncingId] = useState<string | null>(null);

  const loadPendingQueue = useCallback(async () => {
    const items = await listPendingOfflineIncomes(
      workspace.currentUser.id,
      workspace.competition.id
    );
    setPendingQueue(items);
  }, [workspace.currentUser.id, workspace.competition.id]);

  useEffect(() => {
    void loadPendingQueue();
  }, [loadPendingQueue, workspace.incomes.length]);

  useEffect(() => {
    let active = true;
    loadFormDraft<IncomeDraftData>(workspace.currentUser.id, INCOME_DRAFT_KEY)
      .then((draft) => {
        if (!active) return;
        if (draft && (draft.sourceName || draft.grossMajor || draft.description)) {
          setSourceName(draft.sourceName || '');
          setCategorySlug(draft.categorySlug || workspace.categories[0]?.slug || 'freelancing');
          setSourceNature(draft.sourceNature || 'eligible_earned');
          setStreamId(draft.streamId || '');
          setCurrency(draft.currency || 'NGN');
          setGrossMajor(draft.grossMajor || '');
          setExpenseMajor(draft.expenseMajor || '0');
          setExchangeRateMajor(draft.exchangeRateMajor || '');
          if (draft.dateReceived) setDateReceived(draft.dateReceived);
          setPaymentReference(draft.paymentReference || '');
          setDescription(draft.description || '');
          setIsSensitive(Boolean(draft.isSensitive));
          setIsRealized(draft.isRealized ?? true);
          setRequestVerification(Boolean(draft.requestVerification));
          setNotice('Restored your unsaved income form draft from device storage.');
        }
      })
      .finally(() => {
        if (active) setDraftLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [workspace.currentUser.id, workspace.categories]);

  useEffect(() => {
    if (!draftLoaded || editingRecord) return;
    const hasContent =
      sourceName.trim() !== '' ||
      grossMajor.trim() !== '' ||
      paymentReference.trim() !== '' ||
      description.trim() !== '';
    if (!hasContent) return;

    const timer = setTimeout(() => {
      void saveFormDraft(workspace.currentUser.id, INCOME_DRAFT_KEY, {
        sourceName,
        categorySlug,
        sourceNature,
        streamId,
        currency,
        grossMajor,
        expenseMajor,
        exchangeRateMajor,
        dateReceived,
        paymentReference,
        description,
        isSensitive,
        isRealized,
        requestVerification,
      } satisfies IncomeDraftData);
    }, 250);
    return () => clearTimeout(timer);
  }, [
    draftLoaded,
    editingRecord,
    workspace.currentUser.id,
    sourceName,
    categorySlug,
    sourceNature,
    streamId,
    currency,
    grossMajor,
    expenseMajor,
    exchangeRateMajor,
    dateReceived,
    paymentReference,
    description,
    isSensitive,
    isRealized,
    requestVerification,
  ]);

  const resetForm = (clearSavedDraft = false) => {
    setEditingRecord(null);
    setSourceName('');
    setCategorySlug(workspace.categories[0]?.slug || 'freelancing');
    setSourceNature('eligible_earned');
    setStreamId('');
    setCurrency('NGN');
    setGrossMajor('');
    setExpenseMajor('0');
    setExchangeRateMajor('');
    const today = getLagosDateString();
    setDateReceived(today < '2027-01-01' ? '2027-01-01' : today);
    setPaymentReference('');
    setDescription('');
    setIsSensitive(false);
    setIsRealized(true);
    setRequestVerification(false);
    setIdempotencyKey(crypto.randomUUID());
    setError('');
    if (clearSavedDraft) {
      void clearFormDraft(workspace.currentUser.id, INCOME_DRAFT_KEY);
    }
  };

  const openEdit = (rec: IncomeRecord) => {
    setEditingRecord(rec);
    setSourceName(rec.sourceName);
    setCategorySlug(rec.categorySlug);
    setSourceNature(rec.sourceNature);
    setStreamId(rec.streamId || '');
    setCurrency(rec.currency);
    setGrossMajor(minorToMajorString(rec.grossAmountMinor));
    setExpenseMajor(minorToMajorString(rec.directExpenseMinor));
    setExchangeRateMajor(
      rec.currency === 'NGN' ? '' : microsToRateDisplay(rec.exchangeRateMicros)
    );
    setDateReceived(rec.dateReceived);
    setPaymentReference(rec.paymentReference);
    setDescription(rec.description);
    setIsSensitive(rec.isSensitiveDescription);
    setIsRealized(rec.isRealized);
    setShowForm(true);
    setError('');
  };

  const handleAddCategory = async () => {
    if (!customCategoryName.trim()) return;
    try {
      const res = (await api.createCategory({
        name: customCategoryName.trim(),
        competitionId: workspace.competition.id,
      })) as { category: { slug: string } };
      setCustomCategoryName('');
      setCategorySlug(res.category.slug);
      onRefresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to create category');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setSubmitting(true);
    const cat = workspace.categories.find((c) => c.slug === categorySlug);
    const payload = {
      competitionId: workspace.competition.id,
      streamId: streamId || null,
      categorySlug,
      categoryName: cat?.name || categorySlug,
      sourceNature,
      sourceName,
      description,
      isSensitiveDescription: isSensitive,
      currency,
      grossAmountMajor: grossMajor,
      directExpenseMajor: expenseMajor || '0',
      exchangeRateMajor: currency === 'NGN' ? undefined : exchangeRateMajor || undefined,
      dateReceived,
      paymentReference,
      isRealized,
      requestVerification,
      idempotencyKey,
    };

    try {
      if (!editingRecord && typeof navigator !== 'undefined' && !navigator.onLine) {
        await queueOfflineIncome(workspace.currentUser.id, workspace.competition.id, payload);
        await clearFormDraft(workspace.currentUser.id, INCOME_DRAFT_KEY);
        resetForm(true);
        setShowForm(false);
        await loadPendingQueue();
        onQueueChanged?.();
        setNotice(
          'Offline mode: income saved to Pending Offline Sync and will upload automatically when connected.'
        );
        return;
      }

      if (editingRecord) {
        await api.updateIncome(editingRecord.id, payload);
      } else {
        await api.createIncome(payload);
        await clearFormDraft(workspace.currentUser.id, INCOME_DRAFT_KEY);
      }
      resetForm(true);
      setShowForm(false);
      onRefresh();
    } catch (err: unknown) {
      if (!editingRecord && err instanceof OfflineNetworkError) {
        await queueOfflineIncome(workspace.currentUser.id, workspace.competition.id, payload);
        await clearFormDraft(workspace.currentUser.id, INCOME_DRAFT_KEY);
        resetForm(true);
        setShowForm(false);
        await loadPendingQueue();
        onQueueChanged?.();
        setNotice(
          'Connection lost: income saved to Pending Offline Sync and will upload automatically once back online.'
        );
        return;
      }
      setError(err instanceof Error ? err.message : 'Failed to save income record');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSyncQueuedItem = async (item: PendingOfflineIncome) => {
    setSyncingId(item.id);
    setError('');
    try {
      await api.createIncome(item.payload);
      await removePendingOfflineIncome(item.id);
      await loadPendingQueue();
      onQueueChanged?.();
      onRefresh();
      setNotice(`Synced "${item.payload.sourceName}" to the live ledger.`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Sync failed';
      if (msg.toLowerCase().includes('duplicate')) {
        await removePendingOfflineIncome(item.id);
        await loadPendingQueue();
        onQueueChanged?.();
        onRefresh();
      } else {
        await updatePendingOfflineIncomeError(item.id, msg);
        await loadPendingQueue();
        setError(msg);
      }
    } finally {
      setSyncingId(null);
    }
  };

  const handleDiscardQueuedItem = async (id: string) => {
    await removePendingOfflineIncome(id);
    await loadPendingQueue();
    onQueueChanged?.();
  };

  const handleVerifyAction = async (incomeId: string, action: string) => {
    try {
      await api.verifyIncome(incomeId, {
        action,
        note: verifNote[incomeId] || '',
      });
      setVerifNote((prev) => ({ ...prev, [incomeId]: '' }));
      onRefresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Verification action failed');
    }
  };

  const handleEvidenceUpload = async (incomeId: string, file: File) => {
    if (file.size > 2 * 1024 * 1024) {
      setError('Supporting evidence file must be under 2 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        await api.uploadEvidence(incomeId, {
          fileName: file.name,
          mimeType: file.type,
          dataBase64: String(reader.result || ''),
          redactedNote: 'Redacted proof uploaded by participant',
        });
        onRefresh();
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Upload failed');
      }
    };
    reader.readAsDataURL(file);
  };

  const filteredIncomes = useMemo(() => {
    return workspace.incomes.filter((i) => {
      if (ownerFilter === 'mine' && i.userId !== workspace.currentUser.id) return false;
      if (ownerFilter === 'partner' && i.userId === workspace.currentUser.id) return false;
      if (statusFilter !== 'all' && i.verificationStatus !== statusFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const hay = `${i.sourceName} ${i.categoryName} ${i.description} ${i.paymentReference}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [workspace.incomes, workspace.currentUser.id, ownerFilter, statusFilter, search]);

  const previewRate =
    currency === 'NGN'
      ? 1
      : Number(exchangeRateMajor) ||
        (workspace.exchangeRates[currency] ?? DEFAULT_EXCHANGE_RATE_MICROS[currency]) / 1_000_000;
  const previewNetOrig = (Number(grossMajor) || 0) - (Number(expenseMajor) || 0);
  const previewNetNgn = previewNetOrig * previewRate;
  const previewWeek = getWeekForDate(dateReceived);

  const exportCsvUrl = `/api/export/csv?competitionId=${encodeURIComponent(
    workspace.competition.id
  )}&token=${encodeURIComponent(getAuthToken() || '')}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Income Ledger & Verification
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Track gross, direct expenses, multi-currency NGN equivalents, and peer verification
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-[#13161C] border border-slate-200 dark:border-white/10">
            <button
              type="button"
              onClick={() => setSubTab('ledger')}
              className={`min-h-[34px] px-3 text-xs font-medium rounded-md cursor-pointer ${
                subTab === 'ledger'
                  ? 'bg-white dark:bg-[#1E242E] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Ledger
            </button>
            <button
              type="button"
              onClick={() => setSubTab('streams')}
              className={`min-h-[34px] px-3 text-xs font-medium rounded-md cursor-pointer ${
                subTab === 'streams'
                  ? 'bg-white dark:bg-[#1E242E] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Streams ({workspace.streams.length})
            </button>
          </div>
          {subTab === 'ledger' && (
            <>
              <a
                href={exportCsvUrl}
                className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 bg-white text-slate-900 hover:bg-slate-50 dark:border-white/12 dark:bg-[#191D25] dark:text-slate-100 dark:hover:bg-[#202631] whitespace-nowrap"
              >
                <Download className="h-4 w-4" />
                Export CSV
              </a>
              <Button variant="secondary" onClick={() => setShowAudit((v) => !v)}>
                {showAudit ? 'Hide Audit Log' : 'Audit Log'}
              </Button>
              <Button
                onClick={async () => {
                  if (!showForm) {
                    if (editingRecord) {
                      resetForm(false);
                      const draft = await loadFormDraft<IncomeDraftData>(
                        workspace.currentUser.id,
                        INCOME_DRAFT_KEY
                      );
                      if (draft) {
                        setSourceName(draft.sourceName || '');
                        setCategorySlug(
                          draft.categorySlug || workspace.categories[0]?.slug || 'freelancing'
                        );
                        setSourceNature(draft.sourceNature || 'eligible_earned');
                        setStreamId(draft.streamId || '');
                        setCurrency(draft.currency || 'NGN');
                        setGrossMajor(draft.grossMajor || '');
                        setExpenseMajor(draft.expenseMajor || '0');
                        setExchangeRateMajor(draft.exchangeRateMajor || '');
                        if (draft.dateReceived) setDateReceived(draft.dateReceived);
                        setPaymentReference(draft.paymentReference || '');
                        setDescription(draft.description || '');
                        setIsSensitive(Boolean(draft.isSensitive));
                        setIsRealized(draft.isRealized ?? true);
                        setRequestVerification(Boolean(draft.requestVerification));
                      }
                    } else {
                      setError('');
                    }
                  }
                  setShowForm((v) => !v);
                }}
              >
                <Plus className="h-4 w-4" />
                {showForm ? 'Close Form' : 'Record Income'}
              </Button>
            </>
          )}
        </div>
      </div>

      {subTab === 'streams' ? (
        <StreamsSection workspace={workspace} onRefresh={onRefresh} />
      ) : (
        <>

      {notice && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-700 dark:text-emerald-300 flex items-center justify-between gap-2">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice('')} className="cursor-pointer shrink-0">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-600 dark:text-rose-400 flex items-center justify-between gap-2">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} className="cursor-pointer shrink-0">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {pendingQueue.length > 0 && (
        <Card className="p-4 border-[#FF6B1A]/40 bg-[#FF6B1A]/5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
              <CloudOff className="h-4 w-4 text-[#FF6B1A]" />
              Pending Offline Sync ({pendingQueue.length})
            </div>
            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
              Saved locally until uploaded
            </span>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-white/10">
            {pendingQueue.map((item) => (
              <div
                key={item.id}
                className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-0.5">
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">
                    {item.payload.sourceName}{' '}
                    <span className="font-mono text-xs text-[#FF6B1A]">
                      ({CURRENCY_SYMBOLS[item.payload.currency]}
                      {item.payload.grossAmountMajor})
                    </span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    {item.payload.dateReceived} · Queued{' '}
                    {new Date(item.createdAt).toLocaleTimeString()}
                  </div>
                  {item.lastError && (
                    <div className="text-xs text-rose-500">{item.lastError}</div>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={syncingId === item.id}
                    onClick={() => handleSyncQueuedItem(item)}
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${syncingId === item.id ? 'animate-spin' : ''}`}
                    />
                    Sync Now
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => handleDiscardQueuedItem(item.id)}
                  >
                    Discard
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Create / Edit Income Form */}
      {showForm && (
        <Card className="p-6 space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              {editingRecord ? 'Edit Income Entry' : 'Record Realized Income'}
            </h2>
            <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
              {previewWeek ? `Maps to 2027 Week ${previewWeek}` : 'Outside 2027 window (ineligible)'}
            </span>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <FieldLabel htmlFor="inc-source">Client / Income Source</FieldLabel>
                <Input
                  id="inc-source"
                  value={sourceName}
                  onChange={(e) => setSourceName(e.target.value)}
                  placeholder="e.g. Stripe SaaS payout, Acme Consulting"
                  required
                />
              </div>

              <div>
                <FieldLabel htmlFor="inc-cat">Income Category</FieldLabel>
                <Select
                  id="inc-cat"
                  value={categorySlug}
                  onChange={(e) => setCategorySlug(e.target.value)}
                >
                  {workspace.categories.map((c) => (
                    <option key={c.id} value={c.slug}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <FieldLabel htmlFor="inc-nature">Income Classification</FieldLabel>
                <Select
                  id="inc-nature"
                  value={sourceNature}
                  onChange={(e) => setSourceNature(e.target.value as IncomeSourceNature)}
                >
                  <option value="eligible_earned">Eligible Side / Earned Income</option>
                  <option value="business_profit">Business Profit</option>
                  <option value="investment_return">Realized Investment Return</option>
                  <option value="salary">Regular Employment Salary</option>
                  <option value="gift">Gift / Cash Grant</option>
                  <option value="borrowed">Borrowed Money (Excluded)</option>
                  <option value="internal_transfer">Internal Transfer (Excluded)</option>
                  <option value="refund">Refund (Excluded)</option>
                  <option value="existing_savings">Existing Savings (Excluded)</option>
                </Select>
              </div>
            </div>

            {/* Inline Custom Category Creator */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-2">
              <div className="flex-1 max-w-xs">
                <FieldLabel htmlFor="custom-cat">Add Custom Category (Optional)</FieldLabel>
                <Input
                  id="custom-cat"
                  value={customCategoryName}
                  onChange={(e) => setCustomCategoryName(e.target.value)}
                  placeholder="e.g. Micro-SaaS Licensing"
                />
              </div>
              <Button type="button" variant="secondary" onClick={handleAddCategory}>
                Add Category
              </Button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
              <div>
                <FieldLabel htmlFor="inc-curr">Currency</FieldLabel>
                <Select
                  id="inc-curr"
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                >
                  <option value="NGN">NGN (₦)</option>
                  <option value="USD">USD ($)</option>
                  <option value="GBP">GBP (£)</option>
                  <option value="EUR">EUR (€)</option>
                  <option value="CAD">CAD (CA$)</option>
                  <option value="GHS">GHS (GH₵)</option>
                  <option value="KES">KES (KSh)</option>
                </Select>
              </div>

              <div>
                <FieldLabel htmlFor="inc-gross">Gross Amount ({CURRENCY_SYMBOLS[currency]})</FieldLabel>
                <Input
                  id="inc-gross"
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={grossMajor}
                  onChange={(e) => setGrossMajor(e.target.value)}
                  placeholder="0.00"
                  className="font-mono"
                  required
                />
              </div>

              <div>
                <FieldLabel htmlFor="inc-exp">Direct Expense ({CURRENCY_SYMBOLS[currency]})</FieldLabel>
                <Input
                  id="inc-exp"
                  type="number"
                  step="0.01"
                  min="0"
                  value={expenseMajor}
                  onChange={(e) => setExpenseMajor(e.target.value)}
                  placeholder="0.00"
                  className="font-mono"
                />
              </div>

              {currency !== 'NGN' ? (
                <div>
                  <FieldLabel htmlFor="inc-rate">Rate (1 {currency} = ₦)</FieldLabel>
                  <Input
                    id="inc-rate"
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={exchangeRateMajor}
                    onChange={(e) => setExchangeRateMajor(e.target.value)}
                    placeholder={microsToRateDisplay(
                      workspace.exchangeRates[currency] ?? DEFAULT_EXCHANGE_RATE_MICROS[currency]
                    )}
                    className="font-mono"
                  />
                </div>
              ) : (
                <div>
                  <FieldLabel htmlFor="inc-stream">Linked Income Stream</FieldLabel>
                  <Select
                    id="inc-stream"
                    value={streamId}
                    onChange={(e) => setStreamId(e.target.value)}
                  >
                    <option value="">None / Unassigned</option>
                    {workspace.streams
                      .filter((s) => s.userId === workspace.currentUser.id)
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                  </Select>
                </div>
              )}

              <div>
                <FieldLabel htmlFor="inc-date">Date Received</FieldLabel>
                <Input
                  id="inc-date"
                  type="date"
                  value={dateReceived}
                  onChange={(e) => setDateReceived(e.target.value)}
                  className="font-mono"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <FieldLabel htmlFor="inc-ref">Transaction / Payment Reference</FieldLabel>
                <Input
                  id="inc-ref"
                  value={paymentReference}
                  onChange={(e) => setPaymentReference(e.target.value)}
                  placeholder="Invoice # or bank transfer ref (prevents duplicates)"
                  className="font-mono"
                />
              </div>
              <div>
                <FieldLabel htmlFor="inc-desc">Description</FieldLabel>
                <Input
                  id="inc-desc"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Deliverable summary (avoid bank account numbers or credentials)"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-6 pt-2 text-xs text-slate-600 dark:text-slate-300">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isRealized}
                  onChange={(e) => setIsRealized(e.target.checked)}
                  className="h-4 w-4 rounded accent-[#FF6B1A]"
                />
                Payment actually realized (uncheck for expected/pending payouts)
              </label>

              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isSensitive}
                  onChange={(e) => setIsSensitive(e.target.checked)}
                  className="h-4 w-4 rounded accent-[#FF6B1A]"
                />
                Redact sensitive description & ref from partner view
              </label>

              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={requestVerification}
                  onChange={(e) => setRequestVerification(e.target.checked)}
                  className="h-4 w-4 rounded accent-[#FF6B1A]"
                />
                Submit immediately for partner verification
              </label>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-4 border-t border-slate-200 dark:border-white/10">
              <div className="font-mono text-sm text-slate-700 dark:text-slate-300">
                Net NGN Equivalent:{' '}
                <strong className="text-emerald-600 dark:text-emerald-400">
                  ₦{Math.max(0, previewNetNgn).toLocaleString('en-US', { maximumFractionDigits: 2 })}
                </strong>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {!editingRecord && (
                  <Button type="button" variant="ghost" onClick={() => resetForm(true)}>
                    Reset Draft
                  </Button>
                )}
                <Button type="button" variant="ghost" onClick={() => setShowForm(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={submitting}>
                  {submitting
                    ? 'Saving...'
                    : editingRecord
                      ? 'Save Changes'
                      : 'Save Income Entry'}
                </Button>
              </div>
            </div>
          </form>
        </Card>
      )}

      {/* Filters */}
      <Card className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0B0D10]">
            {(['all', 'mine', 'partner'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setOwnerFilter(f)}
                className={`min-h-[34px] px-3 text-xs font-medium rounded-md capitalize cursor-pointer ${
                  ownerFilter === f
                    ? 'bg-white dark:bg-[#191D25] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {f === 'all' ? 'All Entries' : f === 'mine' ? 'My Income' : "Partner's"}
              </button>
            ))}
          </div>

          <Select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full sm:w-44 min-h-[40px] text-base sm:text-xs"
          >
            <option value="all">All Statuses</option>
            <option value="verified">Verified</option>
            <option value="provisional">Provisional</option>
            <option value="pending_verification">Pending Verification</option>
            <option value="clarification_requested">Clarification Requested</option>
            <option value="disputed">Disputed</option>
            <option value="resolved">Resolved</option>
          </Select>
        </div>

        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search source, category, or ref..."
          className="w-full md:w-64 min-h-[40px] text-base sm:text-xs"
        />
      </Card>

      {/* Income Records Ledger */}
      <Card className="overflow-hidden">
        {filteredIncomes.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <div className="text-sm font-medium text-slate-900 dark:text-white">
              No income records match this view
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Record your first realized payment to update your leaderboard standing and analytics.
            </p>
            <Button size="sm" onClick={() => setShowForm(true)}>
              <Plus className="h-4 w-4" />
              Log First Income
            </Button>
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-white/10">
            {filteredIncomes.map((inc) => {
              const owner = workspace.participants.find((p) => p.userId === inc.userId);
              const isMine = inc.userId === workspace.currentUser.id;
              const attached = workspace.evidence.filter((e) => e.incomeRecordId === inc.id);

              return (
                <div key={inc.id} className="p-5 space-y-3 hover:bg-slate-50/60 dark:hover:bg-white/[0.02]">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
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
                        <span className="font-mono">{inc.dateReceived}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">
                          {inc.weekNumber ? `W${inc.weekNumber}` : 'Outside 2027'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{inc.categoryName}</span>
                        {inc.isSensitiveDescription && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1">
                              <Lock className="h-3 w-3" /> Private
                            </span>
                          </>
                        )}
                      </div>

                      <div className="text-base font-semibold text-slate-900 dark:text-white">
                        {inc.sourceName}
                      </div>

                      {inc.description && (
                        <p className="text-xs text-slate-600 dark:text-slate-400">
                          {inc.description}
                        </p>
                      )}

                      {!inc.isEligible && (
                        <div className="flex items-center gap-1.5 text-xs text-amber-600 dark:text-amber-400">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                          <span>Excluded from leaderboard: {inc.eligibilityReason}</span>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center gap-4 shrink-0">
                      <div className="text-left sm:text-right">
                        <div className="font-mono text-lg font-bold text-slate-900 dark:text-white tabular-nums">
                          {formatMoney(inc.netNgnMinor, 'NGN')}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                          Gross {formatMoney(inc.grossNgnMinor, 'NGN')} · Exp{' '}
                          {formatMoney(inc.directExpenseNgnMinor, 'NGN')}
                          {inc.currency !== 'NGN' &&
                            ` · Orig ${formatMoney(inc.netAmountMinor, inc.currency)} @ ${microsToRateDisplay(inc.exchangeRateMicros)}`}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 text-xs font-medium">
                        {inc.verificationStatus === 'verified' ||
                        inc.verificationStatus === 'resolved' ? (
                          <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                            <ShieldCheck className="h-4 w-4" />
                            {inc.verificationStatus === 'verified' ? 'Verified' : 'Resolved'}
                          </span>
                        ) : inc.verificationStatus === 'disputed' ? (
                          <span className="inline-flex items-center gap-1 text-rose-500">
                            <AlertTriangle className="h-4 w-4" />
                            Disputed
                          </span>
                        ) : inc.verificationStatus === 'clarification_requested' ? (
                          <span className="inline-flex items-center gap-1 text-amber-500">
                            <HelpCircle className="h-4 w-4" />
                            Clarify
                          </span>
                        ) : (
                          <span className="text-slate-500 dark:text-slate-400 capitalize">
                            {inc.verificationStatus.replace(/_/g, ' ')}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Evidence & Action Row */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-white/5 text-xs">
                    <div className="flex flex-wrap items-center gap-3">
                      {attached.map((ev) => (
                        <a
                          key={ev.id}
                          href={`/api/evidence/${encodeURIComponent(ev.id)}?token=${encodeURIComponent(
                            getAuthToken() || ''
                          )}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300 hover:text-[#FF6B1A]"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          {ev.originalName}
                        </a>
                      ))}

                      {isMine && (
                        <label className="inline-flex items-center gap-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer">
                          <FileUp className="h-3.5 w-3.5" />
                          <span>Attach Redacted Proof</span>
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp,application/pdf"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) handleEvidenceUpload(inc.id, file);
                            }}
                          />
                        </label>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {isMine ? (
                        <>
                          {inc.verificationStatus === 'provisional' && (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => handleVerifyAction(inc.id, 'submit')}
                            >
                              Request Verification
                            </Button>
                          )}
                          <Button size="sm" variant="ghost" onClick={() => openEdit(inc)}>
                            Edit
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={async () => {
                              await api.deleteIncome(inc.id);
                              onRefresh();
                            }}
                          >
                            <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                          </Button>
                        </>
                      ) : (
                        <>
                          <Input
                            value={verifNote[inc.id] ?? ''}
                            onChange={(e) =>
                              setVerifNote((prev) => ({ ...prev, [inc.id]: e.target.value }))
                            }
                            placeholder="Optional note / reason..."
                            className="w-full sm:w-44 min-h-[38px] text-base sm:text-xs py-1"
                          />
                          {inc.verificationStatus !== 'verified' && (
                            <Button
                              size="sm"
                              variant="emerald"
                              onClick={() => handleVerifyAction(inc.id, 'confirm')}
                            >
                              <Check className="h-3.5 w-3.5" />
                              Confirm
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => handleVerifyAction(inc.id, 'request_clarification')}
                          >
                            Clarify
                          </Button>
                          {inc.verificationStatus !== 'disputed' ? (
                            <Button
                              size="sm"
                              variant="danger"
                              onClick={() => handleVerifyAction(inc.id, 'dispute')}
                            >
                              Dispute
                            </Button>
                          ) : (
                            <Button
                              size="sm"
                              variant="emerald"
                              onClick={() => handleVerifyAction(inc.id, 'resolve')}
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Resolve
                            </Button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* Immutable Audit Log */}
      {showAudit && (
        <Card className="p-6 space-y-3">
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            Immutable Financial Audit Trail
          </h2>
          <div className="divide-y divide-slate-200 dark:divide-white/10 max-h-80 overflow-y-auto text-xs">
            {workspace.auditLogs.map((log) => {
              const actor = workspace.participants.find((p) => p.userId === log.actorUserId)?.user;
              return (
                <div key={log.id} className="py-2.5 flex items-center justify-between gap-4">
                  <div>
                    <span className="font-mono font-semibold text-slate-900 dark:text-white">
                      {log.action}
                    </span>{' '}
                    <span className="text-slate-500 dark:text-slate-400">
                      by {actor?.displayName ?? 'Participant'} · {log.entityType} ({log.entityId.slice(0, 8)})
                    </span>
                  </div>
                  <span className="font-mono text-slate-400 shrink-0">
                    {new Date(log.createdAt).toLocaleString()}
                  </span>
                </div>
              );
            })}
          </div>
        </Card>
      )}
        </>
      )}
    </div>
  );
};
