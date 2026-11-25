import { MutableRefObject, SetStateAction, useCallback } from 'react';
import { GeminiChatResponse } from '../../services/geminiApi';
import { AppSettings, GeminiModelInfo } from '../../types/chat';
import { AddToastFn } from '../useToasts';

interface UseChatNotificationsParams {
  availableModelsRef: MutableRefObject<GeminiModelInfo[]>;
  settingsRef: MutableRefObject<AppSettings>;
  setAndPersistSettings: (action: SetStateAction<AppSettings>) => void;
  addToast: AddToastFn;
}

/**
 * Emits quota/safety/failover toast notifications for Gemini responses and
 * synchronizes the active model selection when failover or recovery occurs.
 */
export function useChatNotifications({
  availableModelsRef,
  settingsRef,
  setAndPersistSettings,
  addToast,
}: UseChatNotificationsParams) {
  const resolveModelName = useCallback(
    (id?: string) => {
      if (!id) return 'model';
      return availableModelsRef.current.find((m) => m.id === id)?.name || id;
    },
    [availableModelsRef]
  );

  return useCallback(
    (response: GeminiChatResponse) => {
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
      } else if (response.switchedReason === 'quota') {
        addToast(
          'quota',
          'Rate limit failover',
          `Quota limit reached on ${resolveModelName(response.switchedFrom)}. Switched automatically to ${resolveModelName(response.modelUsed)}.`
        );
      } else if (response.switchedReason === 'overload') {
        addToast(
          'info',
          'High demand failover',
          `${resolveModelName(response.switchedFrom)} is temporarily busy on Google servers (503). Switched automatically to ${resolveModelName(response.modelUsed)}.`
        );
      } else if (response.switchedReason === 'deprecated') {
        addToast(
          'warning',
          'Model unavailable',
          `${resolveModelName(response.switchedFrom)} was unavailable on Google servers. Routed automatically to ${resolveModelName(response.modelUsed)}.`
        );
      } else if (response.switchedReason === 'recovered') {
        addToast(
          'success',
          'Latest model restored',
          `${resolveModelName(response.modelUsed)} is available again. Switched back from ${resolveModelName(response.switchedFrom)}.`
        );
      }

      if (
        response.modelUsed &&
        response.modelUsed !== settingsRef.current.selectedModel &&
        response.modelUsed !== 'Local onboarding'
      ) {
        setAndPersistSettings((prev) => ({ ...prev, selectedModel: response.modelUsed! }));
      }
    },
    [addToast, resolveModelName, setAndPersistSettings, settingsRef]
  );
}
