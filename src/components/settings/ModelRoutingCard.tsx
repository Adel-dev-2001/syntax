import React from 'react';
import { AlertCircle, RefreshCw, Sparkles, WifiOff } from 'lucide-react';
import { getPreferredActiveModel } from '../../services/geminiApi';
import { AppSettings, GeminiModelInfo, ModelSyncError } from '../../types/chat';

interface ModelRoutingCardProps {
  formData: AppSettings;
  savedApiKey: string;
  probeReturnedUnverified: boolean;
  isSyncingModels: boolean;
  syncError: ModelSyncError | null;
  testStatus: 'idle' | 'testing' | 'success' | 'error';
  modelList: GeminiModelInfo[];
}

/**
 * Displays a calm, minimal Google Gemini engine status card with automatic
 * highest-available model selection and background failover.
 */
export const ModelRoutingCard: React.FC<ModelRoutingCardProps> = ({
  formData,
  savedApiKey,
  probeReturnedUnverified,
  isSyncingModels,
  syncError,
  testStatus,
  modelList,
}) => {
  const trimmedInputKey = formData.apiKey.trim();
  const trimmedSavedKey = savedApiKey.trim();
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

  const defaultId = modelList.length > 0 ? getPreferredActiveModel(modelList) : '';
  const activeObj =
    modelList.find((m) => m.id === formData.selectedModel) ||
    modelList.find((m) => m.id === defaultId) ||
    modelList[0];
  const isUnverified = Boolean(activeObj?.unverified);

  return (
    <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-[#1a1a20] border border-zinc-200 dark:border-white/[0.06] space-y-3 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <span className="font-semibold text-zinc-900 dark:text-zinc-100 text-xs block">
            Google Gemini engine
          </span>
          <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
            Automatic model selection with background failover
          </span>
        </div>
      </div>

      {isSyncingInitialModels ? (
        <div className="p-3.5 rounded-xl bg-indigo-500/5 dark:bg-indigo-500/10 border border-indigo-500/20 flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center flex-shrink-0">
            <RefreshCw aria-hidden="true" className="w-4 h-4 animate-spin" />
          </div>
          <div className="min-w-0">
            <div className="font-semibold text-xs text-zinc-900 dark:text-white">
              Connecting to Google Gemini...
            </div>
            <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
              Verifying your API key and selecting the highest responsive model.
            </div>
          </div>
        </div>
      ) : isOfflineUnverified ? (
        <div className="p-3.5 rounded-xl bg-amber-500/5 dark:bg-amber-500/10 border border-amber-500/20 flex items-start gap-3">
          <div className="w-8 h-8 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center flex-shrink-0">
            <WifiOff aria-hidden="true" className="w-4 h-4" />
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
            <AlertCircle aria-hidden="true" className="w-4 h-4" />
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
            <Sparkles aria-hidden="true" className="w-3.5 h-3.5 text-indigo-500 flex-shrink-0" />
            <span>
              {isUntestedEditedKey
                ? 'API key updated - click "Test key" to connect'
                : 'Enter your API key above and click "Test key"'}
            </span>
          </div>
          <p className="text-[11px] text-zinc-400 dark:text-zinc-500">
            Syntax connects directly to Google Gemini and selects the highest responsive model
            automatically.
          </p>
        </div>
      ) : (
        <>
          <div className="space-y-2.5">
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
                  <Sparkles aria-hidden="true" className="w-4 h-4" />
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
          </div>

          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-relaxed">
            Syntax automatically connects to the highest responsive Google Gemini model available on
            your key (free or paid) and fails over quietly if a model becomes busy or rate-limited.
          </p>
        </>
      )}
    </div>
  );
};
