import React from 'react';
import { AlertCircle, RefreshCw, Sparkles, WifiOff, Zap } from 'lucide-react';
import { AppSettings, GeminiModelInfo, ModelRoutingMode, ModelSyncError } from '../../types/chat';

interface ModelRoutingCardProps {
  formData: AppSettings;
  savedApiKey: string;
  probeReturnedUnverified: boolean;
  isSyncingModels: boolean;
  syncError: ModelSyncError | null;
  testStatus: 'idle' | 'testing' | 'success' | 'error';
  modelList: GeminiModelInfo[];
  onSelectRoutingMode?: (mode: ModelRoutingMode) => void;
}

/**
 * Displays a calm, minimal Google Gemini engine status card and routing mode selector
 * while keeping multi-model automatic failover running silently under the hood.
 */
export const ModelRoutingCard: React.FC<ModelRoutingCardProps> = ({
  formData,
  savedApiKey,
  probeReturnedUnverified,
  isSyncingModels,
  syncError,
  testStatus,
  modelList,
  onSelectRoutingMode,
}) => {
  const trimmedInputKey = formData.apiKey.trim();
  const trimmedSavedKey = savedApiKey.trim();
  const routingMode: ModelRoutingMode = formData.routingMode === 'latest' ? 'latest' : 'balanced';
  const isUntestedEditedKey =
    trimmedInputKey.length > 0 &&
    trimmedInputKey !== trimmedSavedKey &&
    testStatus !== 'success' &&
    testStatus !== 'error';
  const allModelsUnverified = modelList.length === 0 || modelList.every((m) => m.unverified);
  const browserOffline = typeof navigator !== 'undefined' && !navigator.onLine;
  const isSavedKeyMatchingInput =
    trimmedSavedKey.length > 0 && trimmedInputKey === trimmedSavedKey && testStatus !== 'error';
  const isSyncingInitialModels =
    testStatus === 'testing' ||
    (trimmedInputKey.length > 0 &&
      !isUntestedEditedKey &&
      isSyncingModels &&
      allModelsUnverified &&
      testStatus !== 'error' &&
      testStatus !== 'success');
  const isOfflineUnverified =
    isSavedKeyMatchingInput &&
    testStatus !== 'success' &&
    !isSyncingInitialModels &&
    allModelsUnverified &&
    (browserOffline || syncError?.kind === 'offline');
  const isSyncFailureUnverified =
    isSavedKeyMatchingInput &&
    testStatus !== 'success' &&
    !isSyncingInitialModels &&
    !isOfflineUnverified &&
    allModelsUnverified &&
    Boolean(syncError);
  const showModelStatus =
    trimmedInputKey.length > 0 &&
    modelList.length > 0 &&
    !isUntestedEditedKey &&
    !isSyncingInitialModels &&
    !isOfflineUnverified &&
    !isSyncFailureUnverified &&
    (testStatus !== 'error' || probeReturnedUnverified);

  const activeObj = modelList.find((m) => m.id === formData.selectedModel) || modelList[0];
  const topModel = modelList[0];
  const isUnverified = Boolean(activeObj?.unverified);
  const topModelCooling = Boolean(
    !isUnverified && topModel && activeObj && activeObj.id !== topModel.id
  );

  return (
    <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-[#1a1a20] border border-zinc-200 dark:border-white/[0.06] space-y-3 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <span className="font-semibold text-zinc-900 dark:text-zinc-100 text-xs block">
            Google Gemini engine
          </span>
          <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
            Selects a responsive verified model automatically with silent failover
          </span>
        </div>
        {showModelStatus && (
          <span className="text-[10px] text-indigo-600 dark:text-indigo-400 font-semibold px-2.5 py-0.5 rounded-full bg-indigo-500/10 border border-indigo-500/20 whitespace-nowrap flex-shrink-0">
            Auto-select
          </span>
        )}
      </div>

      {onSelectRoutingMode && (
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onSelectRoutingMode('balanced')}
            className={`flex items-center justify-center gap-1.5 p-2 rounded-xl border text-[11px] font-semibold transition-all cursor-pointer ${
              routingMode === 'balanced'
                ? 'bg-white dark:bg-[#18181c] text-zinc-900 dark:text-white border-indigo-500 ring-2 ring-indigo-500/20 shadow-sm'
                : 'bg-zinc-100 dark:bg-white/5 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-white/10 hover:bg-zinc-200 dark:hover:bg-white/10'
            }`}
          >
            <Zap className="w-3.5 h-3.5 text-emerald-500" />
            <span>Fast & Stable</span>
          </button>

          <button
            type="button"
            onClick={() => onSelectRoutingMode('latest')}
            className={`flex items-center justify-center gap-1.5 p-2 rounded-xl border text-[11px] font-semibold transition-all cursor-pointer ${
              routingMode === 'latest'
                ? 'bg-white dark:bg-[#18181c] text-zinc-900 dark:text-white border-indigo-500 ring-2 ring-indigo-500/20 shadow-sm'
                : 'bg-zinc-100 dark:bg-white/5 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-white/10 hover:bg-zinc-200 dark:hover:bg-white/10'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
            <span>Latest First</span>
          </button>
        </div>
      )}

      {isSyncingInitialModels ? (
        <div className="p-3.5 rounded-xl bg-indigo-500/5 dark:bg-indigo-500/10 border border-indigo-500/20 flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center flex-shrink-0">
            <RefreshCw className="w-4 h-4 animate-spin" />
          </div>
          <div className="min-w-0">
            <div className="font-semibold text-xs text-zinc-900 dark:text-white">
              Connecting to Google Gemini...
            </div>
            <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
              Verifying your API key and preparing the active engine.
            </div>
          </div>
        </div>
      ) : isOfflineUnverified ? (
        <div className="p-3.5 rounded-xl bg-amber-500/5 dark:bg-amber-500/10 border border-amber-500/20 flex items-start gap-3">
          <div className="w-8 h-8 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center flex-shrink-0">
            <WifiOff className="w-4 h-4" />
          </div>
          <div className="min-w-0 space-y-0.5">
            <div className="font-semibold text-xs text-zinc-900 dark:text-white">
              No internet connection
            </div>
            <div className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-relaxed">
              Google Gemini servers could not be reached. Connect to the internet and click Test key
              to verify available models.
            </div>
          </div>
        </div>
      ) : isSyncFailureUnverified ? (
        <div className="p-3.5 rounded-xl bg-red-500/5 dark:bg-red-500/10 border border-red-500/20 flex items-start gap-3">
          <div className="w-8 h-8 rounded-lg bg-red-500/10 text-red-600 dark:text-red-400 flex items-center justify-center flex-shrink-0">
            <AlertCircle className="w-4 h-4" />
          </div>
          <div className="min-w-0 space-y-0.5">
            <div className="font-semibold text-xs text-zinc-900 dark:text-white">
              {syncError?.kind === 'auth'
                ? 'API key verification failed'
                : 'Could not verify live models'}
            </div>
            <div className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-relaxed">
              {syncError?.message || 'Verification did not succeed. Click Test key to retry.'}
            </div>
          </div>
        </div>
      ) : !showModelStatus || !activeObj ? (
        <div className="p-3.5 rounded-xl bg-white dark:bg-[#121216] border border-dashed border-zinc-300 dark:border-white/10 text-center space-y-1">
          <div className="flex items-center justify-center gap-1.5 text-xs text-zinc-600 dark:text-zinc-300 font-medium">
            <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
            <span>
              {isUntestedEditedKey
                ? 'API key updated - click "Test key" to connect'
                : 'Enter your API key above and click "Test key"'}
            </span>
          </div>
          <p className="text-[11px] text-zinc-400 dark:text-zinc-500">
            Syntax connects directly to Google Gemini and manages model selection automatically.
          </p>
        </div>
      ) : (
        <>
          <div className="space-y-2">
            <div
              className={`p-3 rounded-xl bg-white dark:bg-[#121216] border flex items-center justify-between gap-2 shadow-sm ${
                isUnverified ? 'border-amber-500/30' : 'border-emerald-500/30'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 ${
                    isUnverified
                      ? 'bg-amber-500/10 text-amber-500'
                      : 'bg-emerald-500/10 text-emerald-500'
                  }`}
                >
                  <Sparkles className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="font-semibold text-xs text-zinc-900 dark:text-white flex items-center gap-1.5 truncate">
                    <span className="truncate">{activeObj.name}</span>
                    <span
                      className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${
                        isUnverified ? 'bg-amber-500' : 'bg-emerald-500'
                      }`}
                    />
                  </div>
                  <div className="text-[10px] text-zinc-500 dark:text-zinc-400 font-mono truncate">
                    {activeObj.id}
                    {modelList.length > 1 ? ` - ${modelList.length - 1} standby ready` : ''}
                  </div>
                </div>
              </div>
              <span
                className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border flex-shrink-0 ${
                  isUnverified
                    ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20'
                    : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
                }`}
              >
                {isUnverified ? 'Unverified' : 'Verified'}
              </span>
            </div>
            {isUnverified && (
              <p className="text-[11px] text-amber-600 dark:text-amber-400 leading-relaxed">
                Live model verification did not confirm a working endpoint. Showing unverified
                fallback models; click Test key to retry.
              </p>
            )}
            {topModelCooling && topModel && (
              <p className="text-[11px] text-indigo-600 dark:text-indigo-400 leading-relaxed">
                {topModel.name} is temporarily busy on Google right now; Syntax will automatically
                switch back once demand eases.
              </p>
            )}
          </div>

          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-relaxed">
            {routingMode === 'balanced'
              ? 'Fast & Stable selects responsive, high-availability models on free keys and flagship models on paid keys, switching automatically in the background if a server is busy.'
              : 'Latest First always prioritizes the newest Google Gemini release on your key and falls back seamlessly during temporary high demand or rate limits.'}
          </p>
        </>
      )}
    </div>
  );
};
