import React, { useCallback, useEffect, useState } from 'react';
import { startRegistration } from '@simplewebauthn/browser';
import {
  Bell,
  BellOff,
  Check,
  Copy,
  Download,
  EyeOff,
  Fingerprint,
  LogOut,
  RefreshCw,
  Send,
  Share,
  ShieldCheck,
  Smartphone,
  Trash2,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';
import { api } from '../lib/api.ts';
import { clearUserOfflineData } from '../lib/offlineDrafts.ts';
import {
  disableBrowserWebPush,
  enableBrowserWebPush,
  getBrowserPushSubscription,
} from '../lib/webPushClient.ts';
import { minorToMajorString } from '../shared/finance.ts';
import type {
  CurrencyCode,
  PushNotificationStatus,
  TieBreakerRule,
  WorkspacePayload,
} from '../shared/types.ts';
import { Avatar, Button, Card, FieldLabel, Input, Select, Textarea } from './ui.tsx';

const PRESET_AVATARS = [
  '/src/assets/images/avatar_rival_orange_1797261931928.jpg',
  '/src/assets/images/avatar_rival_silver_1797261932576.jpg',
];

export const SettingsView: React.FC<{
  workspace: WorkspacePayload;
  onRefresh: () => void;
  onSignedOut: () => void;
}> = ({ workspace, onRefresh, onSignedOut }) => {
  const {
    isInstallable,
    isInstalled,
    isIOS,
    showAndroidFallbackInstructions,
    pushSupported,
    install,
  } = usePWAInstall();

  // Profile state
  const [displayName, setDisplayName] = useState(workspace.currentUser.displayName);
  const [username, setUsername] = useState(workspace.currentUser.username);
  const [bio, setBio] = useState(workspace.currentUser.bio);
  const [avatarUrl, setAvatarUrl] = useState(workspace.currentUser.avatarUrl);
  const [preferredCurrency, setPreferredCurrency] = useState<CurrencyCode>(
    workspace.currentUser.preferredCurrency
  );
  const [notifPrefs, setNotifPrefs] = useState(workspace.currentUser.notificationPrefs);

  // Web Push & Passkey state
  const [pushStatus, setPushStatus] = useState<PushNotificationStatus | null>(null);
  const [browserPermission, setBrowserPermission] = useState<NotificationPermission | 'unsupported'>(
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'unsupported'
  );
  const [hasLocalPushSub, setHasLocalPushSub] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [passkeyLabel, setPasskeyLabel] = useState('');
  const [passkeyBusy, setPasskeyBusy] = useState(false);
  const [exportBusy, setExportBusy] = useState<'csv' | 'json' | null>(null);

  const refreshPushState = useCallback(async () => {
    try {
      const [srv, localSub] = await Promise.all([
        api.getPushStatus(),
        getBrowserPushSubscription().catch(() => null),
      ]);
      setPushStatus(srv);
      setHasLocalPushSub(Boolean(localSub));
      if (typeof window !== 'undefined' && 'Notification' in window) {
        setBrowserPermission(Notification.permission);
      }
    } catch {
      // Ignore offline check failures
    }
  }, []);

  useEffect(() => {
    void refreshPushState();
  }, [refreshPushState]);

  // Agreement amendment state
  const ag = workspace.agreement;
  const [summary, setSummary] = useState('Update 2027 competition rules and targets');
  const [annualMajor, setAnnualMajor] = useState(
    String(Math.round(ag.annualTargetMinor / 100))
  );
  const [monthlyMajor, setMonthlyMajor] = useState(
    String(Math.round(ag.monthlyTargetMinor / 100))
  );
  const [weeklyMajor, setWeeklyMajor] = useState(
    String(Math.round(ag.weeklyTargetMinor / 100))
  );
  const [countSalary, setCountSalary] = useState(ag.countSalary);
  const [countBusiness, setCountBusiness] = useState(ag.countBusinessProfits);
  const [countInvestments, setCountInvestments] = useState(ag.countInvestmentReturns);
  const [countGifts, setCountGifts] = useState(ag.countGifts);
  const [tieBreaker, setTieBreaker] = useState<TieBreakerRule>(ag.tieBreaker);
  const [winnerReward, setWinnerReward] = useState(ag.winnerReward);
  const [sundayHour, setSundayHour] = useState(ag.weeklyDeadlineSundayHour);

  const [copiedInvite, setCopiedInvite] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    setDisplayName(workspace.currentUser.displayName);
    setUsername(workspace.currentUser.username);
    setBio(workspace.currentUser.bio);
    setAvatarUrl(workspace.currentUser.avatarUrl);
    setPreferredCurrency(workspace.currentUser.preferredCurrency);
    setNotifPrefs(workspace.currentUser.notificationPrefs);
  }, [workspace.currentUser]);

  useEffect(() => {
    setAnnualMajor(String(Math.round(ag.annualTargetMinor / 100)));
    setMonthlyMajor(String(Math.round(ag.monthlyTargetMinor / 100)));
    setWeeklyMajor(String(Math.round(ag.weeklyTargetMinor / 100)));
    setCountSalary(ag.countSalary);
    setCountBusiness(ag.countBusinessProfits);
    setCountInvestments(ag.countInvestmentReturns);
    setCountGifts(ag.countGifts);
    setTieBreaker(ag.tieBreaker);
    setWinnerReward(ag.winnerReward);
    setSundayHour(ag.weeklyDeadlineSundayHour);
  }, [ag]);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const inviteUrl = `${origin}/?invite=${workspace.competition.inviteToken}`;

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setStatusMsg('');
    try {
      await api.updateProfile({
        displayName,
        username,
        bio,
        avatarUrl,
        preferredCurrency,
        notificationPrefs: notifPrefs,
      });
      setStatusMsg('Profile and notification preferences saved.');
      onRefresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save profile');
    }
  };

  const handleProposeAgreement = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setStatusMsg('');
    try {
      await api.proposeAgreement({
        competitionId: workspace.competition.id,
        summary,
        annualTargetMajor: annualMajor,
        monthlyTargetMajor: monthlyMajor,
        weeklyTargetMajor: weeklyMajor,
        eligibleCategories: workspace.categories.map((c) => c.slug),
        countSalary,
        countBusinessProfits: countBusiness,
        countInvestmentReturns: countInvestments,
        countGifts,
        weeklyDeadlineSundayHour: Number(sundayHour),
        tieBreaker,
        winnerReward,
      });
      setStatusMsg(
        workspace.participants.length < 2
          ? 'Competition agreement draft updated.'
          : 'Amendment proposed. Waiting for your accountability partner to accept.'
      );
      onRefresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to propose agreement');
    }
  };

  const handleDownload = async (format: 'csv' | 'json') => {
    setExportBusy(format);
    setError('');
    try {
      await api.downloadExport(format, workspace.competition.id);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : `Failed to export ${format.toUpperCase()}`);
    } finally {
      setExportBusy(null);
    }
  };

  const pending = ag.pendingAmendment;
  const acceptedBy = ag.acceptedByUserIds ?? [];
  const pendingAcceptedBy = pending?.acceptedByUserIds ?? [];
  const userSignedActive = acceptedBy.includes(workspace.currentUser.id);
  const userSignedPending = pendingAcceptedBy.includes(workspace.currentUser.id);
  const participants = workspace.participants ?? [];
  const agreementVersions = workspace.agreementVersions ?? [];
  const passkeys = workspace.passkeys ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Rules, Profile &amp; Settings
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Manage your dual-signed 2027 charter, invite link, notifications, passkeys, and backups
          </p>
        </div>

        <Button variant="secondary" size="sm" onClick={onSignedOut}>
          <LogOut className="h-4 w-4" />
          Sign Out
        </Button>
      </div>

      {statusMsg && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-600 dark:text-emerald-300">
          {statusMsg}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-500">
          {error}
        </div>
      )}

      {/* Digital Competition Agreement */}
      <Card className="p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-mono text-slate-500 dark:text-slate-400">
              <ShieldCheck className="h-4 w-4 text-emerald-500" />
              Charter v{ag.activeVersion} · Status: {ag.status.replace(/_/g, ' ').toUpperCase()}
            </div>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white mt-0.5">
              2027 Competition Agreement (Dual Consent Required)
            </h2>
          </div>

          {!userSignedActive && !pending && (
            <Button
              variant="emerald"
              onClick={async () => {
                setError('');
                setStatusMsg('');
                try {
                  await api.acceptAgreement(workspace.competition.id);
                  setStatusMsg('Charter accepted and signed.');
                  onRefresh();
                } catch (err: unknown) {
                  setError(err instanceof Error ? err.message : 'Failed to accept agreement');
                }
              }}
            >
              <Check className="h-4 w-4" />
              Accept &amp; Sign Charter
            </Button>
          )}
        </div>

        {pending && (
          <div className="rounded-xl border border-[#FF6B1A]/40 bg-[#FF6B1A]/10 p-4 space-y-3">
            <div className="text-sm font-semibold text-slate-900 dark:text-white">
              Pending Amendment Proposal: &ldquo;{pending.summary}&rdquo;
            </div>
            <div className="text-xs text-slate-600 dark:text-slate-300 font-mono">
              Annual: ₦{Number(minorToMajorString(pending.annualTargetMinor)).toLocaleString()} ·
              Salary Eligible: {pending.countSalary ? 'Yes' : 'No'} · Tie-Breaker:{' '}
              {pending.tieBreaker.replace(/_/g, ' ')}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {!userSignedPending && (
                <Button
                  size="sm"
                  variant="emerald"
                  onClick={async () => {
                    setError('');
                    setStatusMsg('');
                    try {
                      await api.acceptAgreement(workspace.competition.id);
                      setStatusMsg('Amendment accepted.');
                      onRefresh();
                    } catch (err: unknown) {
                      setError(err instanceof Error ? err.message : 'Failed to accept amendment');
                    }
                  }}
                >
                  Accept Amendment
                </Button>
              )}
              <Button
                size="sm"
                variant="danger"
                onClick={async () => {
                  setError('');
                  setStatusMsg('');
                  try {
                    await api.rejectAgreement(workspace.competition.id);
                    setStatusMsg('Pending amendment declined.');
                    onRefresh();
                  } catch (err: unknown) {
                    setError(err instanceof Error ? err.message : 'Failed to decline amendment');
                  }
                }}
              >
                Decline Amendment
              </Button>
            </div>
          </div>
        )}

        <form onSubmit={handleProposeAgreement} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <FieldLabel>Annual Target (₦)</FieldLabel>
              <Input
                type="number"
                value={annualMajor}
                onChange={(e) => setAnnualMajor(e.target.value)}
                className="font-mono"
              />
            </div>
            <div>
              <FieldLabel>Monthly Target (₦)</FieldLabel>
              <Input
                type="number"
                value={monthlyMajor}
                onChange={(e) => setMonthlyMajor(e.target.value)}
                className="font-mono"
              />
            </div>
            <div>
              <FieldLabel>Weekly Target (₦)</FieldLabel>
              <Input
                type="number"
                value={weeklyMajor}
                onChange={(e) => setWeeklyMajor(e.target.value)}
                className="font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <FieldLabel>Tie-Breaker Rule</FieldLabel>
              <Select
                value={tieBreaker}
                onChange={(e) => setTieBreaker(e.target.value as TieBreakerRule)}
              >
                <option value="most_weeks_won">Most Weekly Rounds Won</option>
                <option value="earliest_to_target">Earliest to Annual Target</option>
                <option value="acknowledged_first">Higher Partner-Acknowledged Net</option>
                <option value="shared_tie">Declare Shared Tie</option>
              </Select>
            </div>
            <div>
              <FieldLabel>Sunday Review Deadline Hour (Lagos)</FieldLabel>
              <Input
                type="number"
                min="0"
                max="23"
                value={sundayHour}
                onChange={(e) => setSundayHour(Number(e.target.value))}
                className="font-mono"
              />
            </div>
            <div>
              <FieldLabel>Amendment Summary</FieldLabel>
              <Input value={summary} onChange={(e) => setSummary(e.target.value)} required />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs text-slate-700 dark:text-slate-300">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={countSalary}
                onChange={(e) => setCountSalary(e.target.checked)}
                className="h-4 w-4 rounded accent-[#FF6B1A]"
              />
              Count Regular Salaries
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={countBusiness}
                onChange={(e) => setCountBusiness(e.target.checked)}
                className="h-4 w-4 rounded accent-[#FF6B1A]"
              />
              Count Business Profits
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={countInvestments}
                onChange={(e) => setCountInvestments(e.target.checked)}
                className="h-4 w-4 rounded accent-[#FF6B1A]"
              />
              Count Investment Returns
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={countGifts}
                onChange={(e) => setCountGifts(e.target.checked)}
                className="h-4 w-4 rounded accent-[#FF6B1A]"
              />
              Count Cash Gifts
            </label>
          </div>

          <div>
            <FieldLabel>Winner Reward / Stakes</FieldLabel>
            <Input
              value={winnerReward}
              onChange={(e) => setWinnerReward(e.target.value)}
              placeholder="Optional agreed reward for the 2027 champion"
            />
          </div>

          <Button type="submit">
            {workspace.participants.length < 2
              ? 'Save Charter Draft'
              : 'Propose Amendment for Partner Sign-Off'}
          </Button>
        </form>

        <div className="pt-4 border-t border-slate-200 dark:border-white/10 space-y-2">
          <div className="text-xs font-semibold text-slate-900 dark:text-white">
            Agreement Version History
          </div>
          <div className="divide-y divide-slate-100 dark:divide-white/5 text-xs">
            {agreementVersions.map((v) => (
              <div key={v.id} className="py-2 flex items-center justify-between gap-2">
                <span className="text-slate-700 dark:text-slate-300">
                  <strong className="font-mono">v{v.version}</strong> · {v.summary}
                </span>
                <span className="font-mono text-slate-400">
                  Signed {(v.acceptedByUserIds ?? []).length}/{participants.length} ·{' '}
                  {new Date(v.createdAt).toLocaleDateString()}
                </span>
              </div>
            ))}
          </div>
        </div>
      </Card>

      {/* Profile & Notification Preferences */}
      <Card className="p-6 space-y-5">
        <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
          Participant Profile &amp; Notifications
        </h2>

        <form onSubmit={handleSaveProfile} className="space-y-4">
          <div className="flex flex-wrap items-center gap-4">
            <Avatar src={avatarUrl} name={displayName} size="lg" />
            <div className="flex items-center gap-2">
              {PRESET_AVATARS.map((url, idx) => (
                <button
                  key={url}
                  type="button"
                  onClick={() => setAvatarUrl(url)}
                  className={`rounded-lg border p-1 cursor-pointer ${
                    avatarUrl === url
                      ? 'border-[#FF6B1A]'
                      : 'border-slate-200 dark:border-white/10'
                  }`}
                >
                  <img
                    src={url}
                    alt={`Preset ${idx + 1}`}
                    referrerPolicy="no-referrer"
                    className="h-10 w-10 rounded object-cover"
                  />
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <FieldLabel>Display Name</FieldLabel>
              <Input
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                required
              />
            </div>
            <div>
              <FieldLabel>Username</FieldLabel>
              <Input value={username} onChange={(e) => setUsername(e.target.value)} required />
            </div>
            <div>
              <FieldLabel>Preferred Currency</FieldLabel>
              <Select
                value={preferredCurrency}
                onChange={(e) => setPreferredCurrency(e.target.value as CurrencyCode)}
              >
                <option value="NGN">NGN (₦)</option>
                <option value="USD">USD ($)</option>
                <option value="GBP">GBP (£)</option>
                <option value="EUR">EUR (€)</option>
                <option value="CAD">CAD (CA$)</option>
              </Select>
            </div>
          </div>

          <div>
            <FieldLabel>2027 Goal / Mission Note</FieldLabel>
            <Textarea rows={2} value={bio} onChange={(e) => setBio(e.target.value)} />
          </div>

          <div className="space-y-3 pt-2">
            <div className="text-xs font-semibold text-slate-900 dark:text-white">
              Notification Preferences &amp; Lock-Screen Privacy
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs text-slate-700 dark:text-slate-300">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={notifPrefs.sundayReminder}
                  onChange={(e) =>
                    setNotifPrefs((p) => ({ ...p, sundayReminder: e.target.checked }))
                  }
                  className="h-4 w-4 rounded accent-[#FF6B1A]"
                />
                Sunday Review Reminders
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={notifPrefs.deadlineAlerts}
                  onChange={(e) =>
                    setNotifPrefs((p) => ({ ...p, deadlineAlerts: e.target.checked }))
                  }
                  className="h-4 w-4 rounded accent-[#FF6B1A]"
                />
                Weekly &amp; Target Deadlines
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={notifPrefs.partnerReviewAlerts}
                  onChange={(e) =>
                    setNotifPrefs((p) => ({ ...p, partnerReviewAlerts: e.target.checked }))
                  }
                  className="h-4 w-4 rounded accent-[#FF6B1A]"
                />
                Partner Submitted Review
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={notifPrefs.milestoneAlerts}
                  onChange={(e) =>
                    setNotifPrefs((p) => ({ ...p, milestoneAlerts: e.target.checked }))
                  }
                  className="h-4 w-4 rounded accent-[#FF6B1A]"
                />
                Key Target Milestones
              </label>
            </div>

            <label className="flex items-start gap-2.5 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1116] p-3 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={notifPrefs.hideAmountsOnLockScreen}
                onChange={(e) =>
                  setNotifPrefs((p) => ({ ...p, hideAmountsOnLockScreen: e.target.checked }))
                }
                className="mt-0.5 h-4 w-4 rounded accent-[#FF6B1A]"
              />
              <span>
                <strong className="text-slate-900 dark:text-white inline-flex items-center gap-1">
                  <EyeOff className="h-3.5 w-3.5 text-[#FF6B1A]" />
                  Hide financial amounts on lock screen (Recommended)
                </strong>
                <span className="block text-slate-500 dark:text-slate-400 mt-0.5">
                  Redacts exact Naira/FX figures in system push notifications; open the app to view
                  exact totals.
                </span>
              </span>
            </label>
          </div>

          <Button type="submit">Save Profile &amp; Preferences</Button>
        </form>
      </Card>

      {/* Push Notifications & Biometric Passkeys */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Device Push Alerts
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Web Push for Sunday accountability reminders, deadlines, and partner check-ins
              </p>
            </div>
            <span
              className={`font-mono text-xs px-2 py-1 rounded border ${
                hasLocalPushSub && browserPermission === 'granted'
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                  : 'border-slate-200 dark:border-white/10 text-slate-500 dark:text-slate-400'
              }`}
            >
              {hasLocalPushSub && browserPermission === 'granted'
                ? 'Active on device'
                : browserPermission === 'denied'
                  ? 'Blocked'
                  : 'Not enabled'}
            </span>
          </div>

          {pushStatus && !pushStatus.vapidConfigured && (
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-300">
              Web Push requires <code>VAPID_PUBLIC_KEY</code>, <code>VAPID_PRIVATE_KEY</code>, and{' '}
              <code>VAPID_SUBJECT</code> environment variables on the server.
            </div>
          )}

          {isIOS && !isInstalled && (
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-300">
              iPhone &amp; iPad require installing RIVAL 2027 via{' '}
              <strong>Safari → Share → Add to Home Screen</strong> (iOS 16.4+) before Web Push
              notifications can be enabled.
            </div>
          )}

          {!pushSupported && !(isIOS && !isInstalled) && (
            <div className="rounded-lg border border-slate-200 dark:border-white/10 p-3 text-xs text-slate-500 dark:text-slate-400">
              Push API is unavailable in this browser session. Use Android Chrome or the installed
              iPhone Safari Home Screen app.
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {pushSupported &&
              pushStatus?.vapidConfigured !== false &&
              (!hasLocalPushSub || browserPermission !== 'granted') && (
                <Button
                  size="sm"
                  disabled={pushBusy}
                  onClick={async () => {
                    setPushBusy(true);
                    setError('');
                    setStatusMsg('');
                    try {
                      const res = await enableBrowserWebPush();
                      await refreshPushState();
                      onRefresh();
                      if (res.subscribed) {
                        setStatusMsg('Push notifications enabled for this device.');
                      } else {
                        setError('Browser notification permission was not granted.');
                      }
                    } catch (err: unknown) {
                      setError(
                        err instanceof Error ? err.message : 'Unable to enable push notifications'
                      );
                    } finally {
                      setPushBusy(false);
                    }
                  }}
                >
                  <Bell className="h-4 w-4" />
                  {pushBusy ? 'Enabling...' : 'Enable Push Alerts'}
                </Button>
              )}

            {hasLocalPushSub && (
              <>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={pushBusy}
                  onClick={async () => {
                    setPushBusy(true);
                    setError('');
                    setStatusMsg('');
                    try {
                      const res = await api.sendTestPush();
                      setStatusMsg(
                        res.sent > 0
                          ? `Test push dispatched to ${res.sent} registered device(s).`
                          : 'No active push subscription delivered — verify VAPID keys and device permissions.'
                      );
                    } catch (err: unknown) {
                      setError(err instanceof Error ? err.message : 'Test push failed');
                    } finally {
                      setPushBusy(false);
                    }
                  }}
                >
                  <Send className="h-4 w-4" />
                  Send Test Push
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={pushBusy}
                  onClick={async () => {
                    setPushBusy(true);
                    try {
                      await disableBrowserWebPush();
                      await refreshPushState();
                      onRefresh();
                      setStatusMsg('Push notifications disabled on this device.');
                    } finally {
                      setPushBusy(false);
                    }
                  }}
                >
                  <BellOff className="h-4 w-4" />
                  Disable on Device
                </Button>
              </>
            )}
          </div>

          {pushStatus && pushStatus.deviceSubscriptions.length > 0 && (
            <div className="pt-3 border-t border-slate-200 dark:border-white/10 space-y-2">
              <div className="text-xs font-semibold text-slate-900 dark:text-white">
                Registered Devices ({pushStatus.deviceSubscriptions.length})
              </div>
              <div className="divide-y divide-slate-100 dark:divide-white/5 text-xs">
                {pushStatus.deviceSubscriptions.map((dev) => (
                  <div key={dev.id} className="py-2 flex items-center justify-between gap-2">
                    <div>
                      <span className="font-medium text-slate-900 dark:text-white">
                        {dev.deviceLabel}
                      </span>{' '}
                      <span className="font-mono text-slate-400">({dev.platform})</span>
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={async () => {
                        setError('');
                        try {
                          await api.unsubscribePush({ subscriptionId: dev.id });
                          await refreshPushState();
                          onRefresh();
                        } catch (err: unknown) {
                          setError(
                            err instanceof Error ? err.message : 'Failed to remove push device'
                          );
                        }
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>

        <Card className="p-6 space-y-4">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Biometric &amp; Passkey Sign-In
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Sign in quickly with Face ID, Touch ID, or Android Fingerprint without typing your
              password
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <Input
              value={passkeyLabel}
              onChange={(e) => setPasskeyLabel(e.target.value)}
              placeholder="Device label (e.g. iPhone 15)"
              className="flex-1"
            />
            <Button
              size="sm"
              disabled={passkeyBusy}
              onClick={async () => {
                setPasskeyBusy(true);
                setError('');
                setStatusMsg('');
                try {
                  const { challengeId, options } = await api.getPasskeyRegisterOptions();
                  const attResp = await startRegistration({
                    optionsJSON: options as Parameters<typeof startRegistration>[0]['optionsJSON'],
                  });
                  await api.verifyPasskeyRegister({
                    challengeId,
                    label: passkeyLabel.trim() || undefined,
                    response: attResp,
                  });
                  setPasskeyLabel('');
                  setStatusMsg('Device passkey added for biometric sign-in.');
                  onRefresh();
                } catch (err: unknown) {
                  setError(
                    err instanceof Error
                      ? err.message
                      : 'Passkey setup cancelled or unsupported on this device.'
                  );
                } finally {
                  setPasskeyBusy(false);
                }
              }}
            >
              <Fingerprint className="h-4 w-4" />
              {passkeyBusy ? 'Enrolling...' : 'Add Device Passkey'}
            </Button>
          </div>

          {passkeys.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No passkeys enrolled yet. Add your phone&apos;s passkey to unlock biometric sign-in.
            </p>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-white/10 text-xs">
              {passkeys.map((pk) => (
                <div key={pk.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-medium text-slate-900 dark:text-white">{pk.label}</div>
                    <div className="font-mono text-[11px] text-slate-400">
                      Added {new Date(pk.createdAt).toLocaleDateString()}
                      {pk.lastUsedAt
                        ? ` · Last used ${new Date(pk.lastUsedAt).toLocaleDateString()}`
                        : ''}
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={async () => {
                      setError('');
                      try {
                        await api.deletePasskey(pk.id);
                        onRefresh();
                      } catch (err: unknown) {
                        setError(err instanceof Error ? err.message : 'Failed to remove passkey');
                      }
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Invite, PWA Install, Backup & Account Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="p-6 space-y-4">
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            Private Invitation Link
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            RIVAL 2027 is strictly invite-only. Share this link with your second participant or
            rotate it to invalidate unused tokens.
          </p>
          <div className="rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1116] p-3 font-mono text-xs break-all text-slate-700 dark:text-slate-300">
            {inviteUrl}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                navigator.clipboard?.writeText(inviteUrl);
                setCopiedInvite(true);
                setTimeout(() => setCopiedInvite(false), 2000);
              }}
            >
              {copiedInvite ? (
                <Check className="h-4 w-4 text-emerald-500" />
              ) : (
                <Copy className="h-4 w-4" />
              )}
              {copiedInvite ? 'Copied' : 'Copy Link'}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={async () => {
                setError('');
                setStatusMsg('');
                try {
                  await api.rotateInvite(workspace.competition.id);
                  setStatusMsg('Invitation link rotated. Old unused tokens are now invalid.');
                  onRefresh();
                } catch (err: unknown) {
                  setError(err instanceof Error ? err.message : 'Failed to rotate invite token');
                }
              }}
            >
              <RefreshCw className="h-4 w-4" />
              Rotate Token
            </Button>
          </div>
        </Card>

        <Card className="p-6 space-y-4">
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            Mobile App (PWA) &amp; Data Backup
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            {!isInstalled && isInstallable && (
              <Button size="sm" onClick={install}>
                <Smartphone className="h-4 w-4" />
                Install App on Device
              </Button>
            )}
            {isInstalled && (
              <span className="text-xs text-emerald-500 font-medium">
                Running as installed standalone app
              </span>
            )}
            <Button
              size="sm"
              variant="secondary"
              disabled={exportBusy !== null}
              onClick={() => void handleDownload('csv')}
            >
              <Download className="h-4 w-4" />
              {exportBusy === 'csv' ? 'Exporting CSV...' : 'Export CSV Ledger'}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={exportBusy !== null}
              onClick={() => void handleDownload('json')}
            >
              <Download className="h-4 w-4" />
              {exportBusy === 'json' ? 'Exporting JSON...' : 'Download JSON Backup'}
            </Button>
          </div>

          {!isInstalled && isIOS && (
            <div className="rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1116] p-3.5 text-xs text-slate-600 dark:text-slate-300 space-y-1.5">
              <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Share className="h-3.5 w-3.5 text-[#FF6B1A]" />
                Install on iPhone (Safari)
              </div>
              <ol className="list-decimal list-inside space-y-1">
                <li>Open RIVAL 2027 in Safari.</li>
                <li>Tap the Share button in the Safari toolbar.</li>
                <li>Select Add to Home Screen.</li>
                <li>Tap Add to confirm installation.</li>
              </ol>
            </div>
          )}

          {showAndroidFallbackInstructions && (
            <div className="rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1116] p-3.5 text-xs text-slate-600 dark:text-slate-300 space-y-1">
              <div className="font-semibold text-slate-900 dark:text-white">
                Install on Android Chrome
              </div>
              <p>
                Tap the Chrome menu (⋮) in the top-right corner and select{' '}
                <strong>Install app</strong> or <strong>Add to Home screen</strong>.
              </p>
            </div>
          )}

          <div className="pt-3 border-t border-slate-200 dark:border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Permanently delete your account, passkeys, push devices &amp; personal logs
            </span>
            <Button
              size="sm"
              variant="danger"
              onClick={async () => {
                setError('');
                try {
                  await clearUserOfflineData(workspace.currentUser.id);
                  await api.deleteAccount();
                  onSignedOut();
                } catch (err: unknown) {
                  setError(err instanceof Error ? err.message : 'Failed to delete account');
                }
              }}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete Account
            </Button>
          </div>
        </Card>
      </div>
    </div>
  );
};
