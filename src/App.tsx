import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  Award,
  BarChart3,
  Bell,
  CalendarCheck,
  CheckSquare,
  CloudUpload,
  Compass,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  RefreshCw,
  Settings,
  Smartphone,
  Sun,
  Target,
  Trophy,
  Wallet,
  WifiOff,
  X,
} from 'lucide-react';
import { AchievementsAndReportView } from './components/AchievementsAndReportView.tsx';
import { AnalyticsView } from './components/AnalyticsView.tsx';
import { AuthScreen } from './components/AuthScreen.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { GoalsView } from './components/GoalsView.tsx';
import { IncomeView } from './components/IncomeView.tsx';
import { LeaderboardView } from './components/LeaderboardView.tsx';
import { OpportunitiesView } from './components/OpportunitiesView.tsx';
import { QuestsView } from './components/QuestsView.tsx';
import { SettingsView } from './components/SettingsView.tsx';
import { Avatar, Button, Select } from './components/ui.tsx';
import { WeeklyReviewsView } from './components/WeeklyReviewsView.tsx';
import {
  useOnlineStatus,
  usePullToRefresh,
  usePWAInstall,
  usePWAUpdate,
} from './hooks/usePWAInstall.ts';
import { api, connectRealtime, getAuthToken, setAuthToken } from './lib/api.ts';
import {
  clearUserOfflineData,
  listPendingOfflineIncomes,
  removePendingOfflineIncome,
  updatePendingOfflineIncomeError,
} from './lib/offlineDrafts.ts';
import type { WorkspacePayload } from './shared/types.ts';

type NavTab =
  | 'dashboard'
  | 'leaderboard'
  | 'income'
  | 'goals'
  | 'quests'
  | 'opportunities'
  | 'reviews'
  | 'analytics'
  | 'achievements'
  | 'settings';

const NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'leaderboard', label: 'Leaderboard', icon: Trophy },
  { id: 'income', label: 'Income', icon: Wallet },
  { id: 'goals', label: 'Goals', icon: Target },
  { id: 'quests', label: 'Quests', icon: CheckSquare },
  { id: 'opportunities', label: 'Opportunities', icon: Compass },
  { id: 'reviews', label: 'Weekly Reviews', icon: CalendarCheck },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'achievements', label: 'Achievements', icon: Award },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const VALID_TABS = new Set<string>(NAV_ITEMS.map((i) => i.id));

export default function App() {
  const initialUrlTab =
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('tab') : null;
  const [activeTab, setActiveTab] = useState<NavTab>(
    initialUrlTab && VALID_TABS.has(initialUrlTab) ? (initialUrlTab as NavTab) : 'dashboard'
  );
  const [workspace, setWorkspace] = useState<WorkspacePayload | null>(null);
  const [selectedCompId, setSelectedCompId] = useState<string | undefined>(undefined);
  const [bootstrapping, setBootstrapping] = useState(true);
  const [loading, setLoading] = useState(false);
  const [fetchError, setFetchError] = useState('');
  const [onlineUserIds, setOnlineUserIds] = useState<string[]>([]);
  const [darkMode, setDarkMode] = useState(true);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showMobileMenu, setShowMobileMenu] = useState(false);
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

  const loadWorkspace = useCallback(
    async (compId?: string) => {
      const token = getAuthToken();
      if (!token) return;
      setLoading(true);
      setFetchError('');
      try {
        const data = await api.getWorkspace(compId ?? selectedCompId);
        setWorkspace(data);
        setSelectedCompId(data.competition.id);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Unable to load workspace';
        if (msg.toLowerCase().includes('session') || msg.toLowerCase().includes('authentication')) {
          setAuthToken(null);
          setWorkspace(null);
        } else {
          setFetchError(msg);
        }
      } finally {
        setLoading(false);
      }
    },
    [selectedCompId]
  );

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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
  }, [workspace?.currentUser.id, workspace?.competition.id]);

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

  // Realtime WebSocket sync
  useEffect(() => {
    const token = getAuthToken();
    if (!token || !workspace) return;
    const disconnect = connectRealtime(token, {
      onRefresh: () => {
        loadWorkspace(workspace.competition.id);
      },
      onPresence: (ids) => setOnlineUserIds(ids),
    });
    return disconnect;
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
    setSelectedCompId(undefined);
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

  if (!getAuthToken() || !workspace) {
    return (
      <AuthScreen
        initialInviteToken={inviteFromUrl}
        onAuthenticated={() => loadWorkspace()}
      />
    );
  }

  const unreadCount = workspace.notifications.filter((n) => !n.isRead).length;
  const myParticipant = workspace.participants.find(
    (p) => p.userId === workspace.currentUser.id
  );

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

        {workspace.allCompetitions.length > 1 && (
          <div className="px-4 pt-4">
            <Select
              value={workspace.competition.id}
              onChange={(e) => {
                setSelectedCompId(e.target.value);
                loadWorkspace(e.target.value);
              }}
              className="min-h-[38px] text-xs"
            >
              {workspace.allCompetitions.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.year})
                </option>
              ))}
            </Select>
          </div>
        )}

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
              <span className="hidden lg:inline text-xs font-medium text-slate-500 dark:text-slate-400 capitalize">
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
                <RefreshCw className={`h-4 w-4 ${loading || refreshing ? 'animate-spin text-[#FF6B1A]' : ''}`} />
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
                          await api.markNotificationsRead();
                          loadWorkspace();
                        }}
                        className="text-xs text-[#FF6B1A] hover:underline cursor-pointer"
                      >
                        Mark all read
                      </button>
                    </div>
                    <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-white/5">
                      {workspace.notifications.length === 0 ? (
                        <div className="py-4 text-xs text-slate-500 text-center">
                          No notifications yet.
                        </div>
                      ) : (
                        workspace.notifications.slice(0, 12).map((n) => (
                          <button
                            key={n.id}
                            type="button"
                            onClick={async () => {
                              await api.markNotificationsRead(n.id);
                              setActiveTab((n.actionTab as NavTab) || 'dashboard');
                              setShowNotifications(false);
                              loadWorkspace();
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
                onClick={() => setShowMobileMenu(true)}
                aria-label="Open menu"
                className="lg:hidden min-h-[44px] min-w-[44px] rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5 cursor-pointer"
              >
                <Menu className="h-5 w-5" />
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
            {refreshing ? 'Refreshing standings...' : pullDistance >= 68 ? 'Release to refresh' : 'Pull to refresh'}
          </div>
        )}

        {/* Main Viewport */}
        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-5 pb-28 lg:pb-10 max-w-7xl w-full mx-auto">
          {/* Controlled Service Worker Update Prompt */}
          {needRefresh && (
            <div className="mb-4 rounded-xl border border-[#FF6B1A]/40 bg-[#FF6B1A]/10 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs text-slate-900 dark:text-white">
                <strong>Update Available:</strong> A newer build of RIVAL 2027 is ready. Any unsaved drafts are preserved automatically.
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
                Offline mode: you can queue income drafts safely on this device and sync automatically when reconnected.
              </span>
            </div>
          )}

          {isOnline && pendingSyncCount > 0 && (
            <div className="mb-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-emerald-700 dark:text-emerald-300">
              <div className="flex items-center gap-2">
                <CloudUpload className="h-4 w-4 shrink-0" />
                <span>
                  {pendingSyncCount} offline income entr{pendingSyncCount === 1 ? 'y' : 'ies'} queued for sync.
                </span>
              </div>
              <Button size="sm" variant="emerald" onClick={flushOfflineOutbox} disabled={syncingOutbox}>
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

          <motion.div
            key={activeTab}
            initial={{ opacity: 0.9, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
          >
            {activeTab === 'dashboard' && (
              <DashboardView
                workspace={workspace}
                onlineUserIds={onlineUserIds}
                onNavigate={(tab) => setActiveTab(tab as NavTab)}
                onRefresh={() => loadWorkspace()}
              />
            )}
            {activeTab === 'leaderboard' && <LeaderboardView workspace={workspace} />}
            {activeTab === 'income' && (
              <IncomeView
                workspace={workspace}
                onRefresh={() => loadWorkspace()}
                onQueueChanged={refreshPendingSyncCount}
              />
            )}
            {activeTab === 'goals' && (
              <GoalsView workspace={workspace} onRefresh={() => loadWorkspace()} />
            )}
            {activeTab === 'quests' && (
              <QuestsView workspace={workspace} onRefresh={() => loadWorkspace()} />
            )}
            {activeTab === 'opportunities' && (
              <OpportunitiesView workspace={workspace} onRefresh={() => loadWorkspace()} />
            )}
            {activeTab === 'reviews' && (
              <WeeklyReviewsView workspace={workspace} onRefresh={() => loadWorkspace()} />
            )}
            {activeTab === 'analytics' && <AnalyticsView workspace={workspace} />}
            {activeTab === 'achievements' && (
              <AchievementsAndReportView
                workspace={workspace}
                onRefresh={() => loadWorkspace()}
                onSwitchCompetition={(cid) => {
                  setSelectedCompId(cid);
                  loadWorkspace(cid);
                  setActiveTab('dashboard');
                }}
              />
            )}
            {activeTab === 'settings' && (
              <SettingsView
                workspace={workspace}
                onRefresh={() => loadWorkspace()}
                onSignedOut={handleSignOut}
              />
            )}
          </motion.div>
        </main>
      </div>

      {/* Mobile Bottom Tab Bar with Home Indicator Safe-Area Padding */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 pb-safe border-t border-slate-200 dark:border-white/10 bg-white/95 dark:bg-[#101318]/95 backdrop-blur-md">
        <div className="h-14 grid grid-cols-5 items-center">
          {[
            { id: 'dashboard' as NavTab, label: 'Home', icon: LayoutDashboard },
            { id: 'leaderboard' as NavTab, label: 'Ranks', icon: Trophy },
            { id: 'income' as NavTab, label: 'Income', icon: Wallet },
            { id: 'quests' as NavTab, label: 'Quests', icon: CheckSquare },
            { id: 'reviews' as NavTab, label: 'Sunday', icon: CalendarCheck },
          ].map((item) => {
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
                <span className="text-[10px] font-medium">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Mobile Full Navigation Drawer */}
      {showMobileMenu && (
        <div className="lg:hidden fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex justify-end">
          <div className="w-72 max-w-[85vw] bg-white dark:bg-[#101318] h-full p-5 pt-safe pb-safe flex flex-col justify-between border-l border-slate-200 dark:border-white/10 overflow-y-auto">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="font-display font-bold text-slate-900 dark:text-white">
                  Navigation
                </span>
                <button
                  type="button"
                  onClick={() => setShowMobileMenu(false)}
                  aria-label="Close navigation menu"
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-500 cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              {workspace.allCompetitions.length > 1 && (
                <Select
                  value={workspace.competition.id}
                  onChange={(e) => {
                    setSelectedCompId(e.target.value);
                    loadWorkspace(e.target.value);
                  }}
                >
                  {workspace.allCompetitions.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.year})
                    </option>
                  ))}
                </Select>
              )}
              <div className="space-y-1">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setActiveTab(item.id);
                        setShowMobileMenu(false);
                      }}
                      className={`w-full min-h-[44px] px-3 rounded-lg text-sm font-medium flex items-center gap-3 cursor-pointer ${
                        active
                          ? 'bg-[#FF6B1A]/12 text-[#FF6B1A]'
                          : 'text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2 pt-4 border-t border-slate-200 dark:border-white/10">
              {!isInstalled && isInstallable && (
                <Button variant="secondary" className="w-full" onClick={install}>
                  <Smartphone className="h-4 w-4" />
                  Install App
                </Button>
              )}
              <Button variant="secondary" className="w-full" onClick={handleSignOut}>
                <LogOut className="h-4 w-4" />
                Sign Out
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
