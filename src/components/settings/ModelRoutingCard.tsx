import React from 'react';
import { AlertCircle, RefreshCw, Sparkles, WifiOff } from 'lucide-react';
import {
  getModelCooldownInfo,
  hasDailyQuotaHitToday,
  isModelInCooldown,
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
  onSelectModel?: (modelId: string) => void;
  onEnableAuto?: () => void;
}

function getModelBadgeStatus(modelId: string): {
  cooling: boolean;
  shortTag: string;
  detailText: string;
} {
  const dailyExhausted = hasDailyQuotaHitToday(modelId);
  const info = getModelCooldownInfo(modelId);
  const cooling = dailyExhausted || isModelInCooldown(modelId);

  if (!cooling) {
    return { cooling: false, shortTag: '', detailText: '' };
  }
  if (dailyExhausted || info?.reason === 'rpd') {
    return {
      cooling: true,
      shortTag: '(Daily limit · 429)',
      detailText:
        info?.detail || 'Daily quota (RPD) reached — resets at midnight Pacific Time (PT)',
    };
  }
  if (info?.reason === 'overloaded') {
    return {
      cooling: true,
      shortTag: '(Overloaded · 503)',
      detailText: info?.detail || 'HTTP 503: Google servers temporarily overloaded',
    };
  }
  if (info?.reason === 'timeout') {
    const code = info.httpStatus ? ` · ${info.httpStatus}` : '';
    return {
      cooling: true,
      shortTag: `(Timed out${code})`,
      detailText: info?.detail || 'Temporary timeout — retries automatically in ~30s',
    };
  }
  return {
    cooling: true,
    shortTag: '(Rate limit · 429)',
    detailText: info?.detail || 'Per-minute rate limit (RPM) reached — retries shortly',
  };
}

/**
 * Displays live model verification state, active model details, routing notices,
 * and an interactive priority model list with transparent cooldown and status reasons.
 */
export const ModelRoutingCard: React.FC<ModelRoutingCardProps> = ({
  formData,
  savedApiKey,
  probeReturnedUnverified,
  isSyncingModels,
  syncError,
  testStatus,
  modelList,
  onSelectModel,
  onEnableAuto,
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
    trimmedInputKey.length > 0 &&
    !isUntestedEditedKey &&
    isSyncingModels &&
    allModelsUnverified &&
    testStatus !== 'error' &&
    testStatus !== 'success';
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
  const isUnverified = Boolean(activeObj?.unverified);
  const routedModels = modelList.filter((m) => Boolean(m.routingNotice));

  return (
    <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-[#1a1a20] border border-zinc-200 dark:border-white/[0.06] space-y-3 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <span className="font-semibold text-zinc-900 dark:text-zinc-100 text-xs block">
            Automatic model routing
          </span>
          <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
            Selects the highest verified model for your key (free or paid), or click any model below
            to pin it
          </span>
        </div>
        {showModelStatus &&
          (formData.manualModelPin && onEnableAuto ? (
            <button
              type="button"
              onClick={onEnableAuto}
              className="text-[10px] text-amber-700 dark:text-amber-300 font-semibold px-2.5 py-0.5 rounded-full bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/25 whitespace-nowrap flex-shrink-0 transition-colors cursor-pointer"
              title="Click to return to automatic highest-model selection"
            >
              Pinned · Auto
            </button>
          ) : (
            <span className="text-[10px] text-indigo-600 dark:text-indigo-400 font-semibold px-2.5 py-0.5 rounded-full bg-indigo-500/10 border border-indigo-500/20 whitespace-nowrap flex-shrink-0">
              Auto-select
            </span>
          ))}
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
              Verifying your API key and discovering available live models.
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
                ? 'API key updated — click "Test key" to connect'
                : 'Enter your API key above and click "Test key"'}
            </span>
          </div>
          <p className="text-[11px] text-zinc-400 dark:text-zinc-500">
            Syntax verifies available Google Gemini models against your key and selects the newest
            working model automatically.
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
                    {activeObj.id} • {formData.manualModelPin ? 'Pinned' : 'Active'} (
                    {activeObj.badge})
                    {activeObj.routedToModelId ? ` → ${activeObj.routedToModelId}` : ''}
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

          {!isSyncingInitialModels && showModelStatus && modelList.length > 1 && (
            <div className="space-y-1.5 pt-0.5">
              <div className="text-[10px] uppercase tracking-wider font-semibold text-zinc-400 dark:text-zinc-500">
                Failover chain ({modelList.filter((m) => !m.unverified).length} verified /{' '}
                {modelList.length} total)
              </div>
              <div className="flex flex-wrap gap-1.5">
                {modelList.map((m, idx) => {
                  const isCurrent = m.id === (formData.selectedModel || modelList[0].id);
                  const { cooling, shortTag, detailText } = getModelBadgeStatus(m.id);
                  const statusLabel = cooling ? detailText : isCurrent ? 'Active' : 'Ready';
                  const routeTip = m.routingNotice ? ` | ${m.routingNotice}` : '';

                  return (
                    <button
                      type="button"
                      key={m.id}
                      onClick={() => onSelectModel?.(m.id)}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10.5px] font-medium border transition-colors cursor-pointer ${
                        isCurrent && !cooling
                          ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                          : cooling
                            ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20 hover:border-amber-500/40'
                            : 'bg-white dark:bg-[#121216] text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-white/10 hover:border-indigo-500/40 hover:text-zinc-900 dark:hover:text-zinc-200'
                      }`}
                      title={`${m.id} (${statusLabel})${routeTip} — ${m.description}`}
                    >
                      <span className="font-mono text-[9.5px] opacity-70">#{idx + 1}</span>
                      <span>{m.name}</span>
                      {m.routedToModelId && !cooling && (
                        <span className="text-[9px] opacity-75">(→ 3.8)</span>
                      )}
                      {cooling && <span className="text-[9px] opacity-85">{shortTag}</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {routedModels.length > 0 && (
            <p className="text-[11px] text-indigo-600 dark:text-indigo-400 leading-relaxed">
              {routedModels[0].routingNotice}
            </p>
          )}

          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-relaxed">
            When the active model hits a rate limit or overload, Syntax explains the failure reason,
            uses the next available model, and restores higher-priority models after cooldown or
            daily quota reset at midnight Pacific Time (PT).
          </p>
        </>
      )}
    </div>
  );
};
