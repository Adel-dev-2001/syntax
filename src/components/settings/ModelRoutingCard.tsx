import React from 'react';
import { AlertCircle, ChevronDown, RefreshCw, Sparkles, WifiOff } from 'lucide-react';
import {
  getPreferredActiveModel,
  hasQuotaHitToday,
  isModelInCooldown,
  isModelOverloaded,
} from '../../services/geminiApi';
import { AppSettings, GeminiModelInfo, ModelSyncError } from '../../types/chat';

interface ModelRoutingCardProps {
  formData: AppSettings;
  savedApiKey: string;
  probeReturnedUnverified: boolean;
  isSyncingModels: boolean;
  syncError: ModelSyncError | null;
  testStatus: 'idle' | 'testing' | 'success' | 'error';
  modelList: GeminiModelInfo[];
  onSelectPreferredModel?: (modelId: string) => void;
}

/**
 * Displays a calm, minimal Google Gemini engine status card with fast Auto routing by default
 * and an optional manual model picker backed by silent background failover.
 */
export const ModelRoutingCard: React.FC<ModelRoutingCardProps> = ({
  formData,
  savedApiKey,
  probeReturnedUnverified,
  isSyncingModels,
  syncError,
  testStatus,
  modelList,
  onSelectPreferredModel,
}) => {
  const trimmedInputKey = formData.apiKey.trim();
  const trimmedSavedKey = savedApiKey.trim();
  const preferredModelId = formData.preferredModelId?.trim() || '';
  const isManualMode = Boolean(
    preferredModelId && modelList.some((m) => m.id === preferredModelId)
  );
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

  const autoDefaultId = modelList.length > 0 ? getPreferredActiveModel(modelList) : '';
  const autoDefaultModel = modelList.find((m) => m.id === autoDefaultId) || modelList[0];
  const primaryAutoModel = modelList.find((m) => !m.unverified) || modelList[0];
  const preferredObj = isManualMode ? modelList.find((m) => m.id === preferredModelId) : undefined;
  const activeObj =
    modelList.find((m) => m.id === formData.selectedModel) || preferredObj || autoDefaultModel;
  const isUnverified = Boolean(activeObj?.unverified);
  const targetModelObj = isManualMode ? preferredObj : primaryAutoModel;
  const isFallbackActive = Boolean(
    !isUnverified &&
    targetModelObj &&
    activeObj &&
    activeObj.id !== targetModelObj.id &&
    (isManualMode || isModelInCooldown(targetModelObj.id) || hasQuotaHitToday(targetModelObj.id))
  );
  const fallbackReasonText =
    isFallbackActive && targetModelObj
      ? isModelOverloaded(targetModelObj.id)
        ? 'temporarily busy on Google servers (high demand)'
        : hasQuotaHitToday(targetModelObj.id) || isModelInCooldown(targetModelObj.id)
          ? 'temporarily rate-limited (quota)'
          : 'temporarily unavailable'
      : '';

  return (
    <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-[#1a1a20] border border-zinc-200 dark:border-white/[0.06] space-y-3 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <span className="font-semibold text-zinc-900 dark:text-zinc-100 text-xs block">
            Google Gemini engine
          </span>
          <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
            Fast automatic selection by default, with optional manual model preference
          </span>
        </div>
        {showModelStatus && (
          <span
            className={`text-[10px] font-semibold px-2.5 py-0.5 rounded-full border whitespace-nowrap flex-shrink-0 ${
              isFallbackActive
                ? 'text-amber-600 dark:text-amber-400 bg-amber-500/10 border-amber-500/20'
                : 'text-indigo-600 dark:text-indigo-400 bg-indigo-500/10 border-indigo-500/20'
            }`}
          >
            {isFallbackActive ? 'Fallback active' : isManualMode ? 'Manual' : 'Auto'}
          </span>
        )}
      </div>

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
          <div className="space-y-2.5">
            <div
              className={`p-3 rounded-xl bg-white dark:bg-[#121216] border flex items-center justify-between gap-2 shadow-sm ${
                isUnverified || isFallbackActive ? 'border-amber-500/30' : 'border-emerald-500/30'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 ${
                    isUnverified || isFallbackActive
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
                        isUnverified || isFallbackActive ? 'bg-amber-500' : 'bg-emerald-500'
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
                  isUnverified || isFallbackActive
                    ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20'
                    : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
                }`}
              >
                {isUnverified ? 'Unverified' : isFallbackActive ? 'Fallback' : 'Verified'}
              </span>
            </div>

            {isFallbackActive && targetModelObj && (
              <div className="p-2.5 rounded-xl bg-amber-500/5 dark:bg-amber-500/10 border border-amber-500/20 flex items-start gap-2">
                <AlertCircle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 flex-shrink-0 mt-0.5" />
                <p className="text-[11px] text-amber-700 dark:text-amber-300 leading-relaxed">
                  <strong>{targetModelObj.name}</strong> is {fallbackReasonText}. Syntax
                  automatically switched to <strong>{activeObj.name}</strong> and will retry{' '}
                  {targetModelObj.name} once available.
                </p>
              </div>
            )}

            {!isUnverified && onSelectPreferredModel && (modelList.length > 1 || isManualMode) && (
              <div className="space-y-1">
                <label
                  htmlFor="syntax-model-preference"
                  className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400"
                >
                  Model preference
                </label>
                <div className="relative">
                  <select
                    id="syntax-model-preference"
                    aria-label="Model preference"
                    value={isManualMode ? preferredModelId : ''}
                    onChange={(e) => onSelectPreferredModel(e.target.value)}
                    className="w-full appearance-none bg-white dark:bg-[#121216] border border-zinc-200 dark:border-white/10 rounded-xl pl-3 pr-8 py-2 text-xs font-medium text-zinc-800 dark:text-zinc-200 focus:outline-none focus:ring-1 focus:ring-indigo-500 shadow-sm cursor-pointer"
                  >
                    <option value="">
                      Auto (Recommended -{' '}
                      {primaryAutoModel?.name || autoDefaultModel?.name || activeObj.name})
                    </option>
                    {modelList.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="w-3.5 h-3.5 text-zinc-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                </div>
              </div>
            )}

            {isUnverified && (
              <p className="text-[11px] text-amber-600 dark:text-amber-400 leading-relaxed">
                Live model verification did not confirm a working endpoint. Showing unverified
                fallback models; click Test key to retry.
              </p>
            )}
          </div>

          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-relaxed">
            {isManualMode
              ? 'Syntax tries your chosen model first during chat and automatically switches to a standby model with a clear notification if Google servers are temporarily busy or rate-limited.'
              : 'Auto selects the fastest responsive model on your key (high-quota models on free keys and flagship models on paid keys) and notifies you if automatic failover occurs.'}
          </p>
        </>
      )}
    </div>
  );
};
