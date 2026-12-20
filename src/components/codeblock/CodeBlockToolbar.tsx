import React from 'react';
import {
  Check,
  Copy,
  Download,
  Play,
  Pause,
  RotateCcw,
  Code as CodeIcon,
  Maximize2,
  ExternalLink,
  Terminal,
} from 'lucide-react';
import { ViewTab } from './constants';

interface CodeBlockToolbarProps {
  cleanLang: string;
  canRun: boolean;
  isStreaming: boolean;
  isInteractiveApp: boolean;
  activeTab: ViewTab;
  isRunning: boolean;
  isPaused: boolean;
  copied: boolean;
  onSelectCodeTab: () => void;
  onSelectRunTab: () => void;
  onRestart: () => void;
  onTogglePause: () => void;
  onFullscreen: () => void;
  onOpenNewTab: () => void;
  onDownload: () => void;
  onCopy: () => void;
}

export const CodeBlockToolbar: React.FC<CodeBlockToolbarProps> = ({
  cleanLang,
  canRun,
  isStreaming,
  isInteractiveApp,
  activeTab,
  isRunning,
  isPaused,
  copied,
  onSelectCodeTab,
  onSelectRunTab,
  onRestart,
  onTogglePause,
  onFullscreen,
  onOpenNewTab,
  onDownload,
  onCopy,
}) => {
  return (
    <div className="flex items-center justify-between gap-2 px-3.5 py-2 bg-[#1e202a] text-xs overflow-x-auto">
      <div className="flex items-center gap-2.5 flex-shrink-0">
        <span className="font-mono text-zinc-300 font-semibold text-xs lowercase tracking-wide whitespace-nowrap">
          {cleanLang || 'code'}
        </span>

        {canRun && !isStreaming && (
          <div className="flex items-center p-0.5 rounded-lg bg-black/40 flex-shrink-0">
            <button
              type="button"
              onClick={onSelectCodeTab}
              aria-pressed={activeTab === 'code'}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-sans font-medium whitespace-nowrap flex-shrink-0 transition-all ${
                activeTab === 'code'
                  ? 'bg-zinc-800 text-white shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-200'
              } cursor-pointer`}
              title="View code"
            >
              <CodeIcon aria-hidden="true" className="w-3.5 h-3.5 flex-shrink-0" />
              <span>Code</span>
            </button>
            <button
              type="button"
              onClick={onSelectRunTab}
              aria-pressed={activeTab === 'preview'}
              disabled={isRunning}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-sans font-medium whitespace-nowrap flex-shrink-0 transition-all disabled:opacity-60 disabled:cursor-wait ${
                activeTab === 'preview'
                  ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-600/30'
                  : 'text-zinc-400 hover:text-zinc-200'
              } cursor-pointer`}
              title={isInteractiveApp ? 'Run interactive preview' : 'Execute code'}
            >
              {isRunning ? (
                <span
                  aria-hidden="true"
                  className="w-3 h-3 rounded-full border-2 border-white border-t-transparent animate-spin flex-shrink-0"
                />
              ) : isInteractiveApp ? (
                <Play aria-hidden="true" className="w-3 h-3 fill-current flex-shrink-0" />
              ) : (
                <Terminal aria-hidden="true" className="w-3 h-3 flex-shrink-0" />
              )}
              <span>{isInteractiveApp ? 'Live App' : 'Run'}</span>
            </button>
          </div>
        )}
      </div>

      <div className="flex items-center gap-1 flex-shrink-0">
        {canRun && activeTab === 'preview' && (
          <>
            <button
              type="button"
              onClick={onRestart}
              disabled={isRunning}
              aria-label="Restart"
              className="px-2 py-1 rounded-md text-zinc-400 hover:text-white hover:bg-white/10 flex items-center gap-1 text-[11px] whitespace-nowrap flex-shrink-0 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-wait"
              title="Restart"
            >
              <RotateCcw aria-hidden="true" className="w-3 h-3 flex-shrink-0" />
              <span className="hidden sm:inline">Restart</span>
            </button>

            {isInteractiveApp && (
              <>
                <button
                  type="button"
                  onClick={onTogglePause}
                  aria-label={isPaused ? 'Resume preview' : 'Pause preview'}
                  aria-pressed={isPaused}
                  className={`px-2 py-1 rounded-md flex items-center gap-1 text-[11px] whitespace-nowrap flex-shrink-0 transition-colors cursor-pointer ${
                    isPaused
                      ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                      : 'text-zinc-400 hover:text-white hover:bg-white/10'
                  }`}
                  title={isPaused ? 'Resume preview' : 'Pause preview'}
                >
                  {isPaused ? (
                    <>
                      <Play
                        aria-hidden="true"
                        className="w-3 h-3 fill-current text-amber-400 flex-shrink-0"
                      />
                      <span className="font-semibold text-amber-400">Resume</span>
                    </>
                  ) : (
                    <>
                      <Pause aria-hidden="true" className="w-3 h-3 flex-shrink-0" />
                      <span className="hidden sm:inline">Pause</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={onFullscreen}
                  aria-label="Fullscreen"
                  className="px-2 py-1 rounded-md text-zinc-400 hover:text-white hover:bg-white/10 flex items-center gap-1 text-[11px] whitespace-nowrap flex-shrink-0 transition-colors cursor-pointer"
                  title="Fullscreen"
                >
                  <Maximize2 aria-hidden="true" className="w-3 h-3 flex-shrink-0" />
                  <span className="hidden sm:inline">Fullscreen</span>
                </button>

                <button
                  type="button"
                  onClick={onOpenNewTab}
                  aria-label="Open in new tab"
                  className="px-2 py-1 rounded-md text-zinc-400 hover:text-white hover:bg-white/10 flex items-center gap-1 text-[11px] whitespace-nowrap flex-shrink-0 transition-colors cursor-pointer"
                  title="Open in new tab"
                >
                  <ExternalLink aria-hidden="true" className="w-3 h-3 flex-shrink-0" />
                  <span className="hidden sm:inline">New tab</span>
                </button>
              </>
            )}
          </>
        )}

        <button
          type="button"
          onClick={onDownload}
          aria-label="Save snippet"
          className="flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-sans font-medium text-zinc-400 hover:text-zinc-200 hover:bg-white/5 whitespace-nowrap flex-shrink-0 transition-colors cursor-pointer"
          title="Save snippet"
        >
          <Download aria-hidden="true" className="w-3.5 h-3.5 flex-shrink-0" />
          <span className="hidden sm:inline">Save</span>
        </button>

        <button
          type="button"
          onClick={onCopy}
          aria-label={copied ? 'Copied code' : 'Copy code'}
          className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-sans font-medium text-zinc-400 hover:text-zinc-200 hover:bg-white/5 whitespace-nowrap flex-shrink-0 transition-colors cursor-pointer"
          title="Copy code"
        >
          {copied ? (
            <>
              <Check aria-hidden="true" className="w-3.5 h-3.5 text-emerald-400" />
              <span className="text-emerald-400">Copied</span>
            </>
          ) : (
            <>
              <Copy aria-hidden="true" className="w-3.5 h-3.5" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
};
