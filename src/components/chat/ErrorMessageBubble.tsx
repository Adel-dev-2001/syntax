import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorMessageBubbleProps {
  content: string;
  onRetry?: () => void;
}

/**
 * Displays an assistant error alert card with an optional Retry button.
 */
export const ErrorMessageBubble: React.FC<ErrorMessageBubbleProps> = ({ content, onRetry }) => (
  <div
    className="w-full rounded-2xl border border-red-200 dark:border-red-500/25 bg-red-50/70 dark:bg-red-500/10 p-4 space-y-3 text-sm text-red-900 dark:text-red-100"
    dir="auto"
  >
    <div className="flex items-start gap-2.5">
      <AlertTriangle
        aria-hidden="true"
        className="w-4 h-4 text-red-600 dark:text-red-400 flex-shrink-0 mt-0.5"
      />
      <p className="min-w-0 break-words leading-relaxed">{content}</p>
    </div>
    {onRetry && (
      <div>
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold shadow-sm transition-colors cursor-pointer"
        >
          <RotateCcw aria-hidden="true" className="w-3.5 h-3.5" />
          <span>Retry</span>
        </button>
      </div>
    )}
  </div>
);
