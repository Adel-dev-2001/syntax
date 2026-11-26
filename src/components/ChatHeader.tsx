import React from 'react';
import { Sun, Moon } from 'lucide-react';
import { getCachedAvailableModels } from '../services/geminiApi';
import { GeminiModelInfo, ModelSyncError } from '../types/chat';

// Minimalist sidebar expand icon
export const ModernSidebarOpenIcon: React.FC<{ className?: string }> = ({
  className = 'w-4 h-4',
}) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    <rect width="18" height="18" x="3" y="3" rx="4" />
    <path d="M9 3v18" />
    <path d="m13 14.5 2.5-2.5-2.5-2.5" />
  </svg>
);

interface ChatHeaderProps {
  currentModel: string;
  preferredModelId?: string;
  isManualModel?: boolean;
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  availableModels?: GeminiModelInfo[];
  isApiConfigured?: boolean;
  isSyncingModels?: boolean;
  isOnline?: boolean;
  syncError?: ModelSyncError | null;
  onOpenSettings?: () => void;
}

export const ChatHeader: React.FC<ChatHeaderProps> = ({
  currentModel,
  preferredModelId = '',
  isManualModel = false,
  sidebarOpen,
  onToggleSidebar,
  theme,
  onToggleTheme,
  availableModels,
  isApiConfigured = false,
  isSyncingModels = false,
  isOnline = true,
  syncError = null,
  onOpenSettings,
}) => {
  const modelOptions =
    availableModels && availableModels.length > 0 ? availableModels : getCachedAvailableModels();
  const activeModel = modelOptions.find((m) => m.id === currentModel) || modelOptions[0];
  const trimmedPreferred = preferredModelId.trim();
  const preferredModel = trimmedPreferred
    ? modelOptions.find((m) => m.id === trimmedPreferred)
    : undefined;
  const isFallbackActive = Boolean(
    !activeModel?.unverified &&
    preferredModel &&
    activeModel &&
    activeModel.id !== preferredModel.id
  );
  const effectiveManual = Boolean(
    (preferredModel && activeModel?.id === preferredModel.id) || (!preferredModel && isManualModel)
  );
  const hasLiveModels = isApiConfigured && modelOptions.length > 0;
  const allUnverified = modelOptions.every((m) => m.unverified);
  const browserOffline = !isOnline || (typeof navigator !== 'undefined' && !navigator.onLine);
  const isConnectingUnverified = isApiConfigured && isSyncingModels && allUnverified;
  const isOfflineUnverified =
    isApiConfigured &&
    !isConnectingUnverified &&
    allUnverified &&
    (browserOffline || syncError?.kind === 'offline');
  const isAuthErrorUnverified =
    isApiConfigured && !isConnectingUnverified && allUnverified && syncError?.kind === 'auth';

  return (
    <header className="h-14 bg-white/40 dark:bg-[#0c0d12]/40 backdrop-blur-md px-3.5 flex items-center justify-between z-20 transition-all select-none shadow-[0_4px_25px_rgba(99,102,241,0.03)] dark:shadow-[0_4px_25px_rgba(99,102,241,0.05)]">
      {/* Left: Model Selector & Sidebar Toggle (Only visible when sidebar is collapsed) */}
      <div className="flex items-center gap-1.5">
        {!sidebarOpen && (
          /* When closed: shows logo by default; on hover, smoothly morphs into sidebar toggle icon */
          <button
            onClick={onToggleSidebar}
            className="group relative p-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 transition-all flex items-center justify-center w-9 h-9"
            title="Open sidebar"
          >
            {/* Logo shown by default */}
            <img
              src="./favicon.svg"
              alt="Syntax"
              className="w-6 h-6 transition-all duration-200 group-hover:opacity-0 group-hover:scale-75 absolute pointer-events-none drop-shadow-sm"
            />
            {/* Sidebar icon shown on hover */}
            <div className="opacity-0 scale-75 group-hover:opacity-100 group-hover:scale-100 transition-all duration-200 text-indigo-600 dark:text-indigo-400 pointer-events-none">
              <ModernSidebarOpenIcon className="w-4 h-4" />
            </div>
          </button>
        )}

        {/* Model Indicator: Shows "Not Active" when no API key, or Auto-Selected Active Model when connected */}
        {!hasLiveModels ? (
          <button
            type="button"
            onClick={onOpenSettings}
            className="flex items-center gap-2 px-3 py-1.5 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 text-xs font-semibold text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors cursor-pointer group"
            title="Powered by Google Gemini — API key not configured. Click to configure in Settings"
          >
            <span className="w-2 h-2 rounded-full bg-zinc-400 dark:bg-zinc-500 group-hover:scale-110 transition-transform" />
            <span>Not Active</span>
          </button>
        ) : isConnectingUnverified ? (
          <button
            type="button"
            onClick={onOpenSettings}
            className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-indigo-500/10 hover:bg-indigo-500/15 border border-indigo-500/20 text-xs font-semibold text-indigo-600 dark:text-indigo-300 shadow-sm transition-colors cursor-pointer"
            title="Connecting to Google Gemini and verifying available models..."
          >
            <span className="w-2 h-2 rounded-full bg-indigo-500 animate-pulse" />
            <span>Connecting...</span>
          </button>
        ) : isOfflineUnverified ? (
          <button
            type="button"
            onClick={onOpenSettings}
            className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-amber-500/10 hover:bg-amber-500/15 border border-amber-500/20 text-xs font-semibold text-amber-700 dark:text-amber-300 shadow-sm transition-colors cursor-pointer"
            title={
              syncError?.message ||
              'No internet connection. Reconnect to verify Google Gemini models.'
            }
          >
            <span className="w-2 h-2 rounded-full bg-amber-500" />
            <span>Offline</span>
          </button>
        ) : isAuthErrorUnverified ? (
          <button
            type="button"
            onClick={onOpenSettings}
            className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-red-500/10 hover:bg-red-500/15 border border-red-500/20 text-xs font-semibold text-red-600 dark:text-red-300 shadow-sm transition-colors cursor-pointer"
            title={syncError?.message || 'API key verification failed. Click to update key.'}
          >
            <span className="w-2 h-2 rounded-full bg-red-500" />
            <span>Key error</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onOpenSettings}
            className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/80 dark:bg-white/5 hover:bg-white dark:hover:bg-white/10 border border-zinc-200/70 dark:border-white/10 text-xs font-semibold text-zinc-800 dark:text-zinc-200 shadow-sm transition-colors cursor-pointer"
            title={
              isFallbackActive && preferredModel
                ? `Fallback active: ${preferredModel.name} is temporarily unavailable — currently using ${activeModel?.name || modelOptions[0].name}. Click to manage in Settings.`
                : `Powered by Google Gemini — Active model: ${activeModel?.name || modelOptions[0].name}`
            }
          >
            <span
              className={`w-2 h-2 rounded-full ${
                activeModel?.unverified || isFallbackActive
                  ? 'bg-amber-500'
                  : 'bg-emerald-500 animate-pulse'
              }`}
            />
            <span>{activeModel?.name || modelOptions[0].name}</span>
            <span
              className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${
                activeModel?.unverified || isFallbackActive
                  ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                  : 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400'
              }`}
            >
              {activeModel?.unverified
                ? 'Unverified'
                : isFallbackActive
                  ? 'Fallback'
                  : effectiveManual
                    ? 'Manual'
                    : 'Auto'}
            </span>
          </button>
        )}
      </div>

      {/* Right Controls */}
      <div className="flex items-center gap-1.5">
        {/* Theme Toggle Button (Light/Dark Mode) */}
        <button
          onClick={onToggleTheme}
          className="p-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
          title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
        >
          {theme === 'dark' ? (
            <Sun className="w-4 h-4 text-amber-400" />
          ) : (
            <Moon className="w-4 h-4 text-zinc-700" />
          )}
        </button>
      </div>
    </header>
  );
};
