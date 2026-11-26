import { Dispatch, MutableRefObject, SetStateAction, useCallback } from 'react';
import { GeminiChatResponse, getCachedAvailableModels } from '../../services/geminiApi';
import { AppSettings, GeminiModelInfo } from '../../types/chat';
import { AddToastFn } from '../useToasts';

interface UseChatNotificationsParams {
  availableModelsRef: MutableRefObject<GeminiModelInfo[]>;
  setAvailableModels?: Dispatch<SetStateAction<GeminiModelInfo[]>>;
  settingsRef: MutableRefObject<AppSettings>;
  setAndPersistSettings: (action: SetStateAction<AppSettings>) => void;
  addToast: AddToastFn;
}

function resolveModelLabel(modelId: string, models: GeminiModelInfo[]): string {
  const clean = modelId.replace(/^models\//, '').trim();
  const match = models.find((m) => m.id === clean);
  if (match?.name) return match.name;
  return clean
    .split('-')
    .map((seg) => seg.charAt(0).toUpperCase() + seg.slice(1))
    .join(' ');
}

/**
 * Synchronizes active model state after background failover or recovery and
 * surfaces clear, actionable alerts explaining why a fallback model answered.
 */
export function useChatNotifications({
  availableModelsRef,
  setAvailableModels,
  settingsRef,
  setAndPersistSettings,
  addToast,
}: UseChatNotificationsParams) {
  return useCallback(
    (response: GeminiChatResponse) => {
      const models = availableModelsRef.current;
      const prevSettings = settingsRef.current;
      const preferredId = prevSettings.preferredModelId?.trim() || '';
      const usedModel = response.modelUsed;

      if (response.isAllQuotaExhausted) {
        addToast(
          'quota',
          'Google AI quota exceeded',
          'All available models for your API key reached their rate limit (429). Limits recover every minute (RPM) and daily at midnight Pacific Time (PT).'
        );
      } else if (response.isSafetyBlocked) {
        addToast(
          'warning',
          'Safety filter triggered',
          'This response was filtered by Google AI safety guidelines.'
        );
      }

      if (response.switchedFrom && usedModel && response.switchedFrom !== usedModel) {
        const fromName = resolveModelLabel(response.switchedFrom, models);
        const toName = resolveModelLabel(usedModel, models);

        if (response.switchedReason === 'overload') {
          addToast(
            'info',
            `${fromName} is temporarily busy`,
            `Google servers are experiencing high demand for ${fromName}. Answered with ${toName} instead.`
          );
        } else if (response.switchedReason === 'quota') {
          addToast(
            'quota',
            `${fromName} rate limit reached`,
            `${fromName} hit its Google API quota limit. Answered with ${toName} instead.`
          );
        } else if (response.switchedReason === 'deprecated') {
          addToast(
            'warning',
            `${fromName} unavailable on this key`,
            `${fromName} is not available for your API key. Answered with ${toName} instead.`
          );
        } else if (response.switchedReason === 'recovered' && preferredId === usedModel) {
          addToast(
            'success',
            `${toName} is available again`,
            `Switched back to your preferred model (${toName}).`
          );
        }
      } else if (
        usedModel &&
        preferredId &&
        usedModel === preferredId &&
        prevSettings.selectedModel &&
        prevSettings.selectedModel !== usedModel
      ) {
        const toName = resolveModelLabel(usedModel, models);
        addToast(
          'success',
          `${toName} is available again`,
          `Switched back to your preferred model (${toName}).`
        );
      }

      if (response.switchedReason === 'deprecated' && setAvailableModels) {
        const refreshed = getCachedAvailableModels();
        if (refreshed.length > 0) {
          setAvailableModels(refreshed);
        }
      }

      const shouldClearUnavailablePreference = Boolean(
        response.switchedReason === 'deprecated' &&
        preferredId &&
        response.switchedFrom === preferredId
      );

      if (
        usedModel &&
        usedModel !== 'Local onboarding' &&
        (usedModel !== prevSettings.selectedModel || shouldClearUnavailablePreference)
      ) {
        setAndPersistSettings((prev) => ({
          ...prev,
          selectedModel: usedModel,
          ...(shouldClearUnavailablePreference ? { preferredModelId: '' } : {}),
        }));
      }
    },
    [addToast, availableModelsRef, setAndPersistSettings, setAvailableModels, settingsRef]
  );
}
