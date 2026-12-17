import React, { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  CalendarCheck,
  CloudUpload,
  LayoutDashboard,
  LogOut,
  Moon,
  RefreshCw,
  Settings,
  Smartphone,
  Sun,
  Target,
  Trophy,
  Wallet,
  WifiOff,
} from 'lucide-react';
import { AuthScreen } from './components/AuthScreen.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { AppErrorBoundary } from './components/ErrorBoundary.tsx';
import { GoalsView } from './components/GoalsView.tsx';
import { IncomeView } from './components/IncomeView.tsx';
import { LeaderboardView } from './components/LeaderboardView.tsx';
import { SettingsView } from './components/SettingsView.tsx';
import { Avatar, Button } from './components/ui.tsx';
import { WeeklyReviewsView } from './components/WeeklyReviewsView.tsx';
import {
  clearAppCachesAndReload,
  useOnlineStatus,
  usePullToRefresh,
  usePWAInstall,
  usePWAUpdate,
} from './hooks/usePWAInstall.ts';
import { ApiError, api, getAuthToken, setAuthToken } from './lib/api.ts';
import {
  clearUserOfflineData,
  listPendingOfflineIncomes,
  removePendingOfflineIncome,
  updatePendingOfflineIncomeError,
} from './lib/offlineDrafts.ts';
import type { WorkspacePayload } from './shared/types.ts';

type NavTab = 'dashboard' | 'income' | 'leaderboard' | 'goals' | 'reviews' | 'settings';

const NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  mobileLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'dashboard', label: 'Dashboard', mobileLabel: 'Home', icon: LayoutDashboard },
  { id: 'income', label: 'Income Log', mobileLabel: 'Income', icon: Wallet },
  { id: 'leaderboard', label: 'Leaderboard', mobileLabel: 'Ranks', icon: Trophy },
  { id: 'goals', label: 'Targets', mobileLabel: 'Targets', icon: Target },
  { id: 'reviews', label: 'Sunday Reviews', mobileLabel: 'Sunday', icon: CalendarCheck },
  { id: 'settings', label: 'Rules & Settings', mobileLabel: 'Rules', icon: Settings },
];

const VALID_TABS = new Set<string>(NAV_ITEMS.map((i) => i.id));

export default function App() {
  const initialUrlTab =
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('tab') : null;
  const [activeTab, setActiveTab] = useState<NavTab>(
    initialUrlTab && VALID_TABS.has(initialUrlTab) ? (initialUrlTab as NavTab) : 'dashboard'
  );
  const [workspace, setWorkspace] = useState<WorkspacePayload | null>(null);
  const [bootstrapping, setBootstrapping] = useState(true);
  const [loading, setLoading] = useState(false);
  const [fetchError, setFetchError] = useState('');
  const [sessionNotice, setSessionNotice] = useState('');
  const [darkMode, setDarkMode] = useState(true);
  const [showNotifications, setShowNotifications] = useState(false);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [syncingOutbox, setSyncingOutbox] = useState(false);

  const isOnline = useOnlineStatus();
  const { isInstallable, isInstalled, install } = usePWAInstall();
  const { needRefresh, applyingUpdate, applyUpdate, dismissUpdate } = usePWAUpdate();

  const inviteFromUrl =
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('invite') || ''
      : '';

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
  }, [darkMode]);

  const loadWorkspace = useCallback(async (compId?: string) => {
    const token = getAuthToken();
    if (!token) return;
    setLoading(true);
    setFetchError('');
    try {
      const data = await api.getWorkspace(compId);
      setWorkspace(data);
      setSessionNotice('');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to load workspace';
      const isUnauthorized =
        (err instanceof ApiError && err.status === 401) ||
        msg.toLowerCase().includes('session expired') ||
        msg.toLowerCase().includes('authentication required');
      if (isUnauthorized) {
        setAuthToken(null);
        setWorkspace(null);
        setSessionNotice('Your session expired. Please sign in again.');
      } else {
        setFetchError(msg);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  // Restore standalone PWA session from HttpOnly cookie on cold launch
  useEffect(() => {
    let cancelled = false;
    api
      .getSession()
      .then(async (sess) => {
        if (cancelled) return;
        if (sess.authenticated && sess.token) {
          setAuthToken(sess.token);
          await loadWorkspace();
        }
      })
      .catch(() => {
        // Offline or unauthenticated
      })
      .finally(() => {
        if (!cancelled) setBootstrapping(false);
      });
    return () => {
      cancelled = true;
    };
  }, [loadWorkspace]);

  // Listen for Service Worker deep-link navigation messages on notification tap
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; actionTab?: string } | undefined;
      if (data?.type === 'NAVIGATE_TAB' && data.actionTab && VALID_TABS.has(data.actionTab)) {
        setActiveTab(data.actionTab as NavTab);
      }
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onMessage);
  }, []);

  const refreshPendingSyncCount = useCallback(async () => {
    if (!workspace) {
      setPendingSyncCount(0);
      return;
    }
    const items = await listPendingOfflineIncomes(
      workspace.currentUser.id,
      workspace.competition.id
    );
    setPendingSyncCount(items.length);
  }, [workspace]);

  const flushOfflineOutbox = useCallback(async () => {
    if (!workspace || !isOnline || syncingOutbox) return;
    const queued = await listPendingOfflineIncomes(
      workspace.currentUser.id,
      workspace.competition.id
    );
    if (queued.length === 0) {
      setPendingSyncCount(0);
      return;
    }
    setSyncingOutbox(true);
    let syncedAny = false;
    try {
      for (const item of queued) {
        try {
          await api.createIncome(item.payload);
          await removePendingOfflineIncome(item.id);
          syncedAny = true;
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : 'Sync failed';
          if (msg.toLowerCase().includes('duplicate')) {
            await removePendingOfflineIncome(item.id);
          } else {
            await updatePendingOfflineIncomeError(item.id, msg);
          }
        }
      }
      await refreshPendingSyncCount();
      if (syncedAny) {
        await loadWorkspace(workspace.competition.id);
      }
    } finally {
      setSyncingOutbox(false);
    }
  }, [workspace, isOnline, syncingOutbox, refreshPendingSyncCount, loadWorkspace]);

  useEffect(() => {
    void refreshPendingSyncCount();
  }, [refreshPendingSyncCount]);

  useEffect(() => {
    if (isOnline && workspace) {
      void flushOfflineOutbox();
    }
  }, [isOnline, workspace?.competition.id, flushOfflineOutbox]);

  // Serverless-friendly polling + foreground focus sync (replaces WebSockets)
  useEffect(() => {
    const token = getAuthToken();
    if (!token || !workspace) return;
    const compId = workspace.competition.id;

    const refreshIfVisible = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible' && navigator.onLine) {
        void loadWorkspace(compId);
      }
    };

    const interval = setInterval(refreshIfVisible, 30_000);
    window.addEventListener('focus', refreshIfVisible);
    document.addEventListener('visibilitychange', refreshIfVisible);
    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', refreshIfVisible);
      document.removeEventListener('visibilitychange', refreshIfVisible);
    };
  }, [workspace?.competition.id, loadWorkspace]);

  const handleSignOut = async () => {
    const userId = workspace?.currentUser.id;
    try {
      await api.logout();
    } catch {
      // ignore
    }
    if (userId) {
      await clearUserOfflineData(userId);
    }
    setAuthToken(null);
    setWorkspace(null);
    setPendingSyncCount(0);
  };

  const { pullDistance, refreshing, touchHandlers } = usePullToRefresh(async () => {
    await loadWorkspace();
    await flushOfflineOutbox();
  });

  if (bootstrapping) {
    return (
      <div className="min-h-dvh flex flex-col items-center justify-center bg-slate-50 dark:bg-[#0B0D10] gap-3 p-4">
        <img
          src="/icon.svg"
          alt="RIVAL 2027"
          className="h-12 w-12 rounded-xl border border-slate-200 dark:border-white/10"
        />
        <div className="font-display text-sm font-semibold text-slate-600 dark:text-slate-300">
          Restoring RIVAL 2027 arena...
        </div>
      </div>
    );
  }

  if (!getAuthToken()) {
    return (
      <AuthScreen
        initialInviteToken={inviteFromUrl}
        sessionNotice={sessionNotice}
        onAuthenticated={() => loadWorkspace()}
      />
    );
  }

  if (!workspace) {
    if (loading) {
      return (
        <div className="min-h-dvh flex flex-col items-center justify-center bg-slate-50 dark:bg-[#0B0D10] gap-3 p-4">
          <img
            src="/icon.svg"
            alt="RIVAL 2027"
            className="h-12 w-12 rounded-xl border border-slate-200 dark:border-white/10"
          />
          <div className="font-display text-sm font-semibold text-slate-700 dark:text-slate-200">
            Loading RIVAL 2027 arena...
          </div>
        </div>
      );
    }

    return (
      <div className="min-h-dvh flex items-center justify-center bg-slate-50 dark:bg-[#0B0D10] p-4">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-white/12 bg-white dark:bg-[#13161C] p-6 sm:p-8 shadow-xl space-y-5">
          <div className="space-y-1">
            <h1 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Unable to Load Arena Workspace
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Sign-in succeeded, but the workspace request could not be completed.
            </p>
          </div>
          {fetchError && (
            <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-mono text-rose-600 dark:text-rose-300 break-words">
              {fetchError}
            </div>
          )}
          <div className="flex flex-col sm:flex-row gap-2.5">
            <Button className="flex-1" onClick={() => void loadWorkspace()}>
              <RefreshCw className="h-4 w-4" />
              Retry Loading
            </Button>
            <Button
              variant="secondary"
              className="flex-1"
              onClick={() => void clearAppCachesAndReload()}
            >
              Clear Cache &amp; Reload
            </Button>
          </div>
          <Button variant="ghost" className="w-full" onClick={() => void handleSignOut()}>
            <LogOut className="h-4 w-4" />
            Sign Out
          </Button>
        </div>
      </div>
    );
  }

  const notifications = workspace.notifications ?? [];
  const participants = workspace.participants ?? [];
  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const myParticipant = participants.find((p) => p.userId === workspace.currentUser.id);

  return (
    <div
      className="min-h-dvh bg-slate-50 text-slate-900 dark:bg-[#0B0D10] dark:text-slate-100 flex"
      {...touchHandlers}
    >
      {/* Desktop Sidebar (240px) */}
      <aside className="hidden lg:flex lg:w-60 lg:flex-col lg:fixed lg:inset-y-0 border-r border-slate-200 dark:border-white/10 bg-white dark:bg-[#101318]">
        <div className="h-16 px-5 flex items-center gap-3 border-b border-slate-200 dark:border-white/10">
          <img
            src="/icon.svg"
            alt="RIVAL 2027"
            className="h-8 w-8 rounded-lg border border-slate-200 dark:border-white/10"
          />
          <span className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
            RIVAL 2027
          </span>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full min-h-[42px] px-3 py-2 rounded-lg text-sm font-medium flex items-center gap-3 transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#FF6B1A]/12 text-[#FF6B1A]'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 dark:border-white/10 space-y-3">
          {!isInstalled && isInstallable && (
            <Button size="sm" variant="secondary" className="w-full" onClick={install}>
              <Smartphone className="h-4 w-4" />
              Install App
            </Button>
          )}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <Avatar
                src={workspace.currentUser.avatarUrl}
                name={workspace.currentUser.displayName}
                slot={myParticipant?.slot}
                size="sm"
              />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                  {workspace.currentUser.displayName}
                </div>
                <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  @{workspace.currentUser.username}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              title="Sign out"
              aria-label="Sign out"
              className="min-h-[38px] min-w-[38px] rounded-lg flex items-center justify-center text-slate-400 hover:text-rose-500 hover:bg-slate-100 dark:hover:bg-white/5 cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 lg:pl-60 flex flex-col min-w-0">
        {/* Compact Top Bar with Safe-Area Notch Offset */}
        <header className="sticky top-0 z-30 pt-safe border-b border-slate-200 dark:border-white/10 bg-white/95 dark:bg-[#0B0D10]/95 backdrop-blur-md">
          <div className="h-14 px-4 sm:px-6 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="lg:hidden font-display text-base font-bold text-slate-900 dark:text-white whitespace-nowrap">
                RIVAL 2027
              </span>
              <span className="hidden lg:inline text-xs font-medium text-slate-500 dark:text-slate-400">
                {NAV_ITEMS.find((n) => n.id === activeTab)?.label}
              </span>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  void loadWorkspace();
                  void flushOfflineOutbox();
                }}
                aria-label="Refresh arena data"
                className="min-h-[44px] min-w-[44px] sm:min-h-[40px] sm:min-w-[40px] rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5 cursor-pointer"
              >
                <RefreshCw
                  className={`h-4 w-4 ${loading || refreshing ? 'animate-spin text-[#FF6B1A]' : ''}`}
                />
              </button>

              <button
                type="button"
                onClick={() => setDarkMode((d) => !d)}
                aria-label="Toggle theme"
                className="min-h-[44px] min-w-[44px] sm:min-h-[40px] sm:min-w-[40px] rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5 cursor-pointer"
              >
                {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowNotifications((s) => !s)}
                  aria-label="Notifications"
                  className="min-h-[44px] min-w-[44px] sm:min-h-[40px] sm:min-w-[40px] rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5 relative cursor-pointer"
                >
                  <Bell className="h-4 w-4" />
                  {unreadCount > 0 && (
                    <span className="absolute top-1.5 right-1.5 h-4 min-w-[16px] px-1 rounded-full bg-[#FF6B1A] text-[10px] font-mono font-bold text-white flex items-center justify-center">
                      {unreadCount}
                    </span>
                  )}
                </button>

                {showNotifications && (
                  <div className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 dark:border-white/12 bg-white dark:bg-[#13161C] shadow-xl p-4 z-50 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-900 dark:text-white">
                        Notifications ({unreadCount} unread)
                      </span>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await api.markNotificationsRead();
                            await loadWorkspace();
                          } catch (err: unknown) {
                            setFetchError(
                              err instanceof Error ? err.message : 'Unable to mark notifications read'
                            );
                          }
                        }}
                        className="text-xs text-[#FF6B1A] hover:underline cursor-pointer"
                      >
                        Mark all read
                      </button>
                    </div>
                    <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-white/5">
                      {notifications.length === 0 ? (
                        <div className="py-4 text-xs text-slate-500 text-center">
                          No notifications yet.
                        </div>
                      ) : (
                        notifications.slice(0, 12).map((n) => (
                          <button
                            key={n.id}
                            type="button"
                            onClick={async () => {
                              try {
                                await api.markNotificationsRead(n.id);
                                if (VALID_TABS.has(n.actionTab)) {
                                  setActiveTab(n.actionTab as NavTab);
                                }
                                setShowNotifications(false);
                                await loadWorkspace();
                              } catch (err: unknown) {
                                setFetchError(
                                  err instanceof Error ? err.message : 'Failed to open notification'
                                );
                              }
                            }}
                            className={`w-full text-left py-2.5 px-1 space-y-0.5 cursor-pointer ${
                              n.isRead ? 'opacity-60' : ''
                            }`}
                          >
                            <div className="text-xs font-semibold text-slate-900 dark:text-white">
                              {n.title}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              {n.body}
                            </div>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={handleSignOut}
                aria-label="Sign out"
                className="lg:hidden min-h-[44px] min-w-[44px] rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-rose-500 hover:bg-slate-100 dark:hover:bg-white/5 cursor-pointer"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </div>
        </header>

        {/* Pull-to-refresh indicator */}
        {(pullDistance > 8 || refreshing) && (
          <div
            className="lg:hidden flex items-center justify-center text-xs font-mono text-[#FF6B1A] transition-all overflow-hidden"
            style={{ height: `${Math.max(refreshing ? 36 : 0, Math.round(pullDistance * 0.6))}px` }}
          >
            <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${refreshing ? 'animate-spin' : ''}`} />
            {refreshing
              ? 'Refreshing standings...'
              : pullDistance >= 68
                ? 'Release to refresh'
                : 'Pull to refresh'}
          </div>
        )}

        {/* Main Viewport */}
        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-5 pb-28 lg:pb-10 max-w-7xl w-full mx-auto">
          {needRefresh && (
            <div className="mb-4 rounded-xl border border-[#FF6B1A]/40 bg-[#FF6B1A]/10 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs text-slate-900 dark:text-white">
                <strong>Update Available:</strong> A newer build of RIVAL 2027 is ready. Unsaved
                drafts stay preserved.
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Button size="sm" variant="ghost" onClick={dismissUpdate}>
                  Later
                </Button>
                <Button size="sm" onClick={applyUpdate} disabled={applyingUpdate}>
                  <RefreshCw className={`h-3.5 w-3.5 ${applyingUpdate ? 'animate-spin' : ''}`} />
                  {applyingUpdate ? 'Updating...' : 'Update App'}
                </Button>
              </div>
            </div>
          )}

          {!isOnline && (
            <div className="mb-4 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-700 dark:text-amber-300 flex items-center gap-2.5">
              <WifiOff className="h-4 w-4 shrink-0" />
              <span>
                Offline mode: you can queue income drafts safely on this device and sync
                automatically when reconnected.
              </span>
            </div>
          )}

          {isOnline && pendingSyncCount > 0 && (
            <div className="mb-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-emerald-700 dark:text-emerald-300">
              <div className="flex items-center gap-2">
                <CloudUpload className="h-4 w-4 shrink-0" />
                <span>
                  {pendingSyncCount} offline income entr
                  {pendingSyncCount === 1 ? 'y' : 'ies'} queued for sync.
                </span>
              </div>
              <Button
                size="sm"
                variant="emerald"
                onClick={flushOfflineOutbox}
                disabled={syncingOutbox}
              >
                {syncingOutbox ? 'Syncing...' : 'Sync Now'}
              </Button>
            </div>
          )}

          {fetchError && (
            <div className="mb-4 rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-500 flex items-center justify-between gap-2">
              <span>{fetchError}</span>
              <Button size="sm" variant="secondary" onClick={() => loadWorkspace()}>
                Retry
              </Button>
            </div>
          )}

          <AppErrorBoundary
            resetKey={activeTab}
            title="Section Display Recovery"
            onSignOut={handleSignOut}
          >
            <div key={activeTab}>
              {activeTab === 'dashboard' && (
                <DashboardView
                  workspace={workspace}
                  onNavigate={(tab) => {
                    if (VALID_TABS.has(tab)) setActiveTab(tab as NavTab);
                  }}
                />
              )}
              {activeTab === 'income' && (
                <IncomeView
                  workspace={workspace}
                  onRefresh={() => loadWorkspace()}
                  onQueueChanged={refreshPendingSyncCount}
                />
              )}
              {activeTab === 'leaderboard' && <LeaderboardView workspace={workspace} />}
              {activeTab === 'goals' && (
                <GoalsView workspace={workspace} onRefresh={() => loadWorkspace()} />
              )}
              {activeTab === 'reviews' && (
                <WeeklyReviewsView workspace={workspace} onRefresh={() => loadWorkspace()} />
              )}
              {activeTab === 'settings' && (
                <SettingsView
                  workspace={workspace}
                  onRefresh={() => loadWorkspace()}
                  onSignedOut={handleSignOut}
                />
              )}
            </div>
          </AppErrorBoundary>
        </main>
      </div>

      {/* Mobile Bottom Tab Bar (6 streamlined sections, Home Indicator Safe-Area Padding) */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 pb-safe border-t border-slate-200 dark:border-white/10 bg-white/95 dark:bg-[#101318]/95 backdrop-blur-md">
        <div className="h-14 grid grid-cols-6 items-center">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`h-full min-h-[44px] flex flex-col items-center justify-center gap-0.5 cursor-pointer touch-manipulation ${
                  active ? 'text-[#FF6B1A]' : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span className="text-[10px] font-medium truncate max-w-full px-0.5">
                  {item.mobileLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
