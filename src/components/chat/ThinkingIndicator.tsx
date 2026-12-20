import React from 'react';
import { Sparkles } from 'lucide-react';

/**
 * Animated thinking indicator displayed while waiting for the first assistant token.
 */
export const ThinkingIndicator: React.FC = () => (
  <div role="status" aria-live="polite" className="py-3 px-4 w-full animate-fade-in">
    <div className="max-w-3xl mx-auto flex gap-3.5 items-center">
      <div className="relative flex items-center justify-center w-8 h-8 flex-shrink-0">
        <span
          className="absolute w-8 h-8 rounded-full bg-indigo-500/20 animate-ping"
          style={{ animationDuration: '2s' }}
        />
        <span
          className="absolute w-6 h-6 rounded-full bg-indigo-500/25 animate-ping"
          style={{ animationDuration: '2s', animationDelay: '0.5s' }}
        />
        <span className="absolute w-6 h-6 rounded-full bg-indigo-500/30 animate-pulse" />
        <div className="relative w-6 h-6 rounded-full bg-gradient-to-tr from-indigo-600 to-cyan-400 p-[1.5px] shadow-md shadow-indigo-500/25 flex items-center justify-center">
          <div className="w-full h-full rounded-full bg-white dark:bg-[#18181c] flex items-center justify-center">
            <Sparkles
              aria-hidden="true"
              className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-400 animate-pulse"
            />
          </div>
        </div>
      </div>
      <span className="text-xs font-semibold text-zinc-600 dark:text-zinc-300 tracking-tight">
        Thinking...
      </span>
    </div>
  </div>
);
