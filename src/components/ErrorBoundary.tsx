import React from 'react';
import { AlertTriangle, LogOut, RefreshCw, RotateCcw } from 'lucide-react';
import { clearAppCachesAndReload } from '../hooks/usePWAInstall.ts';

interface AppErrorBoundaryProps {
  children: React.ReactNode;
  resetKey?: string | number;
  title?: string;
  onSignOut?: () => void | Promise<void>;
}

interface AppErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class AppErrorBoundary extends React.Component<
  AppErrorBoundaryProps,
  AppErrorBoundaryState
> {
  constructor(props: AppErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
    };
  }

  static getDerivedStateFromError(error: unknown): AppErrorBoundaryState {
    const message =
      error instanceof Error && error.message
        ? error.message
        : 'Unexpected interface rendering error.';
    return {
      hasError: true,
      errorMessage: message,
    };
  }

  componentDidUpdate(prevProps: AppErrorBoundaryProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, errorMessage: '' });
    }
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo) {
    if (typeof console !== 'undefined') {
      console.error('RIVAL 2027 UI ErrorBoundary caught:', error, info.componentStack);
    }
  }

  private handleTryAgain = () => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-[60vh] flex items-center justify-center p-4 sm:p-6 bg-slate-50 text-slate-900 dark:bg-[#0B0D10] dark:text-slate-100">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-white/12 bg-white dark:bg-[#13161C] p-6 sm:p-8 shadow-xl space-y-5">
          <div className="flex items-start gap-3">
            <div className="h-10 w-10 rounded-xl bg-rose-500/15 text-rose-500 flex items-center justify-center shrink-0">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div className="space-y-1">
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                {this.props.title ?? 'RIVAL 2027 Display Recovery'}
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                A screen failed to render safely, so we blocked a blank crash screen. Your
                financial ledger and offline drafts remain intact.
              </p>
            </div>
          </div>

          {this.state.errorMessage && (
            <div className="rounded-lg border border-rose-500/25 bg-rose-500/10 px-3.5 py-2.5 text-xs font-mono text-rose-600 dark:text-rose-300 break-words">
              {this.state.errorMessage}
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-2.5">
            <button
              type="button"
              onClick={this.handleTryAgain}
              className="flex-1 min-h-[42px] px-4 py-2 rounded-lg bg-[#FF6B1A] hover:bg-[#e85d12] text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" />
              Try Again
            </button>
            <button
              type="button"
              onClick={() => void clearAppCachesAndReload()}
              className="flex-1 min-h-[42px] px-4 py-2 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 text-slate-900 dark:text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
            >
              <RefreshCw className="h-4 w-4" />
              Update &amp; Clear Cache
            </button>
          </div>

          {this.props.onSignOut && (
            <button
              type="button"
              onClick={() => void this.props.onSignOut?.()}
              className="w-full min-h-[38px] px-3 py-1.5 rounded-lg text-xs text-slate-500 dark:text-slate-400 hover:text-rose-500 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out &amp; Reset Session
            </button>
          )}
        </div>
      </div>
    );
  }
}
