import React, { useEffect, useState } from 'react';
import { startAuthentication } from '@simplewebauthn/browser';
import {
  ArrowRight,
  Check,
  Copy,
  Fingerprint,
  KeyRound,
  Share,
  Shield,
  Smartphone,
  UserPlus,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';
import { api, setAuthToken } from '../lib/api.ts';
import type { CurrencyCode, PublicArenaStatus } from '../shared/types.ts';
import { Button, Card, FieldLabel, Input, Select } from './ui.tsx';

interface AuthScreenProps {
  initialInviteToken?: string;
  sessionNotice?: string;
  onAuthenticated: () => Promise<void> | void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  initialInviteToken = '',
  sessionNotice = '',
  onAuthenticated,
}) => {
  const {
    isInstallable,
    isInstalled,
    isIOS,
    showAndroidFallbackInstructions,
    install,
  } = usePWAInstall();

  const [publicStatus, setPublicStatus] = useState<PublicArenaStatus | null>(null);
  const [mode, setMode] = useState<'login' | 'create' | 'join' | 'recover'>(
    initialInviteToken ? 'join' : 'login'
  );
  const [inviteToken, setInviteToken] = useState(initialInviteToken);
  const [invitePreview, setInvitePreview] = useState<{
    competitionName: string;
    year: number;
    spotsRemaining: number;
    founderName: string;
  } | null>(null);
  const [inviteError, setInviteError] = useState('');

  // Form fields
  const [identifier, setIdentifier] = useState('');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [competitionName, setCompetitionName] = useState('RIVAL 2027 · Lagos Arena');
  const [currency, setCurrency] = useState<CurrencyCode>('NGN');
  const [recoveryKeyInput, setRecoveryKeyInput] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const [loading, setLoading] = useState(false);
  const [passkeyLoading, setPasskeyLoading] = useState(false);
  const [error, setError] = useState('');
  const [issuedRecoveryKey, setIssuedRecoveryKey] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api
      .getPublicStatus()
      .then((status) => {
        if (cancelled) return;
        setPublicStatus(status);
        if (!initialInviteToken) {
          setMode(status.initialized ? 'login' : 'create');
        }
      })
      .catch(() => {
        // Default safely to login if status check fails offline
      });
    return () => {
      cancelled = true;
    };
  }, [initialInviteToken]);

  useEffect(() => {
    if (mode !== 'join' || !inviteToken.trim()) {
      setInvitePreview(null);
      setInviteError('');
      return;
    }
    let cancelled = false;
    api
      .getInvitePreview(inviteToken.trim())
      .then((res) => {
        if (!cancelled) {
          setInvitePreview(res);
          setInviteError('');
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setInvitePreview(null);
          setInviteError(err instanceof Error ? err.message : 'Invalid invite token');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [mode, inviteToken]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api.login({ identifier, password });
      setAuthToken(res.token);
      await onAuthenticated();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Sign in failed');
    } finally {
      setLoading(false);
    }
  };

  const handlePasskeySignIn = async () => {
    setError('');
    setPasskeyLoading(true);
    try {
      const { challengeId, options } = await api.getPasskeyLoginOptions(identifier.trim());
      const assertion = await startAuthentication({
        optionsJSON: options as Parameters<typeof startAuthentication>[0]['optionsJSON'],
      });
      const verified = await api.verifyPasskeyLogin({ challengeId, response: assertion });
      setAuthToken(verified.token);
      await onAuthenticated();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Passkey authentication cancelled or unavailable.'
      );
    } finally {
      setPasskeyLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api.register({
        email,
        username,
        displayName,
        password,
        inviteToken: mode === 'join' ? inviteToken.trim() : undefined,
        competitionName: mode === 'create' ? competitionName : undefined,
        preferredCurrency: currency,
        timezone: 'Africa/Lagos',
      });
      setAuthToken(res.token);
      setIssuedRecoveryKey(res.recoveryKey);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  const handleRecover = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api.recoverPassword({
        email,
        recoveryKey: recoveryKeyInput,
        newPassword,
      });
      setIssuedRecoveryKey(res.newRecoveryKey);
      setMode('login');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Recovery failed');
    } finally {
      setLoading(false);
    }
  };

  const showCreateTab = !publicStatus?.initialized;
  const showJoinTab = !publicStatus?.rosterFull || Boolean(initialInviteToken);

  if (issuedRecoveryKey) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-slate-50 dark:bg-[#0B0D10] p-4 pt-safe pb-safe">
        <Card className="w-full max-w-lg p-6 sm:p-8 space-y-5">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-lg bg-[#FF6B1A]/15 text-[#FF6B1A] flex items-center justify-center shrink-0">
              <KeyRound className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-display font-bold text-slate-900 dark:text-white">
                Save Your Personal Recovery Key
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Shown once for secure password recovery without third-party email leaks
              </p>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1116] p-4 font-mono text-sm text-slate-900 dark:text-slate-100 flex items-center justify-between gap-3 break-all">
            <span>{issuedRecoveryKey}</span>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                navigator.clipboard?.writeText(issuedRecoveryKey);
                setCopiedKey(true);
              }}
            >
              {copiedKey ? (
                <Check className="h-4 w-4 text-emerald-500" />
              ) : (
                <Copy className="h-4 w-4" />
              )}
              {copiedKey ? 'Copied' : 'Copy'}
            </Button>
          </div>

          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            Store this key in your password manager. You will need it if you ever reset your password.
          </p>

          <Button
            className="w-full"
            onClick={async () => {
              setIssuedRecoveryKey(null);
              if (mode !== 'login') {
                await onAuthenticated();
              }
            }}
          >
            {mode === 'login' ? 'Proceed to Sign In' : 'Enter RIVAL 2027 Workspace'}
            <ArrowRight className="h-4 w-4" />
          </Button>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-slate-50 dark:bg-[#0B0D10] flex flex-col justify-center p-4 sm:p-8 pt-safe pb-safe">
      <div className="mx-auto w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 items-stretch">
        {/* Left Brand Brief */}
        <div className="lg:col-span-5 flex flex-col justify-between rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#13161C] p-6 sm:p-8">
          <div className="space-y-5">
            <div className="flex items-center gap-3">
              <img
                src="/icon.svg"
                alt="RIVAL 2027"
                className="h-10 w-10 rounded-lg border border-slate-200 dark:border-white/10"
              />
              <div>
                <div className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white">
                  RIVAL 2027
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Two friends · 52 weeks · One mission
                </div>
              </div>
            </div>

            <h1 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white leading-tight">
              Private 2027 Income Arena
            </h1>

            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Built for two accountability partners challenging each other to build monetizable skills, record extra earnings, and stay accountable across all 52 weeks of 2027.
            </p>

            <div className="pt-2 space-y-3 border-t border-slate-200 dark:border-white/10 text-xs text-slate-600 dark:text-slate-300">
              <div className="flex items-center justify-between gap-2">
                <span>Competition Window</span>
                <span className="font-mono font-medium text-slate-900 dark:text-white">
                  Jan 1 – Dec 31, 2027
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span>Default Timezone & Base</span>
                <span className="font-mono font-medium text-slate-900 dark:text-white">
                  Africa/Lagos · NGN
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span>Accountability Cadence</span>
                <span className="font-mono font-medium text-slate-900 dark:text-white">
                  52 Sunday Reviews
                </span>
              </div>
            </div>
          </div>

          <div className="mt-6 space-y-3">
            {/* Cross-Platform Mobile Installation Card */}
            {!isInstalled && isInstallable && (
              <div className="rounded-xl border border-[#FF6B1A]/30 bg-[#FF6B1A]/10 p-3.5 space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                  <Smartphone className="h-4 w-4 text-[#FF6B1A]" />
                  Install RIVAL 2027 App
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-300">
                  Add RIVAL 2027 to your home screen for standalone full-screen tracking and alerts.
                </p>
                <Button size="sm" className="w-full" onClick={install}>
                  <Smartphone className="h-4 w-4" />
                  Install App
                </Button>
              </div>
            )}

            {!isInstalled && !isInstallable && isIOS && (
              <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1116] p-3.5 space-y-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                  <Share className="h-4 w-4 text-[#FF6B1A]" />
                  Install on iPhone (Safari)
                </div>
                <ol className="text-[11px] text-slate-600 dark:text-slate-300 space-y-1 list-decimal list-inside">
                  <li>Open the application in Safari.</li>
                  <li>Tap the Share button.</li>
                  <li>Select Add to Home Screen.</li>
                  <li>Confirm installation.</li>
                </ol>
              </div>
            )}

            {!isInstalled && showAndroidFallbackInstructions && (
              <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E1116] p-3.5 space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                  <Smartphone className="h-4 w-4 text-[#FF6B1A]" />
                  Install on Android Chrome
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-300">
                  Open the Chrome menu (three dots) and tap <strong>Install app</strong> or{' '}
                  <strong>Add to Home screen</strong>.
                </p>
              </div>
            )}

            <div className="pt-3 border-t border-slate-200 dark:border-white/10 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <Shield className="h-4 w-4 text-emerald-500 shrink-0" />
              <span>
                {publicStatus?.rosterFull
                  ? 'Private 2-participant arena locked · Sign in to continue.'
                  : 'Invitation-only access with isolated participant records and dual-signed rules.'}
              </span>
            </div>
          </div>
        </div>

        {/* Right Auth Card */}
        <Card className="lg:col-span-7 p-5 sm:p-8 flex flex-col justify-between">
          <div>
            {/* Mode Switcher */}
            <div className="flex flex-wrap sm:grid sm:grid-cols-3 lg:grid-cols-4 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0B0D10] mb-6">
              {showCreateTab && (
                <button
                  type="button"
                  onClick={() => {
                    setMode('create');
                    setError('');
                  }}
                  className={`flex-1 min-h-[42px] px-2.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors cursor-pointer ${
                    mode === 'create'
                      ? 'bg-white dark:bg-[#191D25] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Start Arena
                </button>
              )}
              {showJoinTab && (
                <button
                  type="button"
                  onClick={() => {
                    setMode('join');
                    setError('');
                  }}
                  className={`flex-1 min-h-[42px] px-2.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors cursor-pointer ${
                    mode === 'join'
                      ? 'bg-white dark:bg-[#191D25] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Join by Invite
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError('');
                }}
                className={`flex-1 min-h-[42px] px-2.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors cursor-pointer ${
                  mode === 'login'
                    ? 'bg-white dark:bg-[#191D25] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('recover');
                  setError('');
                }}
                className={`flex-1 min-h-[42px] px-2.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors cursor-pointer ${
                  mode === 'recover'
                    ? 'bg-white dark:bg-[#191D25] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Recover Key
              </button>
            </div>

            {!error && sessionNotice && (
              <div className="mb-4 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-700 dark:text-amber-300">
                {sessionNotice}
              </div>
            )}

            {error && (
              <div className="mb-4 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-600 dark:text-rose-400">
                {error}
              </div>
            )}

            {mode === 'login' && (
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <FieldLabel htmlFor="login-id">Email or Username</FieldLabel>
                  <Input
                    id="login-id"
                    autoComplete="username"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="you@example.com or username"
                    required
                  />
                </div>
                <div>
                  <FieldLabel htmlFor="login-pw">Password</FieldLabel>
                  <Input
                    id="login-pw"
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    required
                  />
                </div>
                <div className="space-y-2.5 pt-1">
                  <Button type="submit" className="w-full" disabled={loading || passkeyLoading}>
                    {loading ? 'Signing in...' : 'Sign In to Arena'}
                  </Button>
                  {typeof window !== 'undefined' && 'PublicKeyCredential' in window && (
                    <Button
                      type="button"
                      variant="secondary"
                      className="w-full"
                      disabled={loading || passkeyLoading}
                      onClick={handlePasskeySignIn}
                    >
                      <Fingerprint className="h-4 w-4 text-[#FF6B1A]" />
                      {passkeyLoading ? 'Verifying device...' : 'Sign In with Passkey / Biometrics'}
                    </Button>
                  )}
                </div>
              </form>
            )}

            {mode === 'recover' && (
              <form onSubmit={handleRecover} className="space-y-4">
                <div>
                  <FieldLabel htmlFor="rec-email">Account Email</FieldLabel>
                  <Input
                    id="rec-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    required
                  />
                </div>
                <div>
                  <FieldLabel htmlFor="rec-key">Personal Recovery Key</FieldLabel>
                  <Input
                    id="rec-key"
                    value={recoveryKeyInput}
                    onChange={(e) => setRecoveryKeyInput(e.target.value)}
                    placeholder="RV27-XXXXXX-XXXXXX-..."
                    className="font-mono"
                    required
                  />
                </div>
                <div>
                  <FieldLabel htmlFor="rec-pw">New Password (min 8 chars)</FieldLabel>
                  <Input
                    id="rec-pw"
                    type="password"
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Choose a strong password"
                    minLength={8}
                    required
                  />
                </div>
                <Button type="submit" className="w-full" disabled={loading}>
                  {loading ? 'Resetting...' : 'Reset Password'}
                </Button>
              </form>
            )}

            {(mode === 'create' || mode === 'join') && (
              <form onSubmit={handleRegister} className="space-y-4">
                {mode === 'join' ? (
                  <div className="space-y-2">
                    <FieldLabel htmlFor="inv-token">Private Invitation Token</FieldLabel>
                    <Input
                      id="inv-token"
                      value={inviteToken}
                      onChange={(e) => setInviteToken(e.target.value)}
                      placeholder="Paste invite token from your friend"
                      className="font-mono"
                      required
                    />
                    {invitePreview && (
                      <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300 flex items-center justify-between gap-2">
                        <span>
                          Joining <strong>{invitePreview.competitionName}</strong> · Invited by{' '}
                          {invitePreview.founderName}
                        </span>
                        <span className="font-mono shrink-0">
                          {invitePreview.spotsRemaining} spot left
                        </span>
                      </div>
                    )}
                    {inviteError && <div className="text-xs text-rose-500">{inviteError}</div>}
                  </div>
                ) : (
                  <div>
                    <FieldLabel htmlFor="comp-name">Competition Name</FieldLabel>
                    <Input
                      id="comp-name"
                      value={competitionName}
                      onChange={(e) => setCompetitionName(e.target.value)}
                      required
                    />
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <FieldLabel htmlFor="reg-name">Display Name</FieldLabel>
                    <Input
                      id="reg-name"
                      autoComplete="name"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="e.g. Tunde Adeyemi"
                      required
                    />
                  </div>
                  <div>
                    <FieldLabel htmlFor="reg-user">Username</FieldLabel>
                    <Input
                      id="reg-user"
                      autoComplete="username"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="tunde_builds"
                      required
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <FieldLabel htmlFor="reg-email">Email</FieldLabel>
                    <Input
                      id="reg-email"
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="tunde@example.com"
                      required
                    />
                  </div>
                  <div>
                    <FieldLabel htmlFor="reg-curr">Preferred Display Currency</FieldLabel>
                    <Select
                      id="reg-curr"
                      value={currency}
                      onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                    >
                      <option value="NGN">NGN (₦ Nigerian Naira)</option>
                      <option value="USD">USD ($ US Dollar)</option>
                      <option value="GBP">GBP (£ British Pound)</option>
                      <option value="EUR">EUR (€ Euro)</option>
                      <option value="CAD">CAD (CA$ Canadian Dollar)</option>
                    </Select>
                  </div>
                </div>

                <div>
                  <FieldLabel htmlFor="reg-pw">Password (min 8 characters)</FieldLabel>
                  <Input
                    id="reg-pw"
                    type="password"
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 8 characters"
                    minLength={8}
                    required
                  />
                </div>

                <Button type="submit" className="w-full" disabled={loading}>
                  <UserPlus className="h-4 w-4" />
                  {loading
                    ? 'Creating account...'
                    : mode === 'create'
                      ? 'Create 2027 Competition & Register'
                      : 'Accept Invite & Enter Arena'}
                </Button>
              </form>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
};
