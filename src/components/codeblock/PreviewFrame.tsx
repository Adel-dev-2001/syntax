import React from 'react';
import { Play, Pause, RotateCcw, ExternalLink, X, ShieldAlert } from 'lucide-react';
import { PREVIEW_SECURITY_NOTICE, RunOutput } from './constants';

interface PreviewFrameProps {
  isInteractiveApp: boolean;
  cleanLang: string;
  executableHtml: string;
  refreshKey: number;
  isPaused: boolean;
  isFullscreen: boolean;
  output: RunOutput | null;
  iframeRef: React.RefObject<HTMLIFrameElement>;
  fullscreenIframeRef: React.RefObject<HTMLIFrameElement>;
  onTogglePause: () => void;
  onRestart: () => void;
  onOpenNewTab: () => void;
  onExitFullscreen: () => void;
}

export const PreviewFrame: React.FC<PreviewFrameProps> = ({
  isInteractiveApp,
  cleanLang,
  executableHtml,
  refreshKey,
  isPaused,
  isFullscreen,
  output,
  iframeRef,
  fullscreenIframeRef,
  onTogglePause,
  onRestart,
  onOpenNewTab,
  onExitFullscreen,
}) => {
  return (
    <>
      {isInteractiveApp ? (
        <div className="bg-[#0c0d12] animate-fade-in overflow-hidden">
          <div className="px-3 py-1.5 bg-amber-500/10 border-b border-amber-500/20 flex items-center gap-2 text-[11px] font-sans text-amber-200/90">
            <ShieldAlert aria-hidden="true" className="w-3.5 h-3.5 text-amber-400 flex-shrink-0" />
            <span>{PREVIEW_SECURITY_NOTICE}</span>
          </div>

          <div className="relative overflow-hidden">
            {isFullscreen ? (
              <div className="w-full h-[360px] sm:h-[480px] md:h-[540px] bg-black flex items-center justify-center text-xs text-zinc-400 font-sans">
                Preview is open in fullscreen mode.
              </div>
            ) : (
              <iframe
                key={refreshKey}
                ref={iframeRef}
                srcDoc={executableHtml}
                title="Interactive App Sandbox"
                sandbox="allow-scripts allow-forms allow-modals"
                className="w-full h-[360px] sm:h-[480px] md:h-[540px] border-none bg-black block"
              />
            )}

            {isPaused && !isFullscreen && (
              <div
                role="button"
                tabIndex={0}
                aria-label="Resume preview"
                onClick={onTogglePause}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onTogglePause();
                  }
                }}
                className="absolute inset-0 z-30 bg-black/70 backdrop-blur-sm flex items-center justify-center cursor-pointer animate-fade-in select-none p-4"
              >
                <div className="group relative flex items-center gap-3.5 px-6 py-3.5 rounded-full bg-zinc-900/95 hover:bg-zinc-800 border border-white/15 backdrop-blur-xl shadow-2xl shadow-black/80 transition-all duration-200 hover:scale-105 active:scale-95 cursor-pointer">
                  <div className="w-9 h-9 rounded-full bg-indigo-600 group-hover:bg-indigo-500 text-white flex items-center justify-center shadow-md shadow-indigo-600/40 transition-transform group-hover:scale-110">
                    <Play aria-hidden="true" className="w-4 h-4 fill-current ml-0.5" />
                  </div>
                  <div className="flex flex-col text-left">
                    <span className="text-xs font-bold text-white tracking-wide">
                      Preview paused
                    </span>
                    <span className="text-[10px] text-zinc-400 group-hover:text-zinc-200 transition-colors">
                      Click anywhere to resume
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="bg-[#0c0d12] animate-fade-in overflow-hidden">
          <div className="px-3 py-1.5 bg-amber-500/10 border-b border-amber-500/20 flex items-center gap-2 text-[11px] font-sans text-amber-200/90">
            <ShieldAlert aria-hidden="true" className="w-3.5 h-3.5 text-amber-400 flex-shrink-0" />
            <span>{PREVIEW_SECURITY_NOTICE}</span>
          </div>

          <div className="p-4 text-xs font-mono min-h-[160px] max-h-[380px] overflow-y-auto">
            {output ? (
              <>
                <div className="flex items-center gap-1.5 pb-2 mb-2 border-b border-white/[0.06] text-[11px]">
                  <span
                    className={`flex items-center gap-1.5 font-medium ${
                      output.isError ? 'text-red-400' : 'text-emerald-400'
                    }`}
                  >
                    <span>{output.isError ? 'Error' : 'Execution output'}</span>
                    {output.durationMs !== undefined && (
                      <span className="text-zinc-500 font-normal">({output.durationMs}ms)</span>
                    )}
                  </span>
                </div>
                <pre
                  className={`whitespace-pre-wrap leading-relaxed text-[12.5px] ${
                    output.isError ? 'text-red-300' : 'text-zinc-200'
                  }`}
                >
                  {output.text}
                </pre>
              </>
            ) : (
              <div className="flex items-center justify-center h-32 text-zinc-500">
                Click Run to execute code.
              </div>
            )}
          </div>
        </div>
      )}

      {isFullscreen && (
        <div
          dir="ltr"
          className="fixed inset-0 z-[9999] bg-[#090a0f] flex flex-col p-2.5 sm:p-4 pt-[max(0.625rem,env(safe-area-inset-top))] pb-[max(0.625rem,env(safe-area-inset-bottom))] animate-fade-in select-none text-left"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 sm:pb-3 px-1 sm:px-2 border-b border-white/10 flex-shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse flex-shrink-0" />
              <span className="text-xs sm:text-sm font-semibold text-white whitespace-nowrap truncate">
                Syntax live runner
              </span>
              <span className="text-[11px] sm:text-xs text-zinc-400 font-mono whitespace-nowrap">
                ({cleanLang})
              </span>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 flex-shrink-0">
              <button
                type="button"
                onClick={onRestart}
                aria-label="Restart"
                className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-zinc-300 hover:text-white flex items-center gap-1.5 text-xs whitespace-nowrap flex-shrink-0 transition-colors cursor-pointer"
                title="Restart"
              >
                <RotateCcw aria-hidden="true" className="w-4 h-4 flex-shrink-0" />
                <span className="hidden sm:inline">Restart</span>
              </button>

              <button
                type="button"
                onClick={onTogglePause}
                aria-label={isPaused ? 'Resume preview' : 'Pause preview'}
                aria-pressed={isPaused}
                className={`p-2 rounded-xl flex items-center gap-1.5 text-xs whitespace-nowrap flex-shrink-0 transition-colors cursor-pointer ${
                  isPaused
                    ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                    : 'bg-white/5 hover:bg-white/10 text-zinc-300 hover:text-white'
                }`}
                title={isPaused ? 'Resume preview' : 'Pause preview'}
              >
                {isPaused ? (
                  <>
                    <Play
                      aria-hidden="true"
                      className="w-4 h-4 fill-current text-amber-400 flex-shrink-0"
                    />
                    <span className="font-semibold text-amber-400">Resume</span>
                  </>
                ) : (
                  <>
                    <Pause aria-hidden="true" className="w-4 h-4 flex-shrink-0" />
                    <span className="hidden sm:inline">Pause</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onOpenNewTab}
                aria-label="Open in new tab"
                className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-zinc-300 hover:text-white flex items-center gap-1.5 text-xs whitespace-nowrap flex-shrink-0 transition-colors cursor-pointer"
                title="Open in new tab"
              >
                <ExternalLink aria-hidden="true" className="w-4 h-4 flex-shrink-0" />
                <span className="hidden sm:inline">New tab</span>
              </button>

              <button
                type="button"
                onClick={onExitFullscreen}
                aria-label="Exit fullscreen"
                className="flex items-center gap-1.5 px-2.5 sm:px-3.5 py-2 rounded-full bg-red-600 hover:bg-red-500 text-white font-medium text-xs whitespace-nowrap flex-shrink-0 shadow-lg border border-white/20 transition-all active:scale-95 cursor-pointer"
                title="Exit fullscreen (Esc)"
              >
                <X aria-hidden="true" className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[2.5]" />
                <span className="font-semibold hidden sm:inline">Exit fullscreen</span>
                <span className="font-semibold sm:hidden">Exit</span>
                <kbd className="hidden sm:inline px-1.5 py-0.5 rounded bg-black/40 text-[10px] font-mono">
                  Esc
                </kbd>
              </button>
            </div>
          </div>

          <div className="mt-2 px-3 py-1.5 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center gap-2 text-[11px] font-sans text-amber-200/90">
            <ShieldAlert aria-hidden="true" className="w-3.5 h-3.5 text-amber-400 flex-shrink-0" />
            <span>{PREVIEW_SECURITY_NOTICE}</span>
          </div>

          <div className="flex-1 w-full mt-2 rounded-2xl overflow-hidden border border-white/10 bg-black shadow-2xl relative">
            <iframe
              key={`fs-${refreshKey}`}
              ref={fullscreenIframeRef}
              srcDoc={executableHtml}
              title="Fullscreen Interactive App"
              sandbox="allow-scripts allow-forms allow-modals"
              className="w-full h-full border-none"
            />

            {isPaused && (
              <div
                role="button"
                tabIndex={0}
                aria-label="Resume preview"
                onClick={onTogglePause}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onTogglePause();
                  }
                }}
                className="absolute inset-0 z-30 bg-black/70 backdrop-blur-sm flex items-center justify-center cursor-pointer animate-fade-in select-none p-4"
              >
                <div className="group relative flex items-center gap-3.5 px-6 py-3.5 rounded-full bg-zinc-900/95 hover:bg-zinc-800 border border-white/15 backdrop-blur-xl shadow-2xl shadow-black/80 transition-all duration-200 hover:scale-105 active:scale-95 cursor-pointer">
                  <div className="w-9 h-9 rounded-full bg-indigo-600 group-hover:bg-indigo-500 text-white flex items-center justify-center shadow-md shadow-indigo-600/40 transition-transform group-hover:scale-110">
                    <Play aria-hidden="true" className="w-4 h-4 fill-current ml-0.5" />
                  </div>
                  <div className="flex flex-col text-left">
                    <span className="text-xs font-bold text-white tracking-wide">
                      Preview paused
                    </span>
                    <span className="text-[10px] text-zinc-400 group-hover:text-zinc-200 transition-colors">
                      Click anywhere to resume
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
};
