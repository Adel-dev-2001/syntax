import { Component, ErrorInfo, ReactNode } from 'react';
import { logger } from '../services/logger';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
  };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'An unexpected rendering error occurred.',
    };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    logger.error('Application boundary caught error:', error.message, errorInfo.componentStack);
  }

  private handleReload = (): void => {
    window.location.reload();
  };

  public render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen supports-[height:100dvh]:min-h-[100dvh] w-full flex items-center justify-center bg-[#fafafa] dark:bg-[#0c0d12] text-zinc-900 dark:text-zinc-100 p-6">
          <div className="max-w-md w-full rounded-2xl bg-white dark:bg-[#161720] border border-zinc-200 dark:border-white/10 shadow-xl p-6 space-y-4 text-left">
            <h1 className="text-base font-bold text-zinc-900 dark:text-white">
              Something went wrong
            </h1>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Syntax encountered an unexpected error while rendering the interface. Your saved chats
              and settings in browser storage remain intact.
            </p>
            {this.state.errorMessage && (
              <pre className="text-[11px] font-mono bg-zinc-100 dark:bg-black/40 p-3 rounded-xl overflow-x-auto text-red-600 dark:text-red-400">
                {this.state.errorMessage}
              </pre>
            )}
            <button
              type="button"
              onClick={this.handleReload}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              Reload application
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
